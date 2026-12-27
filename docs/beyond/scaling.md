# More load

::: tip In short
The sample handles a few applications at a time, on purpose slowly enough to watch. To handle more, you can remove the
pause, run several copies of a worker, and run several copies of the web app. The way the code writes events already
makes that safe. The first real limit is the web app, which keeps every application in memory and reads all events
again at each start.
:::

## More clerks at the credit desk

When folders pile up at the credit desk, the bank can ask the clerk to work faster or hire a second one. With two
clerks, each new folder goes to one of them, never to both. That works because the clerks do not need to talk to each
other. Everything about an application is in its own folder.

The list on the wall is another matter. If every branch of the bank wants its own list, each has to copy it from all
the folders, and the more folders there are, the longer each morning's copying takes.

## Where the time goes today

Each worker handles one event at a time and then waits two seconds:

```csharp
await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

The pause is there so that you can follow an application on the screen. It also sets the ceiling: at most 30
applications per minute for one worker, however fast the computer is. For real work, delete it.

::: warning A longer pause would cause duplicates
KurrentDB sends a worker up to 10 events ahead and expects an answer for each within 30 seconds. The last of them waits
for the pauses before it, about 20 seconds in total today. With a pause of four seconds it would wait about 40, so
KurrentDB would deliver it again. The version check refuses the repeated work, but each repeat writes an error to the log
and costs one more pause.
:::

## Several copies of a worker

A [persistent subscription](/concepts/persistent-subscriptions) is built for this. The position belongs to the group on
the server, not to a program. If two copies of Credit Check connect to the group `credit-check`, KurrentDB gives each
event to one of them, in turns.

```mermaid
flowchart TB
  S["$et-LoanRequested<br/>group credit-check"] --> A["Credit Check<br/>copy 1"]
  S --> B["Credit Check<br/>copy 2"]
  A --> K[("KurrentDB<br/>loanRequest-…")]
  B --> K
```

Nothing in the code has to change, except for one race at the very first start. Both copies ask whether the group
exists, both hear no, and both try to create it. The second attempt fails and that program stops. Creating the group
once, before the workers start, avoids it.

### What about the order?

With several copies, events can finish in another order than they arrived. Here that does no harm:

- Each application has one `LoanRequested` and one `CreditChecked`, so two copies never work on the same step of the
  same application, apart from repeated deliveries.
- The order **within** an application is safe, because each append names the version it expects.
- Between applications no order is promised to anybody. Bob may get his answer before Alice.

If a worker did depend on order, you would want all events of one application to go to the same copy. KurrentDB has a
[strategy for that](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html), called pinned, which
picks the copy by the event's stream. Its documentation says this makes order problems rarer, but is no guarantee.

## Several copies of the web app

Each copy has its own [catch-up subscription](/concepts/catch-up-subscriptions), its own position and its own list in
memory. That works without changes to the reading side:

- **The lists may differ for a moment**, since one copy can be a little ahead.
- **Deciding stays safe.** Suppose two underwriters on two copies decide the same referral. Both copies expect the same
  version, KurrentDB accepts one, and the other person sees the message that the application changed.
- **Live updates reach everyone.** Each copy sends to its own browsers. All copies read all events, so no browser is
  left out.

The last point is unusual. The live updates use
[SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction), and several copies normally need a
**backplane**, a shared channel that passes each message on to every copy. Here, KurrentDB already does that job. A
backplane would send every update once per copy, so each browser would get it several times.

What you do need is **sticky sessions**. The server in front of the copies must send all requests of one SignalR
connection to the same copy. [Microsoft's hosting guide](https://learn.microsoft.com/aspnet/core/signalr/scale) explains
the exceptions.

## The web app's memory and its start

This is the limit that grows without any extra visitors. The web app keeps every application ever submitted, with its
whole history, and `GET /api/applications` sends all of them to each browser. At every start it reads all events from the
beginning. An application has three or four events, so a million applications are up to four million events before the
first page can be shown.

What usually helps, from small to large:

1. **Send less.** Return one page of results, and the history only when someone opens an application.
2. **Store the list.** Keep the [read model](/concepts/read-models) in a database, together with the position of the last
   event it includes. A restart then continues from that position. In return, you have a second store to back up, and
   you have to rebuild it when its shape changes.
3. **Keep only what people need.** Decided applications older than a year can move to an archive that nobody loads at
   startup.

::: details Deeper: snapshots, and why they do not help here
A **snapshot** is a saved state of one stream, so that a program can start from there instead of from the first event.
It helps when single streams are long, such as a bank account with thousands of movements. Here a stream has at most four
events, so there is nothing to shorten. The web app's problem is many short streams, and the cure for that is a stored
list with a position.
:::

## KurrentDB itself

All programs share one KurrentDB. It would take far more applications than a loan desk sees before that matters. Two
things are worth knowing when you plan:

- The streams `$et-…` that the workers read are made by a **system projection**. It writes an extra small link event for
  every event stored, so the database holds more than your own events. KurrentDB 25.1 and later, which
  includes the version here, also has
  [secondary indexes](https://docs.kurrent.io/server/v26.1/features/indexes/secondary.html). They find events by type
  without the links, but the workers would have to subscribe in another way to use them.
- A cluster, several KurrentDB servers with the same data, does not make writes faster. It is for
  [staying available](/beyond/backup).

## What this project would add first

1. Remove the two-second pause, or make it a setting that is zero outside the demo.
2. Create the subscription groups in one place, before any worker starts.
3. Page the list in the API, and load the history on demand.
4. Move the read model to a database, but only when the start takes longer than anyone wants to wait.

<div class="deeper">

**Go deeper:** [What to watch in production](/beyond/monitoring) shows how to see that a worker falls behind, which is
the sign that you need any of this.

</div>

## Learn more

- KurrentDB, [Persistent subscriptions and consumer strategies](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- Microsoft, [SignalR hosting and scaling](https://learn.microsoft.com/aspnet/core/signalr/scale)
- Microsoft, [Competing consumers pattern](https://learn.microsoft.com/azure/architecture/patterns/competing-consumers)
