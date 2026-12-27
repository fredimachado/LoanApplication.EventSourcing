# Parked events

::: tip In short
A worker that cannot handle an event does not try it again. It asks KurrentDB to **park** the event, which means to set
it aside and go on with the next one. The application then stops moving. You can look at parked events in KurrentDB's
web page and send them back to the worker, but that only helps when the reason for the failure is gone.
:::

## The tray on the corner of the desk

The credit clerk opens a folder and cannot read the form. Stopping all work would be worse than skipping one folder, so
the clerk puts it in a tray on the corner of the desk, with a note saying what is wrong, and takes the next one. Someone
has to look in the tray now and then. If nobody does, that applicant waits and hears nothing.

KurrentDB has such a tray for every [persistent subscription](/concepts/persistent-subscriptions) group, the reading
position it keeps for each worker. The sample has two groups, so there are two trays.

| Worker | Reads | Its parked events are in |
|---|---|---|
| Credit Check | `$et-LoanRequested` | `$persistentsubscription-$et-LoanRequested::credit-check-parked` |
| Decision Engine | `$et-CreditChecked` | `$persistentsubscription-$et-CreditChecked::decision-engine-parked` |

The web app has no tray. Its [catch-up subscription](/concepts/catch-up-subscriptions) keeps its own position, and it
skips an event it cannot read, with an error in its log.

## What gets an event parked

Both workers share the code that takes events from the group. Every failure, except one that we come to below, ends
here:

```csharp
catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
{
    logger.LogError(exception,
        "Failed to handle event {EventNumber} in '{StreamId}'; parking it.",
        source.EventNumber, source.EventStreamId);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

A **nack** is the opposite of an ack: "I did not handle this". With `Park`, KurrentDB sets the event aside at once,
without another attempt. So a failure that lasts one second parks the event just like one that lasts for ever.

The line in the log is the same for every cause. The exception below it tells them apart:

| Why it was parked | The exception in the log | Can a replay help? |
|---|---|---|
| The write failed for a moment | An error from KurrentDB, such as a timeout | Yes |
| The worker could not read the event | An error about the JSON or the .NET type | Only after you fix the cause |

**A repeated event is not parked.** When an event comes a second time and the first time worked, KurrentDB refuses the
write with a wrong expected version error. That is the one exception to the rule. The worker logs "was already handled",
acknowledges the event and goes on.

**KurrentDB has to be there.** Parking is a request to KurrentDB. If KurrentDB is down, the event is not parked. It
waits in the group and is delivered again when the worker has connected again.

There is one more way into the tray. If a worker gives no answer for 30 seconds, KurrentDB delivers the event again, and
after 10 retries it parks the event itself. The workers always answer, so in this sample you are unlikely to see it.

## What it looks like on the page

The Applications page does not know about parked events. It only shows that an application has stopped:

- An application stuck on **Submitted** has a `LoanRequested` that was parked or that Credit Check has not taken yet.
- An application stuck on **Credit checked** has the same problem with `CreditChecked` and the Decision Engine.

A stopped worker looks the same. If every new application is stuck, suspect the worker first, as
[What happens when a part fails](/operations/failures) explains. If only one is stuck, look for a parked event.

## Find a parked event

While the AppHost runs, KurrentDB's web page is at `http://localhost:32113`.

1. Click **Legacy UI**, then **Persistent Subscriptions**.
2. Click **+** next to `$et-LoanRequested` or `$et-CreditChecked` to see the row of its group.
3. Click **View Parked Messages** in that row. An empty list means that nothing is parked. You can also type the parked
   stream's name from the first table into **Stream Browser**.

These pages do not show how many events are parked. KurrentDB tells you over HTTP. This returns
[JSON](https://www.json.org/) with a `parkedMessageCount` field:

```sh
curl http://localhost:32113/subscriptions/%24et-LoanRequested/credit-check/info
curl http://localhost:32113/subscriptions/%24et-CreditChecked/decision-engine/info
```

`%24` is how a dollar sign is written in a URL.

An entry in the parked stream is a link, a small event that points at the original one in `loanRequest-<id>`. The
original stays where it was. The link's own metadata holds the reason: the words "Client explicitly NAK'ed message.",
then the message of the exception. For an event that the worker could not read, that message names the class or the JSON
that caused the trouble. Click **JSON** next to an entry to see it under **Link metadata**.

## Check the application first

Before you send anything back, open the application's own stream, `loanRequest-<id>`, and look at its last event:

- **The parked event is the last one.** The work was never done, and a replay can do it.
- **There is already a newer event.** The work was done. The write can have been stored although the answer got lost. A
  replay does no harm: the worker logs "was already handled" and acknowledges the event, so it leaves the tray.

The reason is in how the workers write. They append with the version of the event they read, so the append succeeds only
while that event is still the last one in the stream.

## Replay

Make sure the worker is running **and** subscribed. The `info` answer above has a `connections` list, and it is empty
when no worker is listening. Then click **Replay Parked Messages** on the group, or use HTTP:

```sh
curl -X POST -H "Content-Length: 0" \
  http://localhost:32113/subscriptions/%24et-LoanRequested/credit-check/replayParked
curl -X POST -H "Content-Length: 0" \
  http://localhost:32113/subscriptions/%24et-CreditChecked/decision-engine/replayParked
```

KurrentDB hands all parked events to the worker again and empties the tray. An event that fails again is parked again.
To replay only the oldest ones, add `?stopAt=` and a number to the address. KurrentDB then replays the entries whose event
number in the parked stream is lower than that one.

A replay is safe to repeat. An application can never get two scores or two automatic decisions, because of the version
check.

::: details Deeper: why the worker should be connected before you replay
KurrentDB reads the parked events into memory, queues them for the group and then marks them as replayed in the parked
stream. From then on the queue in memory is where they live. If KurrentDB restarts before a worker has taken them, they
are in neither place. With a connected worker that window is short.
:::

## When a replay cannot help

**The event cannot be read.** The stored metadata names the .NET class of the event. If someone renamed or moved that
class, reading fails every time, and a replay only moves the event through the tray once more. Fix the code first, start
the worker, then replay. [Changing events](/beyond/changing-events) explains how to change an event without this.

**Nobody needs the work any more.** Perhaps you have submitted a new application instead. You can leave the event in the
tray. To clear the tray, delete the parked stream with **Delete** in the **Stream Browser**. That removes the links and
leaves the applications alone. Check every entry first, since the tray is cleared as a whole.

**Nothing is parked.** Then the event itself is not the problem. It still waits in the group, because the worker is
stopped or has no connection. There is nothing to replay. As soon as the worker is subscribed, it gets the event.

## Why park at once?

Three choices were possible for a failed event: try again, park, or skip. Skipping loses it. Trying again helps with
short problems, and KurrentDB supports it with `PersistentSubscriptionNakEventAction.Retry`, up to 10 times by default.
But a retry without a delay can use up all its attempts in the same second.

Parking at once is the simplest rule to read, and no event is lost. The price is that somebody has to look. A real
system would retry the short problems a few times, park the rest, and send an alert when the count of parked events is
above zero.

<div class="deeper">

**Go deeper:** [Duplicates, retries and parking](/concepts/delivery) explains why a delivery can happen twice, and
[What to watch in production](/beyond/monitoring) shows the numbers KurrentDB publishes about parked events.

</div>

## Learn more

- KurrentDB, [Parked messages](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html#parked-messages)
- KurrentDB, [The admin UI](https://docs.kurrent.io/server/v26.1/features/admin-ui.html)
- Microsoft, [Dead-letter queues](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-dead-letter-queues),
  the same idea in a message queue
