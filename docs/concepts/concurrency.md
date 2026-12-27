# Versions and conflicts

::: tip In short
Two people can open the same application and both press a button. Only one decision may count. Each append in this
sample therefore says which version of the stream it expects, and KurrentDB refuses it if the stream has moved on. This
page explains that check, the kinds the code uses, and what happens to the one who comes second.
:::

## Two underwriters, one folder

Jane and Sam both take a copy of the last sheet in Olivia's [folder](/concepts/event-sourcing) to their desks. It is
sheet 2: "a person must decide". Jane reads it and writes "Approved". Sam reads the same sheet and writes "Denied".

Without a rule, both sheets go into the folder, and Olivia's loan is approved and denied.

The archive has a rule. Whoever brings a sheet must say "add this as sheet 3". Jane is first. There is no sheet 3 yet, so
the clerk files hers. Then Sam comes: "add this as sheet 3". The clerk looks. "Sheet 3 is already there. Read it first."
Sam's sheet doesn't go in.

Nobody had to lock the folder, and nobody waited. The conflict was found at the last moment, when the second sheet
arrived. This is called [optimistic concurrency](https://en.wikipedia.org/wiki/Optimistic_concurrency_control): assume
it will be fine, and check at the end.

## The check in the code

When an underwriter decides, the web app looks at its view of the application, which knows the
[revision](/concepts/streams) of the last event it has seen. It sends that number with the new event:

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
    return Results.Conflict(new { error = "This application changed while you were deciding. Refresh and try again." });
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

"Append this only if the last event is number 2." KurrentDB checks and appends in one step, so nothing can slip in
between. If the stream is already at 3, it stores nothing and the client throws a `WrongExpectedVersionException`.

```mermaid
sequenceDiagram
  participant J as Jane
  participant W as Underwriting
  participant K as KurrentDB
  participant S as Sam
  Note over K: Stream is at revision 2
  J->>W: Approve
  S->>W: Deny
  W->>K: Append LoanApproved, expect 2
  K-->>W: Stored as revision 3
  W->>K: Append LoanDenied, expect 2
  K-->>W: Refused, the stream is at 3
  W-->>J: 202 Accepted
  W-->>S: 409 Conflict
```

Sam's browser shows the message and loads the application again. Once the web app's list has caught up, which takes a
moment, it says who decided.

## The four expectations

KurrentDB accepts four kinds of expectation. The sample uses three of them:

| Expectation | Means | Used by |
|---|---|---|
| `StreamState.Any` | Append, whatever is there | Automated Applicants, for `LoanRequested` |
| `StreamState.NoStream` | Only if the stream doesn't exist | "Simulate application", for `LoanRequested` |
| `StreamState.StreamRevision(n)` | Only if the last event is number `n` | Credit Check, Decision Engine, manual decisions |
| `StreamState.StreamExists` | Only if the stream exists | Nobody |

`Any` turns the check off. Automated Applicants uses it for a stream whose name was made a moment ago from a new random
id, so there can't be another writer. `NoStream` says the same thing more exactly, "this must be the first event", and
the web app uses that one.

## The workers use it too

Credit Check doesn't compete with people, but it has the same problem. The same `LoanRequested` can
[arrive twice](/concepts/delivery), and one application must not get two scores. So it uses the number of the event that
it is answering:

```csharp
await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

In words: "this is the answer to event 0, so store it only if event 0 is still the last one". The first answer becomes
event 1. A second answer to event 0 can never be stored.

Decision Engine does the same with the number of `CreditChecked`. Together these checks give every application the same
shape: one request, at most one score, at most one answer from the rules and at most one decision by a person.

::: details This makes the process strict
"Only if nothing else happened since" is a stronger demand than "only if there is no score yet". Today they are the same,
because the process is one line with no side steps.

Suppose you add an event that can come at any time, such as `ApplicantAddedNote`. A note stored just after
`LoanRequested` would push the stream to revision 1, and KurrentDB would refuse Credit Check's append, which expects 0.
The worker takes every refusal as "already handled". It would acknowledge the event, and the application would stay
without a score, with no error in the log and nothing parked. A service in such a process should read the stream, check
that there is no score yet, and append with the revision it just read. If that fails, it should read again and repeat.
[Add a new event](/contributing/add-an-event) meets this question.
:::

## Two ways to get a 409

An underwriter who comes second can be stopped at two places:

1. **By the view.** If the other decision has already reached the web app's list, `ManualDecision.Decide` sees that the
   status isn't `PendingManualReview` any more: "This application is no longer waiting for manual review."
2. **By KurrentDB.** If the other decision was stored a moment ago and the list doesn't know yet, the append is refused:
   "This application changed while you were deciding. Refresh and try again."

The first check gives a clear answer quickly. The second is the one that makes it certain. Without the first, the second
would still stop a double decision. Without the second, there would be a short time in which both could get through.

::: details The browser doesn't say which version it showed
The request holds the decision, the name and the reason, but not the revision that was on the screen. The web app uses
the revision of its own view at the moment the request arrives.

Here that makes no difference, because nothing can happen between "needs review" and "decided". In a process where the
data can change while a person reads it, such as a corrected loan amount, the browser should send the revision it
displayed. Otherwise someone could approve an amount they never saw. In HTTP this is often done with an
[`If-Match` header](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/If-Match).
:::

## Why not lock the application?

The other way is **pessimistic**: when Jane opens the application, lock it, and let nobody else in until she is done.

| | Optimistic, as here | A lock |
|---|---|---|
| Two people open the same one | Both can read | The second is kept out |
| Two people decide | The second is refused at the end | Prevented while the lock holds |
| Someone opens it and goes home | Nothing happens | Locked until it expires |
| Work lost in a conflict | A name and a reason | None |

A lock pays off when a conflict would throw away an hour of work. Here it costs a few seconds, and two underwriters
seldom pick the same application at the same moment. For the workers a lock would add a second thing that can fail.

::: details Try again, or tell someone?
After a conflict there are two honest answers. If the operation still makes sense on the new state, read again and
repeat. If it doesn't, tell the person.

The web app always tells the person, because a decision made on old facts should be made again by a human. The workers do
neither. They [acknowledge the event](/concepts/delivery) and go on, because a conflict there means that the work is
already done.
:::

<div class="deeper">

**Go deeper:** [Duplicates, retries and parking](/concepts/delivery) follows a repeated event into this check, and
[Manual decisions](/services/underwriting/manual-decision) goes through the endpoint from start to end.

</div>

## Learn more

- KurrentDB, [Handling concurrency when appending](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html)
- Martin Fowler, [Optimistic Offline Lock](https://martinfowler.com/eaaCatalog/optimisticOfflineLock.html)
