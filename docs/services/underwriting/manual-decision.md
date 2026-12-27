# Manual decisions

::: tip In short
A referral waits until an underwriter clicks **Approve** or **Deny**. The click sends one HTTP request. The web app
checks it, appends `LoanApproved` or `LoanDenied` to the application's stream, and answers `202`. If someone else decided
first, the answer is `409` and nothing is written. This page follows the request from the click to the event.
:::

## Two underwriters, one folder

Two underwriters, Priya and Tom, look at the board and see the same name under "needs review". Both take a copy of the
folder to their desk. Priya is faster and adds a sheet: "approved". A minute later Tom comes to the cabinet with a sheet
that says "denied".

The cabinet has one rule. Whoever adds a sheet must say which sheet was on top when they looked. Tom says "sheet 3". But
sheet 4 is on top now, so the clerk sends Tom back to read it. The folder never holds two answers.

In the sample the sheet numbers are the stream's revisions, and the clerk is KurrentDB.

## The request

```text
POST /api/applications/5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90/decision
Content-Type: application/json

{
  "decision": "Approve",
  "underwriter": "Priya Shah",
  "reason": "Stable income for ten years."
}
```

`decision` is `Approve` or `Deny`. The other two are free text. The body does **not** say which version of the
application the underwriter was looking at, a point that comes back further down.

## Four checks, in this order

```mermaid
flowchart TB
  Req["POST decision"]
  Loaded{"List loaded?"}
  Choice{"Decision given?"}
  Rules{"ManualDecision.Decide"}
  Append{"Append at the<br/>expected revision"}
  Ok["202 Accepted"]
  Err["503, 400, 404 or 409<br/>nothing is written"]
  Req --> Loaded
  Loaded -->|"yes"| Choice
  Choice -->|"yes"| Rules
  Rules -->|"accepted"| Append
  Append -->|"stream unchanged"| Ok
  Loaded -->|"no"| Err
  Choice -->|"no"| Err
  Rules -->|"refused"| Err
  Append -->|"stream moved on"| Err
```

The endpoint in [`ApplicationEndpoints.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs) begins with the first two:

```csharp
if (await WaitForCatchUp(store, ct) is { } loading)
    return loading;

if (request.Decision is not { } outcome)
    return Results.BadRequest(new { error = "Choose Approve or Deny." });
```

The first line waits until [the list](/services/underwriting/read-model) is complete, for up to 10 seconds. An answer
based on half the events could be wrong. The second makes sure that there is a decision at all.

The third check is a plain function in [`ManualDecision.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs):

```csharp
if (application is null)
    return new ManualDecisionResult.NotFound();

if (application.Status != ApplicationStatus.PendingManualReview)
    return new ManualDecisionResult.Conflict(
        "This application is no longer waiting for manual review.");

if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(reason))
    return new ManualDecisionResult.Invalid("Enter an underwriter name and a reason.");

// JSON may carry any number for an enum, so 7 gets this far.
if (!Enum.IsDefined(outcome))
    return new ManualDecisionResult.Invalid("Choose Approve or Deny.");
```

The order decides which message you get when several things are wrong. For an application that is already approved, an
empty reason does not matter any more, so the underwriter hears about the approval and not about the form.

When all is well, the function builds the event, with the spaces around name and reason removed, and returns it together
with the revision it is based on:

```csharp
return new ManualDecisionResult.Accepted(decision, application.StreamRevision);
```

`ManualDecision.Decide` does not touch the database, the clock or the web. It gets the time as an argument and says what
should happen. That makes it easy to test, and the repository has [six tests](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs) for it.
[Rules as plain functions](/concepts/business-rules) explains the style.

## From a result to an answer

The function returns one of four **result types**, and the endpoint turns each into an HTTP answer:

| Result | Answer | Text |
|---|---|---|
| `NotFound` | `404` | No body |
| `Conflict` | `409` | `This application is no longer waiting for manual review.` |
| `Invalid` | `400` | `Enter an underwriter name and a reason.` or `Choose Approve or Deny.` |
| `Accepted` | `202`, or `409` if the append is refused | The application's id, or the error below |

A refusal is not an exception here. Somebody being faster is an ordinary event in an office, and the caller has to handle
it anyway. A result type puts all four outcomes in one place, where a `switch` goes through them.

## The append

```csharp
try
{
    await client.AppendToStreamAsync(
        $"loanRequest-{id:N}",
        StreamState.StreamRevision(accepted.ExpectedRevision),
        [accepted.Event.Serialize()],
        cancellationToken: ct);
}
catch (WrongExpectedVersionException)
{
    return Results.Conflict(new { error =
        "This application changed while you were deciding. Refresh and try again." });
}
return Results.Accepted(value: new { id });
```

`StreamRevision(...)` is the fourth check, and the only one that cannot be fooled. KurrentDB compares the revision and
writes the event in one step. If two requests arrive at the same moment, one is written and the other is refused.

`202 Accepted` means "recorded, and the list will follow". The answer goes out before the list has changed, because the
list changes only when the event has come back through the subscription. The browser shows "Decision recorded" until it
does. [Eventual consistency](/concepts/consistency) explains why this is the honest status code.

## Two ways to get a 409

Both conflicts mean "someone was faster". They are caught at different moments:

| | The list already knows | The list does not know yet |
|---|---|---|
| When | The other decision was applied to the list before this request | The other decision is in KurrentDB, but the list has not seen it |
| Who notices | `ManualDecision.Decide` | KurrentDB |
| Message | `This application is no longer waiting for manual review.` | `This application changed while you were deciding. Refresh and try again.` |

Tom, who needed a minute, gets the first. To get the second, two requests have to arrive so close together that the
first event has not yet come back to the list.

The first check would be enough almost always. The second is what makes "almost" into "always". It would be a mistake to
leave it out because it hardly ever fires. [Versions and conflicts](/concepts/concurrency) goes through the timing.

::: details What the request does not say, and why that works here
The revision comes from the server's list at the moment of the request, not from the page the underwriter was looking at.
In many systems that would be a bug. Someone could approve version 5 of a document while looking at version 3.

Here the status check covers it. While an application waits for review, nothing can be added to it except the decision.
So if it is still waiting, it is still what the underwriter saw. If the sample one day allowed other events in that
state, such as a note or a corrected amount, the page would have to send the revision it showed.
:::

## What happens at the edges

**The application has not been referred yet.** A request for an application that is still **Submitted** gets the first
`409`. The words "no longer waiting" are then not quite right, since it has not waited yet. The page never shows the form
in that state, so you only see this when you call the API yourself.

**The answer gets lost.** The event is written and the connection breaks before the `202` arrives. The page says
`Could not reach the web app. Try again.` A second try gets a `409`, because the application is decided. The decision
counts once.

**`decision` is something else.** `"Maybe"` is refused with `400` before the endpoint runs. A number is read as the
position in the enum, so `0` means `Approve` and `1` means `Deny`. A number that has no name, such as `7`, gets past the
second check, because there is a decision. The function finds it with `Enum.IsDefined`, and the answer is the same `400`,
`Choose Approve or Deny.`

**Anybody can decide.** The underwriter's name is whatever was typed. The program does not check who is asking, and the
event records the typed name as responsible. For a real bank that is the first thing to change.
[Security in a real system](/beyond/security) starts there.

**Nobody decides.** The application waits for ever. Nothing in the sample reminds anyone.
[Applications nobody decides](/beyond/deadlines) looks at ways to add that.

<div class="deeper">

**Go deeper:** [HTTP API and hub](/reference/http-api) lists every answer with its exact body.
[Break it yourself](/run/break-it) has an exercise with two underwriters.

</div>
