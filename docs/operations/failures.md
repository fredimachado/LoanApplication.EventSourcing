# What happens when a part fails

::: tip In short
No program in this sample calls another one, so a stopped program does not break the rest. Its work waits in KurrentDB,
the database that stores the events, and goes on when the program is back. KurrentDB itself is the exception. When it
stops, nothing can be written, and the two workers do not reconnect by themselves afterwards: you have to restart them.
:::

## When a desk is empty

Think of the bank where every application is a paper folder and staff only ever add a dated sheet. If the credit clerk
goes home sick, folders pile up on that desk. The front counter still takes new applications, and the underwriter still
decides the folders that are already on theirs. When the clerk is back, they work through the pile, and nothing is lost.

If the filing room is locked, everyone is stuck. The filing room of this sample is
[KurrentDB](https://www.kurrent.io/).

## Each part at a glance

| Stopped | What still works | What waits | How it recovers |
|---|---|---|---|
| Credit Check | New applications, manual decisions | Applications stay **Submitted** | Start it. It works through the pile |
| Decision Engine | Everything before the decision | Applications stay **Credit checked** | Start it. It works through the pile |
| Underwriting | Scoring and automatic decisions | Referrals, and everything on screen | Start it. It reads all events again |
| Automated Applicants | Everything else | Nothing | Nothing to recover |
| KurrentDB | Reading the page as it was | Everything that writes | `docker start`, then **restart both workers** |

You can try each one with the exercises in [Break it yourself](/run/break-it).

## Credit Check stops

New applications still arrive, because Automated Applicants and the **Simulate application** button write straight to
KurrentDB. They stay on **Submitted**. The Decision Engine has nothing new to do, and an underwriter can still decide
the referrals that are already there.

The waiting events are safe. Credit Check reads through a
[persistent subscription](/concepts/persistent-subscriptions), a subscription whose position KurrentDB keeps on the
server, in a group named `credit-check`. The group remembers what was handled while no worker is connected.

When Credit Check starts again, KurrentDB hands it the waiting events. It handles one at a time and pauses two seconds
after each, so ten waiting applications take a little over 20 seconds.

If the program stops in the middle of one application, KurrentDB gets no answer for that event and delivers it again.
[A crash between two steps](#a-crash-between-two-steps) says what happens then.

## The Decision Engine stops

This is the same story one step later. Applications get a score and stay on **Credit checked**. The group
`decision-engine` keeps the place, and the worker catches up after a restart.

## The web app stops

Scoring and automatic decisions go on. Only people are affected:

- An open page shows **Reconnecting…** and keeps the list it had. The browser tries again at once, then after 1 second,
  2 seconds, and so on up to every 5 seconds. It never gives up.
- **Simulate application** says "Could not reach the web app."
- Referrals wait, since nobody can decide them.

When the web app starts, it has nothing in memory. It reads every `loanRequest-` event from the beginning and rebuilds
its list. Until that is done, the API holds each request for up to 10 seconds and then answers `503` with "Read model is
still loading". The page asks again every 3 seconds. Once the browser is connected it loads the whole list, so it also
shows what happened while the web app was away. The [How it works page](/services/underwriting/flow-page) does not
replay it: the dots only move for events that arrive while the page is connected.

## Automated Applicants stops halfway

Each of the four applications is written by itself, about one second apart. Say the program stops after two. Those two
are complete and go through the normal steps. The other two were never submitted, and nothing remembers that they
were due.

Running the program again does not continue. It submits all four again with new ids, so Alice Spencer and Bob Johnson
now have two applications each. For sample data that is fine. A real import would need a stable id for each request, so
that a second run could see what was already there.

A failed write also ends the program, because nothing in
[`AutomatedLoanRequests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs) catches the error.

## KurrentDB stops

### What the visitor sees

The page still opens and lists every application, since the web app answers from memory. The badge still says **Live**,
because it reports the connection between the browser and the web app. But nothing moves:

- **Simulate application** shows "The server answered 500." after a few seconds.
- Deciding a referral shows the same message, and the decision is **not** stored. Try it again later.

The events that were stored are safe as long as the container still exists. To bring KurrentDB back with its events,
start that same container with Docker. The first command shows its name:

```sh
docker ps -a --filter name=eventstore
docker start eventstore-<code>
```

::: warning Do not start it from the dashboard
**Start** in the Aspire dashboard replaces the stopped container with a new, empty one, and the applications are gone.
[Reset the data](/operations/reset#you-may-lose-the-data-without-asking) lists the other cases in which that happens.
:::

### The workers do not come back by themselves

The web app reads in a loop. When its subscription fails, it logs "dropped; resubscribing", waits two seconds and starts
again from the last position it saw. It recovers without help.

The two workers have no loop. When their subscription ends, the KurrentDB client calls this method once:

```csharp
private void SubscriptionDropped(PersistentSubscription subscription,
    SubscriptionDroppedReason reason, Exception? exception)
{
    _logger.LogError(exception,
        "Subscription Dropped for '{EventStoreStream}' with reason '{SubscriptionDroppedReason}'.",
        subscription.SubscriptionId, reason);
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

It writes a log line and nothing else. The client does not subscribe again, and the program keeps running with no work
to do. It even looks healthy. `/health` checks that the program can read from KurrentDB, so it answers `503` while
KurrentDB is down and is fine again as soon as KurrentDB returns. The only signs left are the log line and applications
that no longer move.

::: warning After KurrentDB was down
Restart **credit-check** and **decision-engine**, for example with **Restart** in the **...** menu of each one's row on the
Aspire dashboard. Until you do, new applications stay on **Submitted**.
:::

This is the weakest spot of the sample. It keeps the workers short enough to read in one sitting, and a person is
watching. In a real system, the worker should subscribe again by itself.

::: details Deeper: a worker that subscribes again
**Not built.** The client library also offers `SubscribeToStream`, which returns the messages as a stream you read in a
loop. A worker could then have the same shape as the web app's
[`UnderwritingService`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs):

```csharp
while (!stoppingToken.IsCancellationRequested)
{
    try
    {
        await using var subscription = _subscriptionsClient.SubscribeToStream(
            StreamName, GroupName, cancellationToken: stoppingToken);

        await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
        {
            if (message is PersistentSubscriptionMessage.Event(var resolvedEvent, _))
                await Handle(subscription, resolvedEvent, stoppingToken);
        }
    }
    catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
    {
        _logger.LogError(exception, "Subscription to '{StreamName}' dropped.", StreamName);
    }

    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
}
```

`Handle` stands for the code that is in `EventAppeared` today. The smallest alternative is to stop the whole program
from `SubscriptionDropped` and let whatever runs it start it again. Aspire does not do that on your machine.
:::

### What the group remembers after a restart

A group does not save its position after every event. With the default settings the sample uses, KurrentDB writes a
**checkpoint**, the saved position, only after at least 10 handled events. That gives two edge cases when KurrentDB
restarts:

- **A checkpoint exists.** The events handled after it, up to 9 or so, are delivered again. The worker's write fails,
  because each of those applications already has its next event, and the event is
  [parked](/operations/parked-events), which means set aside. That is noise, not damage.
- **No checkpoint exists yet**, because fewer than 10 events were handled since the group was created. The group starts
  again where a new group starts, which by default is the **end** of the stream. An event that was still waiting is
  skipped, and its application stays where it was.

## A worker's first start

The same default matters on the very first run. A new group reads only events that arrive after it was created. All four
programs start as soon as KurrentDB is ready, and Automated Applicants writes its first application at once. If that
write lands before Credit Check has created its group, no worker ever sees the application, and it stays on
**Submitted**.

Passing `startFrom: StreamPosition.Start` to `PersistentSubscriptionSettings` would close that gap for new groups.
[Persistent subscriptions](/concepts/persistent-subscriptions) covers the settings.

If KurrentDB is not reachable at all when a worker starts, creating the group fails and the program stops with an
error.

## A crash between two steps

A worker does two things for each event: it writes the result, then tells KurrentDB "done", the **ack**. It can stop
between the two. KurrentDB delivers the event again, and the worker computes a new random score. But it writes with the
condition "only if the application is still at the version I read". It no longer is, so KurrentDB refuses the write and
the application keeps its first score. The repeated event is parked.

<div class="deeper">

**Go deeper:** [Duplicates, retries and parking](/concepts/delivery) follows that case step by step, and
[What to watch in production](/beyond/monitoring) says how to notice an idle worker before a customer does.

</div>

## Learn more

- KurrentDB, [Persistent subscriptions](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- Microsoft, [Worker services in .NET](https://learn.microsoft.com/dotnet/core/extensions/workers)
- Aspire, [Resource lifetimes](https://aspire.dev/app-host/resource-lifetimes/)
