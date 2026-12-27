# The list behind the page

::: tip In short
`UnderwritingService` reads the events of all applications from the first one ever written and then keeps listening.
`LoanApplicationStore` turns them into a list in memory. The API waits until the first pass is finished, so nobody sees
half a list. If the connection drops, the service picks up right after the last event it saw.
:::

## One reader, one board

Think of the person who keeps the board on the wall. In the morning the board is empty. They open the cabinet at the
oldest sheet and work forward, updating the board with each one. Until they reach the newest sheet, a sign says "please
wait". Then the sign comes off. From now on they stand at the cabinet, and whenever a sheet goes in, they update the board
and call out what changed.

Only this person writes on the board. That one rule removes a whole group of problems.

```mermaid
stateDiagram-v2
  state "Replaying history" as Replay
  state "Live" as Live
  state "Waiting 2 seconds" as Wait
  [*] --> Replay: start at the first event
  Replay --> Live: CaughtUp
  Live --> Wait: connection drops
  Replay --> Wait: connection drops
  Wait --> Replay: before the first CaughtUp
  Wait --> Live: after it
```

## Subscribing to all applications

The workers read one stream each. The web app needs every event of every application, so it uses a different kind of
subscription, from [`UnderwritingService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs):

```csharp
await using var subscription = client.SubscribeToAll(start,
    filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
    cancellationToken: stoppingToken);
```

`SubscribeToAll` reads KurrentDB's global log, in which all events of all streams stand in the order they were written.
The filter keeps the streams whose name begins with `loanRequest-`. KurrentDB does the filtering, so links, system events
and other streams never reach the program.

`start` is where to begin. It is `FromAll.Start` at first, the very beginning of the log. This is a
[catch-up subscription](/concepts/catch-up-subscriptions): the server remembers nothing about this reader. There is no
group and no ack.

## What happens for each event

The subscription delivers messages one by one. This is the branch for an event:

```csharp
case StreamMessage.Event(var resolved):
    start = FromAll.After(resolved.OriginalPosition!.Value);
    LoanApplicationView? view;
    try
    {
        view = store.Apply(resolved.Deserialize<IEvent>(), resolved.Event.EventNumber.ToUInt64());
    }
    catch (Exception exception)
    {
        logger.LogError(exception,
            "Skipping event {EventNumber} in '{StreamId}': the read model could not apply it.",
            resolved.Event.EventNumber, resolved.Event.EventStreamId);
        continue;
    }

    // Before CaughtUp this is history being replayed, not news for open browsers.
    if (view is not null && caughtUp)
        await hub.Clients.All.SendAsync("ApplicationChanged",
            new ApplicationChanged(view, view.History[^1]), stoppingToken);
    break;
```

1. **Remember the position.** `start` moves to just after this event. If the connection drops, the next subscription
   begins there.
2. **Turn the JSON into an event and apply it.** The store updates the application's entry, using the event's number in
   its own stream as the revision.
3. **Go on if that fails.** The service logs an error and takes the next event. One bad event must not stop the list for
   everyone.
4. **Tell the browsers**, but only for news. `view.History[^1]` is the last history entry, the one this event just added.

## Changing the list

[`LoanApplicationStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationStore.cs) is a dictionary from application id to
`LoanApplicationView`. Its `Apply` method finds the current entry and asks a separate function for the new one:

```csharp
var current = _applications.GetValueOrDefault(applicationId);
var updated = LoanApplicationProjection.Apply(current, @event, revision);
if (updated is null || ReferenceEquals(updated, current))
    return null;

_applications[applicationId] = updated;
return updated;
```

`LoanApplicationProjection.Apply` holds the rules: what a `CreditChecked` does to an entry, what a `LoanDenied` does.
[Read models and projections](/concepts/read-models) goes through it. It never changes an entry. It returns a new one, or
the same one when the event does not fit. That happens in two cases:

- an event for an application whose `LoanRequested` was never seen
- a second `LoanRequested` for the same id

In both, `Apply` returns `null` and no browser is told.

::: details Why there is no lock
A web server handles many requests at the same time, so several threads read the list while the service writes to it. Three
things keep that safe without a lock around the whole:

- **One writer.** Only `UnderwritingService` calls `Apply`, and it handles one event at a time. "Read the entry, compute,
  write it back" cannot be interrupted by another writer.
- **A dictionary made for this.**
  [`ConcurrentDictionary`](https://learn.microsoft.com/dotnet/api/system.collections.concurrent.concurrentdictionary-2)
  allows reads during a write.
- **Entries that never change.** A `LoanApplicationView` is an immutable record. A request that is turning one into JSON
  cannot see it half updated, because an update puts a new object in its place.

If a second writer were added one day, `Apply` could lose an update. The comment above the method says so.
:::

## No half lists

While the service reads history, the list is incomplete. An application that was approved last week may still look
undecided, because its last event has not been read yet. Showing that would be worse than showing nothing. An underwriter
could try to decide about something that was settled long ago.

KurrentDB sends the message `CaughtUp` when a subscription has reached the end of the log. The service passes it on:

```csharp
case StreamMessage.CaughtUp:
    if (!caughtUp)
        logger.LogInformation("Read model caught up with {Count} applications.",
            store.GetAll().Count);
    caughtUp = true;
    store.MarkCaughtUp();
    break;
```

`MarkCaughtUp` completes a [`Task`](https://learn.microsoft.com/dotnet/api/system.threading.tasks.taskcompletionsource)
named `CaughtUp` in the store. Every endpoint that reads the list waits for that task first, for at most 10 seconds. After
that it answers `503` with `Read model is still loading`, and the page tries again by itself.

The wait costs nothing later. A completed task stays completed, so for the rest of the program's life the check passes at
once.

## When the connection drops

All of this runs in a loop:

```csharp
catch (Exception exception)
{
    logger.LogError(exception,
        "Subscription to '{StreamPrefix}*' dropped; resubscribing.", StreamPrefix);
    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
}
```

After two seconds the loop subscribes again from `start`. It keeps doing so until KurrentDB answers, so the web app
recovers without a restart. The two workers have the same kind of loop, and
[What happens when a part fails](/operations/failures) follows all three through an outage.

`caughtUp` stays `true` after the first time. The events that were missed during the break are therefore pushed to the
browsers as news. That is right, because the open pages have not seen them.

## What happens at the edges

**An event cannot be turned back into an object.** It is skipped with an error in the log, and the entry of that
application misses one step. The list stays that way until the program restarts with code that can read the event. A
restart replays everything, so nothing has to be repaired.

**Applying an event throws an exception.** An example is a stored `LoanRequested` without a customer: the JSON is valid,
but the code that reads the customer's name fails. The same `catch` handles this case. The event is skipped, the
subscription goes on, and the entry stays as it was before.

**Sending to the browsers fails.** This step is outside the inner `try`, so the exception ends the subscription, and the
log says that it **dropped**. `start` was already moved past the event, and the list already has it, so the service
subscribes again after it. The order of the steps is a choice. If `start` moved last, the same event would be applied a
second time.

**History is long.** Every start reads all events. With the sample's few hundred that takes a moment. With millions, the
web app would answer `503` for a good while after each start. [More load](/beyond/scaling) describes what teams do then.

**The database is emptied while the web app runs.** The list does not notice. It keeps the old applications until the
program restarts, because no event says "forget this". The position it remembers also belongs to the old log.
[Reset the data](/operations/reset) covers the steps.

::: details What the position is made of
A position in the global log is a pair of numbers, called commit and prepare. The service only passes it back to KurrentDB
and never looks inside.

It is not the same as the revision. The revision counts events within one stream: 0, 1, 2. The position says where the
event is in the log that all streams share. The service needs the position to continue reading and the revision to detect
[conflicts](/concepts/concurrency).
:::

<div class="deeper">

**Go deeper:** [Manual decisions](/services/underwriting/manual-decision) uses this list to decide whether an underwriter
is allowed to decide. [Catch-up subscriptions](/concepts/catch-up-subscriptions) compares both kinds of subscription.

</div>
