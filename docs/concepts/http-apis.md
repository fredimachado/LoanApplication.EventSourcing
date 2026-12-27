# HTTP APIs

::: tip In short
Underwriting is the only service in the sample with an API for other programs. It has four endpoints: list the
applications, read one, decide one and simulate a new one. This page shows how they are written with ASP.NET Core's
minimal APIs, and why each answer has the status code it has: 200, 202, 400, 404, 409 or 503.
:::

## A counter with standard answers

At the bank's counter window you hand in a form and get a slip back. The slip has a stamp, and there are only a few
stamps: "Here you are", "Accepted, in progress", "Form not filled in correctly", "No such folder", "Too late, someone was
faster", "Come back later".

You don't have to read the text on the slip to know what to do next. The stamp tells you whether to be pleased, correct
the form or try again tomorrow. And because every counter in the country uses the same stamps, a stranger understands
them too.

An HTTP API works like that. A program sends a **request** with a method and an address, such as `GET /api/applications`,
and gets a **response** with a [status code](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status). The code is
the stamp.

## The four endpoints

| Request | Does | Success |
|---|---|---|
| `GET /api/applications` | Lists all applications, last changed first | 200 |
| `GET /api/applications/{id}` | Reads one, with its history | 200 |
| `POST /api/applications/{id}/decision` | Approves or denies one that needs review | 202 |
| `POST /api/applications/simulate` | Adds a new application with made-up data | 202 |

The two `GET` requests change nothing, so you can repeat them as often as you like. The two `POST` requests each try to
add an event.

An **endpoint** is an address together with the code that answers it. With
[minimal APIs](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis) it is one method call:

```csharp
var api = app.MapGroup("/api/applications");

api.MapGet("/", async (LoanApplicationStore store, CancellationToken ct) =>
    await WaitForCatchUp(store, ct) ?? Results.Ok(store.GetAll()));

api.MapGet("/{id:guid}", async (Guid id, LoanApplicationStore store, CancellationToken ct) =>
    await WaitForCatchUp(store, ct)
        ?? (store.Get(id) is { } application ? Results.Ok(application) : Results.NotFound()));
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

ASP.NET Core looks at the parameters and finds each value: `id` in the address, `store` among the registered services,
`ct` from the connection, so work stops when the caller hangs up. `WaitForCatchUp` returns a 503 answer while the list is
still loading and `null` otherwise, and `??` uses the right-hand side only for `null`.

## One decision and its possible answers

This request approves an application:

```text
POST /api/applications/0f8fad5b-d9cb-469f-a165-70867728950e/decision
Content-Type: application/json

{ "decision": "Approve", "underwriter": "Jane", "reason": "Documents verified" }
```

Once the list is loaded, the endpoint checks in a fixed order and stops at the first "no":

```mermaid
flowchart TB
  A["POST decision"] --> C{"Approve or Deny chosen?"}
  C -- "no" --> R2["400"]
  C -- "yes" --> D{"Application known?"}
  D -- "no" --> R3["404"]
  D -- "yes" --> E{"Still needs review?"}
  E -- "no" --> R4["409"]
  E -- "yes" --> F{"Name, reason and<br/>decision valid?"}
  F -- "no" --> R2
  F -- "yes" --> G{"KurrentDB accepts<br/>the append?"}
  G -- "no, stream has moved on" --> R4
  G -- "yes" --> R5["202"]
```

| Code | Meaning | What the caller should do |
|---|---|---|
| 200 | Here is what you asked for | Use it |
| 202 | Stored, but not visible in the list yet | Wait for the update |
| 400 | The request is wrong | Correct it, don't repeat it as it is |
| 404 | No application with this id | Check the id |
| 409 | The request is fine, but the application has changed | Load it again, then decide |
| 503 | The service isn't ready | Repeat it a little later |

Two of these need a closer look.

**202 and not 200.** The decision is safely stored, but the list learns about it a moment later. A 200 would suggest that
the next `GET` shows the new status, and it may not. See [Eventual consistency](/concepts/consistency).

**409 and not 400.** Both say no, but for different reasons. After a 400 the same request will fail for ever, because
something in it is wrong. After a 409 nothing in the request is wrong. It came too late. See
[Versions and conflicts](/concepts/concurrency).

::: details Codes that come from the framework
Some answers are given before the sample's own code runs:

- An id that isn't a GUID, such as `/api/applications/17`, doesn't match `{id:guid}`. No endpoint fits, so the answer is 404.
- Broken JSON, or a decision such as `"Maybe"`, can't be turned into a `DecisionRequest`. ASP.NET Core answers 400.
- If KurrentDB can't be reached during an append, nobody catches the exception, and the answer is a 500.

A number is a special case. The JSON setting for enums accepts `"decision": 7`, although no outcome has that number. So
it gets past ASP.NET Core and reaches `ManualDecision.Decide`, which checks it after the name and the reason. The answer
is the sample's own 400, "Choose Approve or Deny."

The framework's answers don't have the `error` text that the sample's own ones have. The page is ready for that: it falls back to
"This application was not found." for a 404 and "The server answered ..." with the number for the rest.
:::

## The shape of an error

The sample's own 400, 409 and 503 answers all have the same small body:

```json
{ "error": "Enter an underwriter name and a reason." }
```

The text is written for people, and the page shows it as it is. Programs should look at the status code. A 404 has no
body, because there is nothing to add.

::: details The standard way: problem details
There is a standard for error bodies, [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), called problem details. It
defines fields such as `title`, `status` and `detail`, and ASP.NET Core can create them with `Results.Problem`.

For an API with one web page as its only user, a single `error` field does the job. When other teams call an API, the
standard form is worth it, because their tools already know how to read it.
:::

## The endpoint stays thin

The code of the decision endpoint does three jobs: it turns the request into values, calls
[`ManualDecision.Decide`](/concepts/business-rules), and turns the result into a status code. It holds no rule about loans.

```csharp
case ManualDecisionResult.NotFound:
    return Results.NotFound();
case ManualDecisionResult.Invalid invalid:
    return Results.BadRequest(new { error = invalid.Message });
case ManualDecisionResult.Conflict conflict:
    return Results.Conflict(new { error = conflict.Message });
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

That keeps two languages apart. "Conflict" means something at the underwriting desk. "409" means something in HTTP. The
endpoint translates.

::: details The answer got lost: was my decision stored?
Jane presses Approve, the event is stored, and then the network fails before the 202 reaches her. The page says "Could not
reach the web app. Try again." She does, and gets a 409.

That 409 is right: the application has been decided, by her. She sees her own name in the detail panel. Nothing was stored
twice, because the [expected revision](/concepts/concurrency) stops the second one. A program that calls this API should do
the same as Jane: after a 409, read the application and look at who decided.

"Simulate application" has no such protection. Each call makes a new id, so a repeated call adds a second application. For
made-up data that is fine. A real "apply for a loan" endpoint would let the caller send the id, so that `NoStream` could
refuse the repeat.
:::

::: details What a public API would add
The sample keeps to what the page needs. An API for others would also need:

- **Sign-in.** Anyone who can reach the web app can decide, and can type any name. See
  [Security in a real system](/beyond/security).
- **Pages.** `GET /api/applications` returns every application ever made in one answer.
- **A description** that tools can read, such as [OpenAPI](https://www.openapis.org/).
- **Less data.** Each application in the list includes the applicant's national ID and the whole history, whether the
  caller needs them or not.
:::

<div class="deeper">

**Go deeper:** [HTTP API and hub](/reference/http-api) lists every request and answer in full.

</div>

## Learn more

- Microsoft, [Minimal APIs in ASP.NET Core](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis)
- MDN, [409 Conflict](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/409)
- MDN, [503 Service Unavailable](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/503)
