# Add a new event

::: tip In short
An exercise: an underwriter should be able to ask the applicant a question before deciding. This needs a new event,
`MoreInformationRequested`, and changes in eight existing files. You start with a test that fails and end with a new
button on the page. None of this is in the repository. You type it in yourself.
:::

## A new kind of sheet

Jane has a folder with a score of 5. The reason for the loan is unclear, so she wants to ask. Today the bank has no
sheet for that. She can only approve or deny.

So the bank prints a new form, "More information requested", with room for a name and a question. Printing it is the
easy part. Everyone who reads folders has to know the new form too. Whoever keeps the list on the wall must know what
to write there, and Jane must still be allowed to decide afterwards.

## Decide before you type

- **What happened?** An event is a fact in the past tense: `MoreInformationRequested`.
- **What does it carry?** The application's id, who asked, the question and the time.
- **When is it allowed?** While an application is with an underwriter, and a second question is fine.
- **What does it change?** The application gets a new status, `InformationRequested`. It can still be approved or
  denied.

The answer from the applicant is left out. It would be one more event, and a good second exercise.

::: warning An exercise, not a feature
The code on this page was written for this page and is not in the repository. Work on a branch of your own.
:::

## The files

| File | Change |
|---|---|
| `Shared/Events/MoreInformationRequested.cs` | New: the event |
| `Applications/LoanApplicationView.cs` | A new status |
| `Applications/LoanApplicationProjection.cs` | What the event does to an application |
| `Applications/LoanApplicationStore.cs` | Which application the event belongs to |
| `Applications/ManualDecision.cs` | The rule |
| `Applications/ApplicationEndpoints.cs` | A new endpoint |
| `Pages/Index.cshtml` | A button |
| `wwwroot/js/applications.js` | The status, the button, the form |
| `wwwroot/js/flow/flow-model.js` | The animation |

All except the first belong to the web app, `src/LoanApplication.EventSourcing.Underwriting.WebApp`. The workers do not
change. Each reads only one type of event, and the new one is neither of them.

::: details Deeper: the workers are safe only because of the timing
Both workers append with a strict condition: "only if nothing came after the event I am answering". A question can only
be asked after the Decision Engine has referred the application. By then both workers are done with it, so the extra
event cannot get in their way.

An event that may come at **any** time, such as a note from the applicant, would be different. Stored between
`LoanRequested` and `CreditChecked`, it would make KurrentDB refuse Credit Check's append. The worker takes a refusal for
"already handled", confirms the event and goes on. The application would stay without a score, with only an information
line in the log. [Versions and conflicts](/concepts/concurrency) shows what the workers would need then.
:::

## 1. The test

Put this into `LoanApplicationStoreTests`. It tells the whole story up to the question:

```csharp
[Fact]
public void Question_from_underwriter_moves_application_to_InformationRequested()
{
    var store = new LoanApplicationStore();
    var request = Request("11111111-0000-0000-0000-000000000001", "Alice", Start);
    store.Apply(request, 0);
    store.Apply(new CreditChecked(request.Id, 5, request.Customer.NationalId,
        Start.AddMinutes(1)), 1);
    store.Apply(new ManualApprovalRequired(request.Id, DecisionType.Automatic,
        "DECISION_ENGINE", "Review score", Start.AddMinutes(2)), 2);

    var view = store.Apply(new MoreInformationRequested(request.Id, "Jane",
        "What is the loan for?", Start.AddMinutes(3)), 3);

    Assert.Equal(ApplicationStatus.InformationRequested, view?.Status);
    Assert.Equal(3UL, view?.StreamRevision);
}
```

It does not compile yet, because two names are missing. Add them.

## 2. The event and the status

A new file, `src/LoanApplication.EventSourcing.Shared/Events/MoreInformationRequested.cs`:

```csharp
namespace LoanApplication.EventSourcing.Shared.Events;

public record MoreInformationRequested(Guid Id, string Responsible, string Question,
    DateTimeOffset Timestamp) : IEvent;
```

And in `LoanApplicationView.cs`:

```csharp
public enum ApplicationStatus
{
    Submitted,
    CreditChecked,
    PendingManualReview,
    InformationRequested,
    Approved,
    Denied
}
```

Putting the new status in the middle is safe here. The status is never stored, and the browser gets it as text. Do not
do the same with `DecisionType`, which is stored as a **number** inside events.

Now run `dotnet test`. Everything compiles, and the new test should fail: `Apply` returns `null`, because the store does
not know the event. The compiler did not warn you about that. Both `switch` expressions end in `_`, which means "anything
else".

## 3. The list

In `LoanApplicationStore.cs`, the store has to find the id. Add one line above `_ => null`:

```csharp
MoreInformationRequested e => e.Id,
```

In `LoanApplicationProjection.cs`, the event has to change the application. Add this above `_ => current`:

```csharp
(not null, MoreInformationRequested e) =>
    Append(current, nameof(MoreInformationRequested), revision, e.Timestamp,
        $"{e.Responsible} asked: {e.Question}")
        with { Status = ApplicationStatus.InformationRequested },
```

`Append` adds the line to the history and sets the new revision. The test should pass now.

::: details Deeper: what if you forget one of the two lines
Then the web app ignores the event. No error, no log line. But the stream in KurrentDB is one event longer than the web
app thinks, so its next append expects an old revision, and KurrentDB refuses it. Every decision about this application
would get a 409, again and again, also after a restart.

This is why the test goes through the store and not only through the projection. It covers both lines.
:::

## 4. The rule

In `ManualDecision.cs`, the check on the status now has two callers, so give it a name. Add these two methods to the
class:

```csharp
public static ManualDecisionResult AskForInformation(LoanApplicationView? application,
    string? underwriter, string? question, DateTimeOffset now)
{
    if (application is null)
        return new ManualDecisionResult.NotFound();

    if (!IsWithUnderwriter(application))
        return new ManualDecisionResult.Conflict(
            "This application is no longer waiting for manual review.");

    if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(question))
        return new ManualDecisionResult.Invalid(
            "Enter an underwriter name and a question.");

    var asked = new MoreInformationRequested(application.Id,
        underwriter.Trim(), question.Trim(), now);
    return new ManualDecisionResult.Accepted(asked, application.StreamRevision);
}

private static bool IsWithUnderwriter(LoanApplicationView application) =>
    application.Status is ApplicationStatus.PendingManualReview
        or ApplicationStatus.InformationRequested;
```

In `Decide`, replace the old condition:

```csharp
if (!IsWithUnderwriter(application))
    return new ManualDecisionResult.Conflict(
        "This application is no longer waiting for manual review.");
```

Forget this, and Jane can ask but never decide. So write a test for it, in `ManualDecisionTests`, and one for the
question:

```csharp
[Fact]
public void AskForInformation_builds_MoreInformationRequested()
{
    var result = ManualDecision.AskForInformation(Pending,
        "  Jane  ", "  What is the loan for?  ", Now);

    var accepted = Assert.IsType<ManualDecisionResult.Accepted>(result);
    Assert.Equal(
        new MoreInformationRequested(Pending.Id, "Jane", "What is the loan for?", Now),
        Assert.IsType<MoreInformationRequested>(accepted.Event));
    Assert.Equal(Pending.StreamRevision, accepted.ExpectedRevision);
}

[Fact]
public void Decide_after_a_question_is_accepted()
{
    var asked = Pending with { Status = ApplicationStatus.InformationRequested };

    var result = ManualDecision.Decide(asked, DecisionOutcome.Approve,
        "Jane", "Documents verified", Now);

    Assert.IsType<ManualDecisionResult.Accepted>(result);
}
```

## 5. The endpoint

Both endpoints do the same with a result: turn it into a status code, and append the event if there is one. So move the
`switch` in `ApplicationEndpoints.cs` into a method of its own, next to `WaitForCatchUp`:

```csharp
// Appends the event of an accepted result; every other result becomes an error status.
private static async Task<IResult> AppendIfAccepted(Guid id, ManualDecisionResult result,
    KurrentDBClient client, CancellationToken ct)
{
    switch (result)
    {
        case ManualDecisionResult.NotFound:
            return Results.NotFound();
        case ManualDecisionResult.Invalid invalid:
            return Results.BadRequest(new { error = invalid.Message });
        case ManualDecisionResult.Conflict conflict:
            return Results.Conflict(new { error = conflict.Message });
        case ManualDecisionResult.Accepted accepted:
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
                return Results.Conflict(new
                {
                    error = "This application changed while you were deciding. Refresh and try again."
                });
            }
            return Results.Accepted(value: new { id });
        default:
            throw new InvalidOperationException("Unknown manual decision result.");
    }
}
```

The decision endpoint gets shorter, and the new one comes right after it:

```csharp
api.MapPost("/{id:guid}/decision", async (Guid id, DecisionRequest request,
    LoanApplicationStore store, KurrentDBClient client, CancellationToken ct) =>
{
    if (await WaitForCatchUp(store, ct) is { } loading)
        return loading;

    if (request.Decision is not { } outcome)
        return Results.BadRequest(new { error = "Choose Approve or Deny." });

    var result = ManualDecision.Decide(store.Get(id), outcome,
        request.Underwriter, request.Reason, DateTimeOffset.UtcNow);
    return await AppendIfAccepted(id, result, client, ct);
});

api.MapPost("/{id:guid}/information-request", async (Guid id, InformationRequest request,
    LoanApplicationStore store, KurrentDBClient client, CancellationToken ct) =>
{
    if (await WaitForCatchUp(store, ct) is { } loading)
        return loading;

    var result = ManualDecision.AskForInformation(store.Get(id),
        request.Underwriter, request.Question, DateTimeOffset.UtcNow);
    return await AppendIfAccepted(id, result, client, ct);
});
```

The body of the new request needs a type. Put it below `DecisionRequest`:

```csharp
public sealed record InformationRequest(string? Underwriter, string? Question);
```

The version check comes along for free. If Jane asks while a colleague approves, only one of the two events is stored.

## 6. The page

In `Pages/Index.cshtml`, change the label of the text field, because it now has two uses, and add a third button:

```html
<label class="field">
    <span>Reason or question</span>
    <textarea id="reason" name="reason" rows="3" required
              placeholder="Your reason, or what you want to ask"></textarea>
</label>
<div class="decision-actions">
    <button type="submit" class="btn btn-approve" name="decision" value="Approve">Approve</button>
    <button type="submit" class="btn btn-deny" name="decision" value="Deny">Deny</button>
    <button type="submit" class="btn" name="decision" value="Ask">Ask for information</button>
</div>
```

`wwwroot/js/applications.js` needs five changes. First, add the status to `statuses`, after `PendingManualReview`. The
page looks up every status there, and one that is missing stops the whole list with an error:

```js
InformationRequested: { label: 'Waiting for applicant', tone: 'review' },
```

Second, below `statuses`, add the same question that the server asks:

```js
const withUnderwriter = (a) =>
    a.status === 'PendingManualReview' || a.status === 'InformationRequested';
```

Third, use it in the `review` filter, so that the application does not disappear from every tab but **All**:

```js
matches: withUnderwriter,
```

Fourth, in `renderDrawer`, show the right text and keep the form visible:

```js
const decision = view.decisionType
    ? `${view.decisionType} · ${view.decidedBy}`
    : view.status === 'InformationRequested' ? 'Waiting for the applicant'
    : view.status === 'PendingManualReview' ? 'Waiting for an underwriter' : 'Not decided yet';
```

```js
form.hidden = waiting || !withUnderwriter(view);
```

Fifth, the submit handler has to pick the endpoint. Replace the `fetch` call:

```js
const asking = event.submitter?.value === 'Ask';
const underwriter = underwriterInput.value;
const text = reasonInput.value;
const action = asking ? 'information-request' : 'decision';
const response = await fetch(`/api/applications/${id}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(asking
        ? { underwriter, question: text }
        : { decision: event.submitter?.value, underwriter, reason: text }),
});
```

While the page waits for the event, it still says "Decision sent…". You can improve that text if you like.

## 7. The animation

The [How it works page](/services/underwriting/flow-page) asks `routeFor` in `flow-model.js` which way an event travels. For
an unknown type it returns `null`, and nothing moves. Add a case above `default`:

```js
case 'MoreInformationRequested':
    return {
        hops: [['underwriter', 'store'], ['store', 'underwriter']],
        caption: 'The underwriter has a question. The web app appends '
            + 'MoreInformationRequested, and its own catch-up subscription brings it back.',
    };
```

Both hops are lines that the drawing already has, so the 2D and 3D views need no change.

## 8. Try it

1. Run `dotnet test`. There should be 20 tests now, and all should pass.
2. [Start the sample](/run/aspire), and reload browser tabs that were open before. An old page does not know the new
   status.
3. Open an application under **Needs review**, type a question and click **Ask for information**. The badge should change
   to **Waiting for applicant**, and the question should be event `#3` in the stream.
4. Approve the same application. That event is `#4`, one more than usual.
5. Restart the web app. The application should look the same, because the list is built again from the events.

Then update [Events and streams](/reference/events) and [HTTP API and hub](/reference/http-api), in both languages, and
[run the checks](/contributing/checks) for the documentation.

::: details Deeper: the same change on a running system
On your machine you stop everything and start the new version. With two copies of the web app on a server, an old and a
new one run side by side for a moment. The old one cannot find the class of the new event and skips it, with an error in
the log. From then on it answers 409 to every decision about that application.

So release the reading part first (steps 1 to 3 and the status in the page), and the button afterwards.
[Changing events](/beyond/changing-events) has the general rule.

There is also no easy way back. After the first question is stored, the event stays in the log for ever. An older version
of the web app would skip it.
:::

<div class="deeper">

**Go deeper:** Write the next event yourself: `InformationProvided`, the applicant's answer. Who appends it? Which status
comes after it? [Applications nobody decides](/beyond/deadlines) adds a time limit to the waiting.

</div>
