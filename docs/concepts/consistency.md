# Eventual consistency

::: tip In short
When an underwriter approves an application, the decision is stored at once, but the list on the screen learns about it
a moment later. The two agree in the end, only not at the same instant. This is eventual consistency. This page shows
where the delay comes from, how the API and the page are honest about it, and how the web app makes sure that nobody
ever sees half a list.
:::

## The board is a step behind the folder

At the bank, an underwriter puts the sheet "Approved" into the [paper folder](/concepts/event-sourcing) and walks away.
Someone at the whiteboard hears about it and changes the line. For a few seconds the folder says "approved" and the board
says "needs review".

Neither is broken. The folder is the truth and the board is following. If you look at the board in that moment, you see
the past. Wait a little and look again, and you see the present.

There are two ways to deal with this. You can make everybody wait until the board is updated before the underwriter may
leave. Or you accept the short delay and make sure that it does no harm. This sample accepts it.

## Where the delay comes from

Follow one approval:

```mermaid
sequenceDiagram
  participant B as Browser
  participant U as Underwriting API
  participant K as KurrentDB
  participant L as List in memory
  B->>U: POST decision
  U->>K: Append LoanApproved
  K-->>U: Stored
  U-->>B: 202 Accepted
  Note over B,L: From here until the last step, the list is behind
  K->>L: LoanApproved, through the subscription
  L->>B: ApplicationChanged, through the live connection
```

The API that stores the event doesn't touch the [list in memory](/concepts/read-models). It leaves that to the
subscription, which would receive the event anyway. So there is one way into the list, and it is the same for a decision
made here, a score from Credit Check and an event from last year.

The workers add their own delays. Each one learns about an event only after KurrentDB has put it in the
[list by event type](/concepts/streams), and then it does its work and stores an event of its own. A new application
therefore moves through the list in steps: Submitted, then Credit checked, then a result. Each worker also pauses two
seconds after every event, so an application waits longer when others are ahead of it.

## Say so: 202 instead of 200

The decision endpoint answers `202 Accepted`:

```csharp
return Results.Accepted(value: new { id });
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

[202](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/202) means "I have taken this, but the result isn't
visible yet". The decision itself is safe at this point, because KurrentDB has stored it. What isn't ready is the list. If
you call `GET /api/applications` right after the 202, the application may still say `PendingManualReview`.

The page takes the 202 at its word. It doesn't change the status by itself. It shows "Decision sent…" on the row, and when
the live update with the new event arrives, the row changes. If someone else was faster, the page never shows a decision
that didn't happen.

::: details Three ways a page can handle the delay
| The page | Good | Bad |
|---|---|---|
| Pretends that it worked at once | Feels instant | Must take it back if it failed |
| Waits and says so, as here | Always true | A short moment of "Decision sent…" |
| Reads again until it changes | Needs no live connection | Many useless requests |

The first is often called an optimistic update. It is a good choice for a "like" button. For a decision about money,
showing something that isn't true yet is a poor trade for a fraction of a second.
:::

## Never show half a list

There is one moment when the list isn't a little behind but completely wrong. When the web app starts, the list is empty
and all the events are read again. Someone who asks a moment later could get 40 of 300 applications, with old statuses,
and nothing would tell them.

So every endpoint that reads the list first waits until it is complete:

```csharp
private static async Task<IResult?> WaitForCatchUp(LoanApplicationStore store, CancellationToken ct)
{
    try
    {
        await store.CaughtUp.WaitAsync(CatchUpTimeout, ct);
        return null;
    }
    catch (TimeoutException)
    {
        return Results.Json(new { error = "Read model is still loading" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

`store.CaughtUp` is a task that completes when KurrentDB says that the past has been
[read to the end](/concepts/catch-up-subscriptions). After that, waiting for it costs nothing. During the first seconds,
requests wait for up to 10 seconds. If the list still isn't ready, the answer is
[503](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/503), "come back later", and the page tries again
after 3 seconds.

A late answer and no answer are both better than a wrong one that looks right.

::: details Why a task and not a flag
The code could have used a `bool` and a loop that looks every 100 milliseconds. A
[`TaskCompletionSource`](https://learn.microsoft.com/dotnet/api/system.threading.tasks.taskcompletionsource) does it
without a loop. It is a task that some other code completes by hand. A hundred requests can wait for the same one, and
all of them go on as soon as `MarkCaughtUp` is called.

`TrySetResult` instead of `SetResult` makes a second call harmless. `RunContinuationsAsynchronously` keeps the waiting
requests from running inside the subscription loop, which would hold up the next event.
:::

::: details The list can be old without saying so
`CaughtUp` completes once and stays completed. If KurrentDB goes away an hour later, the web app keeps answering 200 with
the last list it knew. Reading still works, which is useful, but nothing in the answer or on the page says that the data
stopped moving.

The health check at `/health` does fail in that time, because it asks KurrentDB. A list with real money behind it should
also show the time of the last update, or how far it is behind. [What to watch in production](/beyond/monitoring) comes
back to this.
:::

## What is not eventual

The delay is only in the copies. Some things are exact at every moment:

- **One stream.** When KurrentDB has confirmed an append, everyone who then reads that stream sees the event. (That is so
  for a single server, as here. In a cluster, a follower can be a little behind.)
- **The rule "one decision".** It is checked by KurrentDB at the moment of the append, against the stream itself. An
  old list can't get around it. See [Versions and conflicts](/concepts/concurrency).

This gives a useful rule: a delayed copy is fine for showing and for a first check, but the last word belongs to the
stream. The web app does it that way. It uses the list to say no quickly, and the expected revision to say yes safely.

## Is it worth it?

One database with one table would have no such delay: write the row, read the row. The sample gives that up and gets
services that don't wait for each other, a list that comes from memory, and a list that can be built again at any time.

People are used to such a delay. A bank transfer that is "being processed" is one. A screen that says "done" and then
changes its mind is worse than one that says "wait a moment", so the program has to say which of the two it is.

<div class="deeper">

**Go deeper:** [Live updates](/concepts/real-time) shows how the news reaches the browser, and
[Break it yourself](/run/break-it) lets you watch a restart and its replay.

</div>

## Learn more

- Wikipedia, [Eventual consistency](https://en.wikipedia.org/wiki/Eventual_consistency)
- MDN, [202 Accepted](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/202)
