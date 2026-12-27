# Persistent subscriptions

::: tip In short
Credit Check and Decision Engine receive their events through persistent subscriptions. KurrentDB remembers how far
each of them got, waits for a yes or a no on every event, and sets an event aside when a worker refuses it. This page
explains how that works, how the workers set it up, and what the settings they leave alone really mean. It also shows
where a new group starts, and what a worker does when its subscription drops.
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

Both workers use the same method for this, `ConsumeAsync` in the shared project. It creates the group, connects to it,
and then reads messages in a loop:

```csharp
await client.CreateGroupIfMissingAsync(streamName, groupName, logger, stoppingToken);

await using var subscription = client.SubscribeToStream(
    streamName, groupName, cancellationToken: stoppingToken);

await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
{
    switch (message)
    {
        // ...
    }
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

The `switch` handles two kinds of message. A `SubscriptionConfirmation` comes first and says that the worker is
connected. After that comes an `Event` for each event, one at a time. The `await foreach` waits whenever there is nothing
to read.

::: details What the setup does in the odd cases
- **The group exists already.** That is the normal case on every start but the first. KurrentDB answers "already exists",
  and the worker ignores that answer and connects.
- **Two copies start at the same moment.** Both try to create the group. One succeeds, the other gets "already exists",
  and both connect.
- **Another group exists on the same stream.** It makes no difference. The worker creates the group with its own name.
- **KurrentDB can't be reached.** The worker logs an error, waits two seconds and starts again from the first line.
:::

## Where a new group starts

When a group is created, somebody has to say where it starts reading. The default is **the end of the stream**: a new
group gets only the events added after it was created. Events stored before that are never handed to anyone, however
often the worker restarts.

For this sample that would be wrong. With Aspire, all the services start as soon as KurrentDB is ready, and Automated
Applicants stores its first application at once. If it got there before Credit Check had created its group, nobody would
ever score that application. So the code asks for the beginning:

```csharp
new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start)
```

Now it doesn't matter who comes first. A new group begins at the first event of its stream and works its way forward.
From then on the group remembers its place, and a restarted worker continues there.

The other side of this choice: a group that is deleted and created again gets the whole history again. That does no harm
to the applications. KurrentDB refuses every second answer, and the worker writes "already handled" and goes on, as
[Duplicates, retries and parking](/concepts/delivery) explains.

::: details The default is not a mistake
Starting at the end is right for a consumer that only cares about news. Think of a new worker that sends an email for
each approved application. Started at the beginning, it would write to every customer of the last years.
:::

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

The code sets `resolveLinkTos` and `startFrom`, and leaves the rest alone. These are the defaults of the .NET client in
the version the sample uses, 1.6.1:

| Setting | Default | Meaning |
|---|---|---|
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
again. Each repeat ends in a refused append and an "already handled" line in the log. When you make a worker slower,
lower `bufferSize` or raise `messageTimeout` with it.
:::

::: details The group's own bookmark is saved late, and that shows when KurrentDB restarts
While KurrentDB runs, it knows exactly which events are done. It saves that position to disk only now and then: once at
least 10 more events are finished, and not within 2 seconds of the last save. KurrentDB's documentation
[says so](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html), and warns that
events can be received again. So when KurrentDB itself restarts, one of two things happens:

- **There is a saved position.** The group goes back to it, and hands out again the events finished since.
- **There is none yet,** because the group never finished 10 events in one run of KurrentDB. The group then starts as
  it did when it was new, at the first event of the stream, and hands out all of them again.

Either way nothing is lost, and the workers can't add anything twice. For each repeated event they log "already handled"
and acknowledge it.

The second case is easy to reach in a sample that adds four applications at a time: stop and start the KurrentDB
container with Docker, and read the log of Credit Check. (The Aspire dashboard would
[replace the container with an empty one](/run/aspire).) It follows from how the server
[loads a group](https://github.com/kurrent-io/KurrentDB/blob/v26.1.1/src/KurrentDB.Core/Services/PersistentSubscription/PersistentSubscription.cs).
:::

## When the subscription drops

The connection between a worker and its group can end: KurrentDB restarts, or the network breaks. The `await foreach`
then throws an exception. Everything in `ConsumeAsync` sits inside a loop, so the worker logs the error, waits and
starts over:

```csharp
while (!stoppingToken.IsCancellationRequested)
{
    try
    {
        // ...
    }
    // ...
    catch (Exception exception)
    {
        logger.LogError(exception,
            "Subscription to '{StreamName}' in group '{GroupName}' dropped; resubscribing.",
            streamName, groupName);
    }

    await Task.Delay(RetryDelay, stoppingToken);
}
```

`RetryDelay` is two seconds. As long as KurrentDB is away, the worker writes this error again and again. When KurrentDB
answers, the worker logs "Subscribed to '$et-LoanRequested' in group 'credit-check'…" and gets what waited in the group.
Nobody has to restart it.

The health check says less than you might think. `/health` asks whether KurrentDB can be reached, not whether the worker
is subscribed. The two can differ for a moment, until the next try.

The web app's catch-up subscription uses the same kind of loop, as
[Catch-up subscriptions](/concepts/catch-up-subscriptions) shows.
[What happens when a part fails](/operations/failures) follows this failure from start to finish.

<div class="deeper">

**Go deeper:** [Duplicates, retries and parking](/concepts/delivery) follows one event through a crash, and
[Credit Check](/services/credit-check) goes through the worker line by line.

</div>

## Learn more

- KurrentDB, [Persistent subscriptions on the server](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- KurrentDB, [Persistent subscriptions in the .NET client](https://docs.kurrent.io/clients/dotnet/v1.4/persistent-subscriptions.html)
- Enterprise Integration Patterns, [Competing Consumers](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html)
