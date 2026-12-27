# Calling a real credit bureau

::: tip In short
Today a credit score is a random number, so the check is instant, free and never fails. A real one is a call to another
company over the internet. It can be slow, it can fail halfway, and each call may cost money. This page shows what would
have to change so that a failed or repeated call does not lose an application or pay twice.
:::

## The clerk picks up the phone

In the paper bank, the credit clerk now has to phone a **credit bureau**, a company that keeps records of who pays their
debts. The bureau charges for every question. Sometimes the line is busy. Sometimes the clerk asks, the bureau starts to
answer, and the line drops. Did the bureau hear the question? Will it be on the bill? Should the clerk call again?

A careful clerk writes a note in the folder before dialing: "asked the bureau at 10:14, reference 4711". If the line
drops, they call back and say "this is about reference 4711". The bureau looks it up and repeats the answer without
charging again.

## What the code does today

```csharp
var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(@event.Id, randomCreditScore,
    @event.Customer.NationalId, DateTimeOffset.UtcNow);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

After that, the service appends the result, and the loop around it confirms the event to KurrentDB. If the scoring or the
append throws an error, the loop [parks](/operations/parked-events) the event at once, which means it sets it aside for a
person to look at. There is one exception. A version conflict counts as "already handled", and the event is confirmed.

Replace the first line with a web call and four assumptions break:

| Assumption today | With a real bureau |
|---|---|
| A score takes no time | An answer can take seconds, or never come |
| A check never fails | Networks and other companies have bad minutes |
| Checking twice costs nothing | Every call may be billed and may show up in the person's credit record |
| Only the application's id matters | The bureau needs personal data, sent to another company |

## Give the call a time limit

Without a limit, one hanging call holds up every application behind it, because Credit Check handles one at a time.
There is also a limit on the other side. KurrentDB waits 30 seconds for an answer about an event and then delivers it
again. A call that takes longer than that would be made twice.

Every `HttpClient`, the .NET class for web calls, already gets a
[standard resilience handler](https://learn.microsoft.com/dotnet/core/resilience/http-resilience) in this project, from
the shared [service defaults](/services/apphost). Nothing uses it yet, since no service makes a web call. Its default
limits are:

| Setting | Default |
|---|---|
| One attempt | 10 seconds |
| All attempts together | 30 seconds |
| Retries | 3, with growing pauses that start at 2 seconds |

The second number is as long as KurrentDB's own limit. For this worker you would lower it, or raise the message timeout
of the subscription group, so that the call always gives up first.

## Retry, but not blindly

A **retry** is another attempt after a failure. It helps when the problem is short, such as a busy server. It does not
help when the bureau says "this national ID is not valid".

There is a trap here. The standard handler retries **every** kind of request, also `POST`, the kind that asks a server
to do something. If the bureau did the check and only the answer got lost, a retry orders a second check. You can switch
that off:

```csharp
#pragma warning disable EXTEXP0001
builder.Services.AddHttpClient<CreditBureauClient>()
    .RemoveAllResilienceHandlers() // the one from the service defaults
    .AddStandardResilienceHandler(options => options.Retry.DisableForUnsafeHttpMethods());
#pragma warning restore EXTEXP0001
```

This is a sketch and not in the repository. `CreditBureauClient` would be your own class that makes the call. The two
`#pragma` lines are needed because version 11.0.1 of the package marks `RemoveAllResilienceHandlers` and
`DisableForUnsafeHttpMethods` as experimental, and the compiler reports that as an error.

The better answer is to make the repeat harmless.

## Ask once, even if you call twice

An **idempotency key** is a reference that you choose and send with the request. If the same key arrives twice, the
other side returns the first answer and does not do the work again. Payment companies offer this; see for example
[Stripe's description](https://docs.stripe.com/api/idempotent_requests).

A good key already exists here: the id of the application. It is the same on every attempt, also after a crash, and an
application needs one check. Do not create a new random key in the handler. A new key on every attempt protects nothing.

If the bureau has no such feature, ask whether you can look up a check by your own reference. If that is not possible
either, a person has to sort out the unclear cases.

::: details Deeper: why the version check does not help here
When KurrentDB delivers the same event twice, the second `CreditChecked` is refused, because the application already has
a newer event. That protects the application's history. It does not protect the money. The bureau is called **before**
the append, so the second call has already happened when KurrentDB says no.

You can narrow the gap by reading the application's stream before calling the bureau, and skipping the call if a
`CreditChecked` is there. The gap does not close completely, because a crash can still fall between the call and the
append. Only the idempotency key covers that.
:::

## Write down that you asked

The clerk's note in the folder becomes an event. Before the call, append one that says a check was requested:

```mermaid
flowchart TB
  A["LoanRequested"] --> B["CreditCheckRequested<br/>reference, time"]
  B --> C{"Call the bureau"}
  C -- "answer" --> D["CreditChecked"]
  C -- "no answer<br/>after retries" --> E["CreditCheckFailed<br/>reason"]
  E -- "later,<br/>or by hand" --> C
```

With these events, the history can answer questions that it cannot answer today. When did we ask? How often? Is this
application waiting for the bureau, or did nobody look at it? The underwriter could see "The bureau did not answer"
instead of an application that stays on **Submitted**.

The next step then has to expect the version after `CreditCheckRequested`, not the one after `LoanRequested`. The code
that takes the expected version from the delivered event changes with it. And when KurrentDB delivers `LoanRequested` a
second time, the worker has to go on from its own note. Today's loop would take the version conflict for "already
handled" and confirm the event, although nobody has a score yet.

## When the bureau is down for an hour

Parking is the wrong tool for that. An hour of trouble would park an hour of applications, and someone would have to
[replay](/operations/parked-events) them. Two better choices:

- **Slow down.** After several failures in a row, stop calling for a while. This is a
  [circuit breaker](https://learn.microsoft.com/azure/architecture/patterns/circuit-breaker), and the standard handler
  includes one. The worker has to pause as well, so that the events wait in KurrentDB instead of failing one by one.
- **Decide without a score.** Send the application to an underwriter with the note that no score is available. That is a
  business decision, so ask the business.

## Personal data leaves the building

The bureau needs a name and a national ID. Send only what it requires, over an encrypted connection, and keep the
bureau's key out of the code. Think about the answer too. A full credit report is much more than a score, and
[an event is hard to erase](/beyond/personal-data). Store the score and the bureau's reference, not the report.

## What this project would add first

1. A `CreditBureauClient` behind an interface, with the random score as the version for your own machine. The rest of the
   sample would keep working without an account at a bureau.
2. A total time limit below 30 seconds.
3. The application's id as the idempotency key.
4. `CreditCheckFailed` as an event, shown on the page, instead of a parked event nobody sees.

## Learn more

- Microsoft, [Build resilient HTTP apps](https://learn.microsoft.com/dotnet/core/resilience/http-resilience)
- Microsoft, [Retry pattern](https://learn.microsoft.com/azure/architecture/patterns/retry)
- NCafe, [Calling another service directly](https://fredimachado.github.io/NCafe/beyond/calling-services)
