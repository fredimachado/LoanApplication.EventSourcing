# Credit Check

::: tip In short
Credit Check waits for new loan applications, gives each one a random score from 1 to 9 and adds the score to the
application's stream. KurrentDB hands it the events and remembers how far it got. This page goes through the program from
its first line to the acknowledgement at the end of each event, and then through what happens when a step fails.
:::

## The second desk

At the bank, new folders land in a tray on the credit clerk's desk. The clerk takes the top folder, looks up the
applicant, adds a sheet that says "score: 6" with today's date, and puts the folder back in the cabinet. Then the clerk
ticks the folder off a list, so that nobody hands it over again.

Credit Check is that clerk. The "look up" is a random number, because the sample has no credit bureau to ask.

```mermaid
flowchart TB
  Req["$et-LoanRequested<br/>every LoanRequested event"]
  Group["Group credit-check<br/>KurrentDB remembers the position"]
  CC["Credit Check<br/>draws a score from 1 to 9"]
  Stream["loanRequest-{id}<br/>the application's own stream"]
  Req --> Group
  Group -->|"hands over one event"| CC
  CC -->|"appends CreditChecked"| Stream
  CC -.->|"ack or park"| Group
```

`$et-LoanRequested` is a [stream that KurrentDB fills by itself](/concepts/streams) with a link to every event of the
type `LoanRequested`. Credit Check reads that one stream, however many applications there are.

## How it starts

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");
builder.Services.AddSingleton(
    new KurrentDBPersistentSubscriptionsClient(KurrentDBClientSettings.Create(
        builder.Configuration.GetConnectionString("eventstore")!)));
builder.Services.AddHostedService<CreditCheckService>();

var app = builder.Build();
app.MapDefaultEndpoints();
app.Run();
```

Credit Check has no pages and no API. It still has a small web server, because `MapDefaultEndpoints()` gives it a
`/health` address, where a tool on a server can ask "are you well?".

It uses two clients for KurrentDB. `KurrentDBClient` reads and appends events. `KurrentDBPersistentSubscriptionsClient`
manages [persistent subscriptions](/concepts/persistent-subscriptions), in which the server remembers a reader's
position. The Aspire package registers only the first, so `Program.cs` builds the second by hand from the same
connection string.

The work itself is in [`CreditCheckService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs), a background service. Its
`ExecuteAsync`, the method that .NET calls when the program starts, is one statement:

```csharp
protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
    _subscriptionsClient.ConsumeAsync(
        StreamName, GroupName, CheckCreditScore, _logger, stoppingToken);
```

In words: "read `$et-LoanRequested` as the group `credit-check`, and call `CheckCreditScore` for each event". The clerk's
own work is `CheckCreditScore`. Taking folders from the tray and ticking them off is the same at every desk, so it is in
a method that both workers share, `ConsumeAsync` in
[`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs).
The next two sections go through it.

## Making sure the group exists

A persistent subscription belongs to a named **group**, and somebody has to create the group once. `ConsumeAsync` tries
to create it each time it connects:

```csharp
try
{
    await client.CreateToStreamAsync(
        streamName,
        groupName,
        // The default start is the end of the stream, which skips events stored
        // before the group existed.
        new PersistentSubscriptionSettings(
            resolveLinkTos: true, startFrom: StreamPosition.Start),
        cancellationToken: cancellationToken);

    logger.LogInformation("Created group '{GroupName}' on '{StreamName}'.",
        groupName, streamName);
}
catch (RpcException exception) when (exception.StatusCode == StatusCode.AlreadyExists)
{
}
```

On a new database, KurrentDB creates the group, and the log says
`Created group 'credit-check' on '$et-LoanRequested'.` On every later start the group is there already. KurrentDB then
answers "already exists", and the empty `catch` ignores that one answer. After that the program subscribes, and
KurrentDB starts handing over events.

The code chooses two settings:

- **`resolveLinkTos: true`.** The entries in `$et-LoanRequested` are links, and this setting tells KurrentDB to deliver
  the event behind each link.
- **`startFrom: StreamPosition.Start`.** A new group begins at the first event of the stream. An application that was
  submitted before the group existed is therefore scored too.

Everything else keeps the client's defaults, which are listed in
[Events and streams](/reference/events#persistent-subscription-groups).

::: details Two things to know about the group
**The code does not ask first whether the group exists.** Between the question and the creation, another copy of the
program could create it. Trying, and accepting "already exists", has no such gap. Other groups on the same stream do not
matter either, because the code names the one it wants.

**The settings count only when the group is created.** KurrentDB stores them with the group. If you change them in the
code, a group that exists keeps the old ones. [Persistent subscriptions](/concepts/persistent-subscriptions) explains
what happens when you delete a group.
:::

## Reading one event

`ConsumeAsync` reads the messages from KurrentDB in a loop, one after the other. This is what it does with an event:

```csharp
case PersistentSubscriptionMessage.Event(var resolvedEvent, _):
    // Event is null when the link points to an event that was deleted.
    var source = resolvedEvent.Event ?? resolvedEvent.OriginalEvent;
    try
    {
        await handle(resolvedEvent, stoppingToken);
        await subscription.Ack(resolvedEvent);

        // Slows the sample down, so that you can follow the events on the screen.
        await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
    }
    // ...
```

`source` is only for the log. It names the application's event or, if somebody deleted that event, the link to it.

`handle` is the method that the worker passed in, here `CheckCreditScore`. `Ack`, short for acknowledge, tells KurrentDB
that this event is done. Only now does the group's position move past it.

`CheckCreditScore` begins by turning the stored JSON back into a `LoanRequested`:

```csharp
var @event = resolvedEvent.Deserialize<LoanRequested>();
```

`Deserialize` throws an exception when that fails, for example because the metadata names a class that no longer exists.
Credit Check does not catch it. [When something fails](#when-something-fails) shows who does.

## Drawing the score

```csharp
var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(
    @event.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);

await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);

_logger.LogInformation("Credit checked for '{EventId}' with score '{CreditScore}'.",
    creditChecked.Id, creditChecked.Score);
```

1. **Draw.** The upper bound of `Next(1, 10)` is not included, so the score is 1 to 9, each equally likely. The amount
   and the applicant play no part.
2. **Build the event.** `CreditChecked` carries the application's id, the score, the national ID and the time.
3. **Append it to the application's own stream**, under one condition. The stream's last event must still be the
   `LoanRequested` that was just read. `EventNumber` is that event's position, 0 for the first event in a stream.
4. **Write it to the log.** This comes after the append, so every score in the log is also in the stream.

Then the method returns, and `ConsumeAsync` sends the ack. That order matters. If the worker acknowledged first and then
crashed, the application would have no score and nobody would try again. The other way round, a crash can only cause a
second delivery, and the condition in step 3 deals with that. [Duplicates, retries and parking](/concepts/delivery) goes through the cases.

::: details Why the condition matters more here than usual
Suppose Credit Check appends the score 6 and crashes before the ack. KurrentDB delivers the same `LoanRequested` again,
and the program draws a new number, say 2. Without the condition, the stream would hold two different scores for one
application.

With it, KurrentDB refuses the second append, because the stream has moved past revision 0. The 6 stays, and the worker
takes the refusal as "already handled".
:::

## When something fails

An exception from `CheckCreditScore` ends up in one of two `catch` blocks in `ConsumeAsync`:

```csharp
catch (WrongExpectedVersionException)
{
    // The answer to this event is already in the stream, so this is a second delivery.
    logger.LogInformation("Event {EventNumber} in '{StreamId}' was already handled.",
        source.EventNumber, source.EventStreamId);
    await subscription.Ack(resolvedEvent);
}
catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
{
    logger.LogError(exception,
        "Failed to handle event {EventNumber} in '{StreamId}'; parking it.",
        source.EventNumber, source.EventStreamId);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

**The first is the refused append.** The stream has moved past the request, so the score is already there. The worker
writes an information line, acknowledges the event and takes the next one, without the pause.

**The second is everything else.** The worker **parks** the event: `Nack` means "not acknowledged", and `Park` asks
KurrentDB to put the event aside in a separate stream and go on with the next one. There is one attempt per delivery. A
short network problem and a hopeless event are treated alike: both are parked, with the exception's message as the
reason. The application then stays at **Submitted** until somebody
[replays the parked event](/operations/parked-events).

Parking needs KurrentDB. If KurrentDB itself is gone, the nack fails too, the worker connects again, and the event comes
again.

| What happens | Where the event goes | What the application looks like |
|---|---|---|
| Score appended, ack sent | Done | Credit checked |
| KurrentDB refuses the append because the stream moved on | Done, "already handled" | Fine, it already has a score |
| The event cannot be read | Parked | Submitted, until the code can read it and somebody replays it |
| The append fails, but KurrentDB still answers | Parked | Submitted, until a replay |
| KurrentDB is gone | Delivered again after the reconnect | Submitted, until KurrentDB is back |
| The program stops before the ack | Delivered again | Depends on whether the append got through |

## The two-second pause

After the ack, `ConsumeAsync` waits with `await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken)`. The pause has no
technical purpose. It slows the sample down, so that you can follow the events on the screen.

Because it comes **after** the ack, a single application is scored as soon as it arrives. When several arrive together,
each one waits for the pauses of those before it, because the client hands over one event at a time. Automated Applicants
submits one application per second and Credit Check handles one every two seconds, so a short queue builds up. One copy
of the program gets through at most 30 applications a minute.

::: details The pause and the server's timeout
KurrentDB sends the client up to 10 events ahead, so that the next one is already there when the current one is done.
Each of those has 30 seconds to be acknowledged. After that, KurrentDB assumes that it was lost and delivers it again.

With two seconds per event, the last of 10 buffered events waits for about 20 seconds. That fits. With a pause of four
seconds it would not: events would be delivered again while their first copy was still waiting in the buffer. Slow work
in a handler needs a longer `messageTimeout` or a smaller buffer. [More load](/beyond/scaling) comes back to this.
:::

## What happens at the edges

**KurrentDB is down when the program starts.** Creating the group fails. The worker logs the error, waits two seconds and
tries again, until KurrentDB answers. The AppHost starts the worker only when KurrentDB is ready, so under Aspire you
rarely see this.

**The connection breaks later.** Everything above runs inside a loop, and this is the end of it:

```csharp
catch (Exception exception)
{
    logger.LogError(exception,
        "Subscription to '{StreamName}' in group '{GroupName}' dropped; resubscribing.",
        streamName, groupName);
}

await Task.Delay(RetryDelay, stoppingToken);
```

`RetryDelay` is two seconds. Then the loop starts over: create the group if it is missing, subscribe, read. The events
that waited in the meantime are handed over, and nobody has to restart the program. An event whose ack got lost comes
again and ends as "already handled". [What happens when a part fails](/operations/failures) follows this from start to
finish.

**The program is stopped.** Events that were delivered and not acknowledged go back to the group and are delivered to
the next subscriber. The stop also ends the two-second pause, and the loop returns without an error in the log.

<div class="deeper">

**Go deeper:** [Decision Engine](/services/decision-engine) reacts to the score.
[Calling a real credit bureau](/beyond/real-credit-checks) replaces the random number with an outside service, and shows
why that is harder than it looks.

</div>
