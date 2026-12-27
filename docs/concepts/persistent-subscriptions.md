# Persistent subscriptions

::: tip In short
Credit Check and Decision Engine receive their events through persistent subscriptions. KurrentDB remembers how far
each of them got, waits for a yes or a no on every event, and sets an event aside when a worker refuses it. This page
explains how that works, how the workers set it up, and what the settings they leave alone really mean. Two of those
matter most: a new group skips older events, and a dropped subscription stays dropped.
:::

## A tray for each department

Picture the bank's archive clerk. Each department has a tray at the clerk's desk. When a sheet that a department wants
is filed, the clerk puts a card in its tray. A member of staff takes a card, does the work, and comes back to sign for
it. Only then does the clerk throw the card away.

If nobody signs within a set time, the clerk assumes the card got lost and hands it out again. If someone brings a card
back and says "I can't do this one", the clerk puts it in a separate box for a person to look at.

The staff remember nothing. They can go home in the middle of the day, and the next person starts with whatever is in
the tray. The clerk does the remembering.

## The group is the tray

A [persistent subscription](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html) is that tray,
kept by KurrentDB. It belongs to one stream and has a **group** name. The sample has two:

| Group | Reads | Worker |
|---|---|---|
| `credit-check` | `$et-LoanRequested` | Credit Check |
| `decision-engine` | `$et-CreditChecked` | Decision Engine |

The two streams are the lists by event type from [Streams and event order](/concepts/streams).

```mermaid
flowchart TB
  S["$et-LoanRequested"] --> G["Group credit-check in KurrentDB<br/>remembers position and open events"]
  G -- "event" --> W["Credit Check"]
  W -- "ack: done" --> G
  W -- "nack: could not do it" --> G
  G -- "parks refused events" --> P["Parked events"]
```

The group lives in the database, not in the worker. Stop Credit Check, and the group stays and keeps collecting. Start
it again, and it gets everything it missed.

## How a worker sets it up

Both workers do the same three steps when they start: look for the group, create it if there is none, and connect.

```csharp
if (subscriptions is null || !subscriptions.Any())
{
    // ...
    await _subscriptionsClient.CreateToStreamAsync(
        StreamName,
        GroupName,
        new PersistentSubscriptionSettings(resolveLinkTos: true),
        cancellationToken: stoppingToken);
}
// ...
var subscription = await _subscriptionsClient.SubscribeToStreamAsync(
    StreamName,
    GroupName,
    EventAppeared,
    SubscriptionDropped,
    cancellationToken: stoppingToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

From then on the client library calls `EventAppeared` for each event, one at a time, and `SubscriptionDropped` once if
the connection ends.

::: details What the setup does in the odd cases
- **The very first start logs a warning.** KurrentDB answers "not found" when a stream has no groups at all. The client
  turns that into an exception, so the worker logs "Failed to list subscriptions for '$et-LoanRequested' in group
  'credit-check'." with a stack trace, and then creates the group. That is normal.
- **The check is for any group on the stream.** `subscriptions.Any()` doesn't look at the group's name. If someone adds
  another group to `$et-LoanRequested` first, Credit Check finds that one, skips the creation, and fails to connect to a
  group that doesn't exist.
- **A group that exists can't be created twice.** If listing fails for another reason, such as a timeout, the worker
  tries to create a group that is already there and KurrentDB refuses. That exception leaves `ExecuteAsync`, and .NET
  then [stops the program](https://learn.microsoft.com/dotnet/api/microsoft.extensions.hosting.hostoptions.backgroundserviceexceptionbehavior)
  by default.
:::

## Where a new group starts

The code sets one option, `resolveLinkTos`. It doesn't say where the group should start reading, and the default is
**the end of the stream**. A new group gets only the events added after the group was created.

After the first start this doesn't matter, because the group exists and remembers its place. It matters once: for events
stored before the group first existed. Nobody ever hands those to the worker, however often it restarts. An application
like that stays at Submitted for ever.

::: warning This can happen on the very first run
With Aspire, all the services start at the same time as soon as KurrentDB is ready. Automated Applicants stores its
first application at once. If it gets there before Credit Check has created its group, that application is never
scored. The same can happen one step later, between Credit Check and Decision Engine. Later runs are safe, because the
groups already exist, until you [reset the data](/operations/reset). The [deployment](/run/kedgr) avoids it by starting
Automated Applicants last.
:::

One more argument would make the group start at the first event instead. This is a sketch, not the repository's code:

```csharp
// Not in the repository.
new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start)
```

With this, a group that is deleted and created again also gets the whole history again. That does no harm to the
applications, for the reason explained in [Duplicates, retries and parking](/concepts/delivery), but every old event
would then end up parked.

## Ack, nack and silence

For each event the worker gives one of two answers, and there is a third outcome when it gives none:

| The worker | Code | KurrentDB |
|---|---|---|
| Did the work | `subscription.Ack(resolvedEvent)` | Marks the event as done |
| Could not do it | `subscription.Nack(...Park, reason, resolvedEvent)` | **Parks** the event |
| Says nothing for 30 seconds | None | Sends the event again |

A **nack** is a negative acknowledgment. It carries an instruction, and the workers always send `Park`:

| Nack action | What KurrentDB does |
|---|---|
| `Park` | Sets the event aside in the group's parked stream and goes on |
| `Retry` | Sends the event again |
| `Skip` | Forgets the event for this group |

Parking doesn't move or change the event. The `LoanRequested` stays in its application's stream. KurrentDB writes a link
to it, with the reason and the time, into a stream of the group's own, here
`$persistentsubscription-$et-LoanRequested::credit-check-parked`. The group then hands out the next event, and the
parked one waits until a person [replays it](/operations/parked-events).

An event that gets no answer comes back, up to 10 times. If the tenth retry also goes unanswered, KurrentDB parks it
itself, with the reason "Reached retry count of 10".

## Several workers, one group

If two copies of Credit Check connect to the group `credit-check`, KurrentDB deals the events out between them, like
two people working from the same tray. This is called
[competing consumers](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html). Each
event goes to one of them, and if that one disappears, its open events go to the other.

Two different groups on one stream don't compete. Each gets every event, like two departments with a tray each. The
sample runs one copy of each worker. [More load](/beyond/scaling) looks at what changes with more.

## The settings left at their defaults

These are the defaults of the .NET client in the version the sample uses, 1.6.1:

| Setting | Default | Meaning |
|---|---|---|
| `startFrom` | The end | Where a new group begins |
| `messageTimeout` | 30 seconds | How long KurrentDB waits for an answer |
| `maxRetryCount` | 10 | How often it sends an event again before parking it |
| `consumerStrategyName` | `RoundRobin` | Deals events out evenly between the connected workers |
| `maxSubscriberCount` | 0 | No limit on connected workers |
| `liveBufferSize`, `historyBufferSize` | 500 each | How many new and older events KurrentDB keeps in memory for the group |
| `readBatchSize` | 20 | How many it reads from disk at a time |
| `checkPointAfter`, `checkPointLowerBound` | 2 seconds, 10 events | How often it saves the group's position |

A worker has one more setting when it connects, `bufferSize`, with a default of 10. It is the number of events KurrentDB
sends ahead before it waits for answers.

::: details Why the two-second pause doesn't run into the 30 seconds
After each event, both workers wait two seconds so you can watch the applications move. The clock for an event starts
when KurrentDB sends it, not when the worker gets to it, and up to 10 are sent ahead.

KurrentDB sends the next event as soon as one is acknowledged, which is before the pause. In a full buffer that event
waits for ten pauses, so its answer comes about 20 seconds after it was sent. That is inside the 30. With a pause of 4
seconds it would be about 40. Events would then time out while they wait their turn, and KurrentDB would send them
again. Each repeat ends in a refused append and an error in the log, and takes one more pause. When you make a worker
slower, lower `bufferSize` or raise `messageTimeout` with it.
:::

::: details The group's own bookmark is saved late, and that shows when KurrentDB restarts
While KurrentDB runs, it knows exactly which events are done. It saves that position to disk only now and then: once at
least 10 more events are finished, and not within 2 seconds of the last save. KurrentDB's documentation
[says so](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html), and warns that
events can be received again. So when KurrentDB itself restarts, one of two things happens:

- **There is a saved position.** The group goes back to it, and hands out again the events finished since. The workers
  can't add them twice, so they park them.
- **There is none yet,** because the group never finished 10 events in one run of KurrentDB. The group then starts as
  it did when it was new, at the end of the stream. Events that were still waiting are not handed out.

The second case is easy to reach in a sample that adds four applications at a time: stop Credit Check, add an
application, then stop and start the KurrentDB container with Docker. (The Aspire dashboard would
[replace it with an empty one](/run/aspire).) It follows from how the server
[loads a group](https://github.com/kurrent-io/KurrentDB/blob/v26.1.1/src/KurrentDB.Core/Services/PersistentSubscription/PersistentSubscription.cs).
Starting the group from `StreamPosition.Start` closes this gap too.
:::

## When the subscription drops

The connection between a worker and its group can end: KurrentDB restarts, the network breaks, or the worker's own code
throws. The client library then calls `SubscriptionDropped`, and this is all it does:

```csharp
private void SubscriptionDropped(PersistentSubscription subscription, SubscriptionDroppedReason reason, Exception? exception)
{
    _logger.LogError(exception, "Subscription Dropped for '{EventStoreStream}' with reason '{SubscriptionDroppedReason}'.", subscription.SubscriptionId, reason);
}
```

It writes one line to the log. Nothing connects again. The worker's program keeps running, but it receives no more
events until someone restarts it.

Its health check doesn't notice. `/health` asks whether KurrentDB can be reached, not whether the worker is
subscribed, so once KurrentDB is back the worker reports that it is healthy while it does nothing. The events are safe
in the meantime. They wait in the group, and the restarted worker gets them, apart from the restart case in the box
above.

The web app handles the same problem with a loop that subscribes again, as
[Catch-up subscriptions](/concepts/catch-up-subscriptions) shows. The workers could use the same loop.
[What happens when a part fails](/operations/failures) follows this failure from start to finish.

<div class="deeper">

**Go deeper:** [Duplicates, retries and parking](/concepts/delivery) follows one event through a crash, and
[Credit Check](/services/credit-check) goes through the worker line by line.

</div>

## Learn more

- KurrentDB, [Persistent subscriptions on the server](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- KurrentDB, [Persistent subscriptions in the .NET client](https://docs.kurrent.io/clients/dotnet/v1.4/persistent-subscriptions.html)
- Enterprise Integration Patterns, [Competing Consumers](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html)
