# Services that react to events

::: tip In short
The four services never call each other. Each one watches KurrentDB for the event it cares about, does its step and adds
a new event, and the next service reacts to that one. This page explains that style, compares it with direct calls and
with a central coordinator, and says what the sample gains and loses by it.
:::

## Nobody phones anybody

Think of two ways to run the loan office.

In the first, the front desk phones the credit department for every new application and waits on the line. When the
score comes, the front desk phones the decision desk and waits again. If the credit department is at lunch, the
applicant stands at the counter until somebody picks up.

In the second, nobody phones. A new sheet goes into the [folder](/concepts/event-sourcing), and the archive puts a
card about it in the tray of each department that wants that kind of sheet. The credit department empties its tray
when it is there, and adds its own sheet. That sheet puts a card in the decision desk's tray. If somebody is at lunch,
the cards wait.

The sample works the second way. This is called **event-driven**: a program announces what happened, and other
programs decide for themselves what to do about it.

## The chain in this sample

```mermaid
flowchart TB
  A["Automated Applicants<br/>or Simulate application"] -- "LoanRequested" --> K1[("KurrentDB")]
  K1 -- "$et-LoanRequested" --> C["Credit Check"]
  C -- "CreditChecked" --> K2[("KurrentDB")]
  K2 -- "$et-CreditChecked" --> D["Decision Engine"]
  D -- "LoanApproved, LoanDenied<br/>or ManualApprovalRequired" --> K3[("KurrentDB")]
  K3 -- "every loanRequest- stream" --> U["Underwriting"]
  U -- "LoanApproved or LoanDenied<br/>by a person" --> K3
```

The three KurrentDB boxes are the same database, drawn three times to keep the arrows short. Look at Credit Check or at
Decision Engine and you see the same three steps: receive an event, do one job, append one event.

Here is that shape in Credit Check. Its method `CheckCreditScore` is called for each event:

```csharp
var @event = resolvedEvent.Deserialize<LoanRequested>();

var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(@event.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);

await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Nothing here mentions Decision Engine. There is no address, no HTTP client and no setting that names it. Credit Check
would run exactly the same if Decision Engine didn't exist, or if five more services listened to `CreditChecked`.

## Three ways to connect services

| | Direct calls | A coordinator | Reacting to events |
|---|---|---|---|
| Who knows the whole process | The first service, or nobody | The coordinator | Nobody |
| If one service is down | The caller fails or waits | The coordinator retries | Its events wait |
| Adding a listener | Change the caller | Change the coordinator | Change nothing |
| Getting an answer | At once | At once or later | Later, as another event |

The third style is often called [choreography](https://learn.microsoft.com/azure/architecture/patterns/choreography):
dancers who each know when to move, with nobody calling the steps. The second is called **orchestration**, after a
conductor.

A coordinator for this sample would be a service that says "Credit Check, score this", waits, then says "Decision
Engine, decide". It would hold the process in one file, and it would also be the one program that everything depends on.

## What the sample gains

- **A service can be away.** Stop Credit Check and new applications are still accepted. Their events wait in KurrentDB,
  and Credit Check works through them when it returns. That holds even if it has never run before, because its
  [subscription](/concepts/persistent-subscriptions) begins at the first event.
- **Each service is small.** Decision Engine is one short class with three rules. It knows nothing of names, loan amounts or
  browsers.
- **A new listener disturbs nobody.** Underwriting could be deleted and written again, or a second reader could be added
  for statistics, and no other service would change.
- **The conversation is on record.** The messages between the services are the events in the stream. You can read
  yesterday's.

## What the sample loses

- **No file shows the process.** "A score of 5 or 6 goes to a person" is in Decision Engine, and "a person can approve
  it" is in the web app. To see the whole chain you read all the services, or a page like this one.
- **Nobody notices silence.** If Credit Check never answers, no call fails, because there was no call. The application
  just stays at Submitted. No timer in the sample looks for that. See
  [Applications nobody decides](/beyond/deadlines) and [What to watch in production](/beyond/monitoring).
- **Answers come later.** The one who asks for a loan can't get the decision in the same response.
  [Eventual consistency](/concepts/consistency) shows how the screens deal with it.
- **Everyone shares the event's shape.** The services don't know each other, but they all know `LoanRequested`. Change
  it and you change something for every reader.

::: details The event store is the only link, and that is a choice
All four services connect to the same KurrentDB and share one C# project,
[`Shared`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared),
with the event classes. So one stream has several writers: the applicants, Credit Check, Decision Engine and the web app
all append to `loanRequest-<id>`.

That is easy to follow and good for a sample. In a larger system with several teams it becomes a problem, because the
way one service stores its data is then a contract with everybody. Such systems usually keep each service's events
private and send separate messages between services. [When to add a message broker](/beyond/message-brokers) describes
that step.
:::

::: details How much should an event carry?
Decision Engine needs only the score, and `CreditChecked` carries it. Nobody has to call Credit Check to ask for it.
Martin Fowler calls this
[event-carried state transfer](https://martinfowler.com/articles/201701-event-driven.html). The other extreme is a bare
notification, "something changed on application 17", after which every listener must come back and ask.

Carrying the data keeps services independent. It also spreads copies: the national ID in `CreditChecked` is there
although no reader uses it.
:::

::: details When a coordinator is the better choice
Reacting to events suits a short line of steps like this one. A coordinator earns its place when the process has
branches that must join again, when a later failure must undo earlier steps, or when people keep asking "where is my
application now, and what is it waiting for?". It can still work with events. It only adds one service whose own
stream records the process.
:::

<div class="deeper">

**Go deeper:** [Persistent subscriptions](/concepts/persistent-subscriptions) explains the trays that hold the events
for each worker, and [Follow one application](/guide/follow-an-application) walks through the chain step by step.

</div>

## Learn more

- Microsoft, [Choreography pattern](https://learn.microsoft.com/azure/architecture/patterns/choreography)
- Martin Fowler, [What do you mean by "Event-Driven"?](https://martinfowler.com/articles/201701-event-driven.html)
