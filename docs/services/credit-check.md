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

The work itself is in [`CreditCheckService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs), a background service.

## Making sure the group exists

A persistent subscription belongs to a named **group**, and somebody has to create the group once. Credit Check does it
when it starts:

```csharp
try
{
    subscriptions = await _subscriptionsClient.ListToStreamAsync(
        StreamName, TimeSpan.FromSeconds(30), cancellationToken: stoppingToken);
}
catch (Exception exception)
{
    _logger.LogWarning(exception,
        "Failed to list subscriptions for '{StreamName}' in group '{GroupName}'.",
        StreamName, GroupName);
}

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
```

It asks which groups the stream `$et-LoanRequested` has. If there are none, it creates `credit-check`. Then it
subscribes, and KurrentDB starts handing over events.

On a new database the first call fails. KurrentDB answers "not found" when a stream has no groups at all, and the client
turns that into an exception. So the first run logs a **warning** with a stack trace,
`Failed to list subscriptions for '$et-LoanRequested' in group 'credit-check'.`, and then creates the group as it
should. That warning is normal once. On later runs the log says that the subscription already exists.

`resolveLinkTos: true` is the only setting the code chooses. The entries in `$et-LoanRequested` are links, and this
setting tells KurrentDB to deliver the event behind each link. Everything else keeps the client's defaults, which are
listed in [Events and streams](/reference/events#persistent-subscription-groups).

::: details Two small gaps in this check
**It asks whether the stream has any group, not whether it has this one.** If you created another group on
`$et-LoanRequested`, Credit Check would skip the creation and then fail to subscribe, because `credit-check` does not
exist. The sample has one group per stream, so this does not come up.

**A new group starts at the end of the stream.** The code does not set `StartFrom`, and the client then asks for the end.
Applications that were already in `$et-LoanRequested` when the group was created are never delivered.
[Persistent subscriptions](/concepts/persistent-subscriptions) explains the setting.
:::

## Reading one event

KurrentDB calls the method `EventAppeared` for each event, one after the other:

```csharp
var @event = resolvedEvent.Deserialize<LoanRequested>();
if (@event is null)
{
    _logger.LogError(
        "Failed to deserialize event from '{StreamName}' in group '{GroupName}'.",
        StreamName, GroupName);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, "Failed to deserialize.", resolvedEvent);
    return;
}
```

`Deserialize` turns the stored JSON back into a `LoanRequested`. It returns `null` when that fails, for example because
the metadata names a class that no longer exists. Credit Check cannot do anything with such an event, and trying again
would fail in the same way. So it **parks** it: `Nack` means "not acknowledged", and `Park` asks KurrentDB to put the
event aside in a separate stream and go on with the next one.

## Drawing the score

```csharp
var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(
    @event!.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);
// ...

await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);

await subscription.Ack(resolvedEvent);
```

1. **Draw.** The upper bound of `Next(1, 10)` is not included, so the score is 1 to 9, each equally likely. The amount
   and the applicant play no part.
2. **Build the event.** `CreditChecked` carries the application's id, the score, the national ID and the time.
3. **Append it to the application's own stream**, under one condition. The stream's last event must still be the
   `LoanRequested` that was just read. `EventNumber` is that event's position, 0 for the first event in a stream.
4. **Acknowledge.** `Ack` tells KurrentDB that this event is done. Only now does the group's position move past it.

The order of the last two steps matters. If Credit Check acknowledged first and then crashed, the application would have
no score and nobody would try again. The other way round, a crash can only cause a second delivery, and the condition in
step 3 deals with that. [Duplicates, retries and parking](/concepts/delivery) goes through the cases.

::: details Why the condition matters more here than usual
Suppose Credit Check appends the score 6 and crashes before the ack. KurrentDB delivers the same `LoanRequested` again,
and the program draws a new number, say 2. Without the condition, the stream would hold two different scores for one
application.

With it, KurrentDB refuses the second append, because the stream has moved past revision 0. The 6 stays. The refused
append is an exception, so the event goes to the parked stream even though the application is fine.
:::

## When something fails

Everything in the previous section runs inside a `try`. Any exception ends up here:

```csharp
catch (Exception exception)
{
    _logger.LogError(exception, "Failed to check credit for '{EventId}'.", @event?.Id);
    await subscription.Nack(
        PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

There is one attempt per delivery. A short network problem and a hopeless event are treated alike: both are parked, with
the exception's message as the reason. The application then stays at **Submitted** until somebody
[replays the parked event](/operations/parked-events).

| What happens | Where the event goes | What the application looks like |
|---|---|---|
| Score appended, ack sent | Done | Credit checked |
| The event cannot be read | Parked | Submitted, for ever |
| KurrentDB refuses the append because the stream moved on | Parked | Fine, it already has a score |
| The append fails for another reason | Parked | Submitted, until a replay |
| The program stops before the ack | Delivered again | Depends on whether the append got through |

## The two-second pause

The method ends with `await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken)`. It has no technical purpose. It
slows the sample down, so that you can follow the events on the screen.

The pause comes **after** the ack. A single application is scored as soon as it arrives. When several arrive together,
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

**KurrentDB is down when the program starts.** Listing the groups fails with a warning, and creating the group fails
with an exception that nothing catches. The host stops and the process ends with a failure. The program does not wait for
KurrentDB. It relies on the AppHost to start it at the right moment.

**The connection breaks later.** The client drops the subscription and calls `SubscriptionDropped`, which writes an
error to the log and does nothing else. The process keeps running, but it receives no more events. When KurrentDB is back,
`/health` says **Healthy** again, because it only checks that the database answers. Only a restart brings Credit Check
back to work. This is the weakest spot of both workers. [What happens when a part fails](/operations/failures) shows how to
recognize it, and [What to watch in production](/beyond/monitoring) how to catch it.

**The program is stopped.** Events that were delivered and not acknowledged go back to the group and are delivered to
the next subscriber. If the program is in its two-second pause, the cancelled pause also ends the subscription, so the log
may show `Subscription Dropped` with the reason `Disposed` as an error. During a normal stop that line is harmless.

<div class="deeper">

**Go deeper:** [Decision Engine](/services/decision-engine) reacts to the score.
[Calling a real credit bureau](/beyond/real-credit-checks) replaces the random number with an outside service, and shows
why that is harder than it looks.

</div>
