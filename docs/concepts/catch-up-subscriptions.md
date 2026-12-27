# Catch-up subscriptions

::: tip In short
Underwriting, the web app, reads every event of every application from the beginning, and then keeps listening for new
ones. This is a catch-up subscription: one stream of messages, first the past and then the present. The reader
remembers its own place, not the database. This page explains the loop that does it, what happens when the connection
drops, and how it differs from the subscriptions the workers use.
:::

## Reading the journal with your own bookmark

The archive in our bank keeps a journal with one line for every sheet that comes in, in order. Someone new joins the
underwriting desk and wants to know everything about every open application. They open the journal at page one and read.
After a while they reach the last line. They keep the book open, and whenever a clerk adds a line, they read that too.

The archive doesn't know how far they got. If they lose their bookmark, they start again at page one. That costs time
but does no harm, because reading changes nothing.

Compare that with the [trays](/concepts/persistent-subscriptions) of the credit department, where the clerk keeps track
of every card and wants a signature. The trays are for work that must be done once. The journal is for anybody who wants
to know what happened.

## The loop in the web app

`UnderwritingService` is a [background service](https://learn.microsoft.com/dotnet/core/extensions/workers), code that
runs for as long as the web app does. Its heart is a loop around one subscription:

```csharp
var caughtUp = false;
var start = FromAll.Start;
while (!stoppingToken.IsCancellationRequested)
{
    try
    {
        await using var subscription = client.SubscribeToAll(start,
            filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
            cancellationToken: stoppingToken);

        await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
        {
            switch (message)
            {
                case StreamMessage.Event(var resolved):
                    start = FromAll.After(resolved.OriginalPosition!.Value);
                    // ... apply the event to the read model
                    break;

                case StreamMessage.CaughtUp:
                    // ...
                    caughtUp = true;
                    store.MarkCaughtUp();
                    break;
            }
        }
    }
    // ...
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs)

Four parts of it do the work:

- **`FromAll.Start`** is page one of the journal, the [`$all` log](/concepts/streams).
- **The filter** asks for streams whose names start with `loanRequest-`. KurrentDB applies it before it sends anything.
- **`start`** is the bookmark. It moves forward with every event.
- **`StreamMessage.CaughtUp`** is KurrentDB saying "that was the past, from here on it is live".

```mermaid
flowchart TB
  A["Start at the beginning of $all"] --> B["Read stored events"]
  B --> C["CaughtUp message"]
  C --> D["Wait for new events"]
  D -- "new event" --> D
  B -- "connection drops" --> E["Wait 2 seconds"]
  D -- "connection drops" --> E
  E -- "start again after the last event" --> B
```

## Why the CaughtUp message matters

The same loop handles a loan from last month and a loan from this second, but the web app must not treat them the same:

- **Before `CaughtUp`,** the list of applications is incomplete. The HTTP API waits, and answers 503 if it has to wait
  longer than 10 seconds, instead of showing half a list. See [Eventual consistency](/concepts/consistency).
- **Before `CaughtUp`,** nothing goes to open browsers. A browser that is connected during a restart would otherwise
  see every old application fly past as if it were news. See [Live updates](/concepts/real-time).

`CaughtUp` is a message in the stream, in its right place between the last old event and the first new one. The code
doesn't have to guess with a timer.

::: details When there is nothing to read
On a database without applications no event comes before `CaughtUp`, so the app is ready at once with an empty list.

KurrentDB can send `CaughtUp` more than once in one subscription, when a reader falls behind and catches up again. The
code is ready for that. It logs the message only the first time, and `MarkCaughtUp` does nothing the second time.
:::

## When the connection drops

A catch-up subscription can end like any other connection. This one is inside a `while` loop, so its end is not the end
of the story:

```csharp
catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
{
    return;
}
catch (Exception exception)
{
    logger.LogError(exception, "Subscription to '{StreamPrefix}*' dropped; resubscribing.", StreamPrefix);
    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
}
```

The first `catch` is the web app shutting down, which is no error. Anything else is logged, and after two seconds the
loop subscribes again. It doesn't start at page one. `start` still points just after the last event it saw, so it gets
only what it missed.

`caughtUp` stays `true` across a reconnect, on purpose. The events that arrived during the break are real news for the
browsers that are open, so they are sent out.

The workers live through a dropped connection in the same way, with
[a loop of their own](/concepts/persistent-subscriptions). The difference is the bookmark: theirs is in KurrentDB, so
they simply ask for the next event.

::: details Why no event is applied twice
The loop moves `start` before it applies the event, not after. If something fails while the event is being handled, the
next subscription begins after that event, not at it.

That order suits this program. The view an application is shown in would otherwise get the same line in its history
twice, because the [projection](/concepts/read-models) doesn't check whether it has seen an event before.

Two things can fail after the move. An event that can't be read or applied is logged as an error and skipped, and the
loop goes on with the next one. A message to the browsers that fails ends the subscription, and the loop subscribes
again after that event. If the message was lost, the next refresh of the page repairs it.

A reader that writes to a database would choose the other way, or better, save the bookmark and the result in one
transaction.
:::

::: details The bookmark lives in memory
`start` is a variable. When the web app restarts, it is gone, and so is the list it belongs to. Both start again from
nothing, which keeps them in step with each other.

That is the simplest design that is correct, and with a few hundred events a restart takes a moment. The time grows with
the history, though, because every event ever stored for every application is read again.
[More load](/beyond/scaling) describes the next step, a stored read model with a stored bookmark, called a
**checkpoint**.
:::

::: details Checkpoints in a filtered subscription
With a filter, KurrentDB may read thousands of events without finding one to send. The client can also receive
`AllStreamCheckpointReached` messages, which say "I have looked this far". A reader with a saved bookmark should store
those as well, or it would search the same empty stretch again after each restart.

This loop ignores them. After a dropped connection it resumes from the last `loanRequest-` event it received, and
KurrentDB skips the rest once more. For a break of a few seconds that is nothing.
:::

## Persistent or catch-up?

| | Persistent subscription | Catch-up subscription |
|---|---|---|
| Who remembers the place | KurrentDB | The reader |
| Used here by | Credit Check, Decision Engine | Underwriting |
| Each event goes to | One worker of the group | Every reader |
| Answer per event | Ack or nack | None |
| Order | Usually, not promised | Always |
| When an event fails | Retried or [parked](/concepts/delivery) | The reader decides, here it logs an error and skips |
| Start again from the beginning | Delete the group and create it again, from `StreamPosition.Start` | Start with `FromAll.Start` |

A rule of thumb: use a persistent subscription for **work to be done**, where each event must be handled once and
several workers may share the load. Use a catch-up subscription for **knowledge to be kept**, where each reader builds
its own picture and needs every event in order.

That is why the web app uses this kind. If two copies of it shared a persistent subscription, each would get half of the
events, and both would show half a list.

::: details Could the workers use a catch-up subscription?
Yes, and many systems do it that way. Each worker would read `$et-LoanRequested` in order and save its own place.

It would gain a fixed order and control over the place where it starts. It would have to build what the group gives it
for free: a stored checkpoint, retries, a place for events that fail, and a way to share the work between copies. For
small workers like these the group is less code.
:::

<div class="deeper">

**Go deeper:** [Read models and projections](/concepts/read-models) shows what the web app makes of these events, and
[The list behind the page](/services/underwriting/read-model) goes through this service line by line.

</div>

## Learn more

- KurrentDB, [Catch-up subscriptions in the .NET client](https://docs.kurrent.io/clients/dotnet/v1.4/subscriptions.html)
- Microsoft, [Background services in .NET](https://learn.microsoft.com/dotnet/core/extensions/workers)
