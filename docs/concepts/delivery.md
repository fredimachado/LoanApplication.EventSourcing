# Duplicates, retries and parking

::: tip In short
A worker can receive the same event twice. That can't be avoided, so the work must be safe to repeat. In this sample a
repeated event can't add a second score or a second decision, because KurrentDB refuses the append, and the worker takes
the refusal as "already handled". This page follows one event through a crash, and explains why everything else that
goes wrong is parked and needs a look.
:::

## The courier who wants a signature

A courier brings parcels to an office and needs a signature for each. If nobody signs, the courier comes back with the
same parcel the next day.

Now think of a bad moment. The clerk takes the parcel, unpacks it, puts everything on the shelf and then faints before
signing. The courier has no signature, so the parcel is delivered again. From outside, "nobody took it" and "somebody
took it and couldn't sign" look the same.

The courier has two choices. Deliver each parcel once and never ask, and some are lost. Or deliver until somebody signs,
and some come twice.

Software has the same two choices, and [persistent subscriptions](/concepts/persistent-subscriptions) make the second
one. This is called **at-least-once delivery**: every event arrives, and now and then one arrives again. The signature is
the **ack**.

| Order of work | If the worker crashes in between | Called |
|---|---|---|
| Ack first, then work | The event is lost | At most once |
| Work first, then ack | The event comes again | At least once |

The workers do the work first. A repeated event is a nuisance, but a lost one is an application that nobody ever
scores.

## When an event comes again

- **The worker crashed or lost its connection** before the ack. KurrentDB sees the connection close and gives the event
  to another worker of the group, or to the same one when it is back.
- **The answer took more than 30 seconds.** KurrentDB sends the event again, up to 10 times.
- **KurrentDB restarted.** It saves a group's position only now and then, so it can hand out events that were already
  acknowledged.
- **Someone replayed the parked events.** Then the repeat is on purpose.

## One crash, step by step

The interesting moment lies between these two lines, which both workers share:

```csharp
await handle(resolvedEvent, stoppingToken);
await subscription.Ack(resolvedEvent);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

In Credit Check, `handle` is the method `CheckCreditScore`, and storing the score is nearly the last thing it does:

```csharp
await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

If the program stops after this append and before the ack, the score is stored but KurrentDB doesn't know that the event
is done.

```mermaid
sequenceDiagram
  participant G as Group credit-check
  participant C as Credit Check
  participant S as loanRequest stream
  G->>C: LoanRequested, number 0
  C->>S: Append CreditChecked, score 6, expect 0
  S-->>C: Stored as number 1
  Note over C: Crash before the ack
  Note over C: Starts again
  G->>C: LoanRequested, number 0, again
  C->>S: Append CreditChecked, score 2, expect 0
  S-->>C: Refused, the stream is at 1 or later
  C->>G: Ack, already handled
```

1. Credit Check gets `LoanRequested`, which is number 0 in its stream. It draws a score, 6, and appends `CreditChecked`
   with "expect 0". It is stored as number 1.
2. The program stops before the ack. KurrentDB keeps the event as not done.
3. Meanwhile Decision Engine has seen the score. The application goes on as if nothing was wrong.
4. Credit Check starts again, and the event is delivered again. The code doesn't look whether it is a repeat. It draws a
   new score, perhaps 2.
5. It appends with "expect 0" again. The stream is at 1, or already further. KurrentDB
   [refuses](/concepts/concurrency), and the client throws a `WrongExpectedVersionException`.
6. The worker catches this exception, logs that the event was already handled, and acknowledges it. The group goes on to
   the next one.

The history of the application is untouched. It has one request, one score and one answer from the rules, as if the
crash had never happened. The score of 2 was never stored, so nobody can act on it.

An operation that you can repeat without changing the result again is called **idempotent**. The append with an expected
revision isn't quite that, because the second try ends in an exception, but the stream ends up the same. The worker as a
whole is idempotent, because it knows what that exception means.

## What the crash leaves behind

One line in the log, and nothing that needs a person:

```text
Event 0 in 'loanRequest-0f9c…' was already handled.
```

It is an information line, not an error. This is the code behind it:

```csharp
catch (WrongExpectedVersionException)
{
    // The answer to this event is already in the stream, so this is a second delivery.
    logger.LogInformation("Event {EventNumber} in '{StreamId}' was already handled.",
        source.EventNumber, source.EventStreamId);
    await subscription.Ack(resolvedEvent);
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

The score of 2 doesn't show up anywhere. Credit Check writes "Credit checked for ... with score" only after the append,
so every score in its log is also in the stream.

::: details When is a conflict really a repeat?
The worker doesn't look into the stream. It concludes: "the stream has moved past this event, so somebody has answered
it already". That is right only while each step can be followed by nothing but the next step, and in this process it is
so. Only Credit Check appends after `LoanRequested`, and only Decision Engine appends after `CreditChecked`.

In a process where another event could slip in between, the conclusion would be wrong: the event would be acknowledged,
and the work would never be done. There, read the stream first and check that the answer is really in it.
[Optimistic concurrency](/concepts/concurrency) comes back to this.
:::

## Why the parked events deserve a look

A second `catch` takes every other exception and always does the same:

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

That is simple, and it never blocks the queue: one bad event can't stop the ones behind it. But it puts two very
different things into the same box:

| Why it was parked | The application | What it needs |
|---|---|---|
| The event couldn't be read | Stuck | A fix in the code, then a replay |
| The append failed, for example with a timeout | Usually stuck | A replay |

The second row is worth knowing. There is no second try. If KurrentDB is too busy for one append, the event is parked at
once, and the application stays at Submitted or Credit checked until a person replays it. Nothing on the web page says
that it is stuck.

If KurrentDB is gone altogether, nothing gets parked. The nack can't get through either, so the worker connects again as
soon as it can, and the event comes again.

So a parked event is a question, "was this work done?", and the application's own stream has the answer. If the stream
ends with `LoanRequested`, it wasn't. If `CreditChecked` is there, it was, and a replay does no harm.
[Parked events](/operations/parked-events) shows where to look and how to replay.

::: details If the append timed out, was it stored or not?
A timeout doesn't say. The event may be in the stream, and only the answer got lost. That is the parcel story once more,
this time between the worker and the database.

The expected revision makes it safe to find out by trying again. If the first append was stored, the second is refused.
If it wasn't, the second goes in.
:::

## How to make it tidier

Two changes would leave less for a person to do. Neither is in the repository, which keeps its workers as short as
possible.

**Retry before you park.** For any other error, `PersistentSubscriptionNakEventAction.Retry` asks KurrentDB to send the
event again. After 10 retries KurrentDB parks it by itself. Then a short problem heals without a person, and what is
parked really needs one. KurrentDB adds no waiting time between the tries, so all ten can be used up before a longer
problem is over.

**Give the answer a fixed id.** KurrentDB can recognize a repeated append by its event id. The sample makes a new random
id each time, so a repeat looks like a new event. If the id were worked out from the event being answered, the second
append would be taken for the first one, with no error at all.

::: details How KurrentDB recognizes a repeated append
When an append comes with an expected revision that is no longer the last one, KurrentDB looks at the event that
already sits where the new one should go. If it has the same id, KurrentDB takes the append for a repeat and answers as
it did the first time, without storing anything. If the id differs, it reports a conflict.

KurrentDB compares ids, not contents. With a random score this matters: the repeat would carry the same id and another
score, KurrentDB would keep the first one, and the worker would log the second. A real credit check has the same
problem, and there it also costs money. [Calling a real credit bureau](/beyond/real-credit-checks) works it out.
:::

::: details What about "exactly once"?
You will see products promise exactly-once delivery. Between two machines, the last message can always get lost, so the
sender can't know. What systems can do is make the effect happen once: deliver at least once and ignore repeats. That
is what the expected revision does here.

It covers only what is stored in KurrentDB. If Credit Check also sent an e-mail before the append, a repeat would send
it twice. Side effects outside the stream need their own protection.
:::

<div class="deeper">

**Go deeper:** [Parked events](/operations/parked-events) is the practical guide, and
[What happens when a part fails](/operations/failures) covers each service in turn.

</div>

## Learn more

- KurrentDB, [Persistent subscriptions: acknowledgments and parked messages](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- KurrentDB, [Appending events and idempotence](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html)
- Enterprise Integration Patterns, [Idempotent Receiver](https://www.enterpriseintegrationpatterns.com/patterns/messaging/IdempotentReceiver.html)
