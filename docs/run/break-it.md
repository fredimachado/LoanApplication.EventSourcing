# Break it yourself

::: tip In short
You learn most about a system by breaking it. This page has five exercises: stop Credit Check, start it again, restart
the web app, let two underwriters decide at the same moment, and stop KurrentDB. Each one says what to do, what to
expect and why it happens. Whatever you stop, the applications go on where they stood as soon as it is back.
:::

## Before you start

Imagine sending the credit clerk home in the middle of the day. Folders pile up on the desk, but nobody tears them up,
and the rest of the bank stays open. The first exercises are that day. The last one is the day the archive room is
locked.

Start the sample as [Run with Aspire](/run/aspire) shows, and put two windows side by side: the web app's
**Applications** page and the Aspire dashboard. Nothing you do here can cause lasting damage. In the worst case you lose
some fictional applications.

You stop and start a program from its row on the dashboard, or from the root of the repository with the Aspire CLI:

```sh
aspire resource credit-check stop
aspire resource credit-check start
```

The names to use are `credit-check`, `decision-engine`, `underwriting-webapp` and `automated-applicants`.

## 1. Stop Credit Check

**Do.** Stop `credit-check`. In the web app, click **Simulate application** three times.

**Expect.** Three new rows appear at once and say **Submitted**. The credit score says "Pending". Nothing more happens to
them, however long you wait. Everything else works: you can open the applications, and you can decide an older one that
needs review.

**Why.** The web app stores a `LoanRequested` event in [KurrentDB](https://www.kurrent.io/) and is done. It does not call
Credit Check, so it does not notice that Credit Check is gone. The three events wait on Credit Check's list, which
KurrentDB keeps in the [persistent subscription](/concepts/persistent-subscriptions) group `credit-check`.

If you watch the How it works page during this exercise, the dots still travel to the Credit Check box and stop there.
The page draws where an event goes next. It does not know whether the worker is running.

## 2. Start it again

**Do.** Start `credit-check` and keep looking at the three rows.

**Expect.** One after another, about two seconds apart, they turn to **Credit checked** and then to **Approved**,
**Denied** or **Needs review**. In the dashboard's **Structured logs**, `credit-check` writes "Subscribed to" with the
name of its stream and its group, and then one "Credit checked for" line per application.

**Why.** The group remembers which events are done, even with no worker connected. A worker that comes back simply gets
the next one. The two seconds are the pause that the worker takes after each event.

This is the reward for programs that do not call each other. Nobody had to send anything again. Try the same with
`decision-engine`: the applications then stop one step later, at **Credit checked**.

## 3. Restart the web app

**Do.**

1. Note the number in the **Total** tile.
2. Stop `underwriting-webapp`. Leave the page open.
3. Start `automated-applicants`, which submits four applications, and wait about 15 seconds.
4. Start `underwriting-webapp`.

**Expect.** While the web app is stopped, the label in the corner says **Reconnecting…**, and the page keeps the list it
had. After the start, the label goes back to **Live** and **Total** is four higher. The four applications already have
their score and their result, although the web app was away the whole time.

In **Structured logs**, `underwriting-webapp` says "Read model caught up with" and the number of applications.

**Why.** The web app keeps its list in memory and nowhere else, so stopping it threw the list away. At the start it read
the events of every application again, from the first one, and built the list anew. That is the
[catch-up subscription](/concepts/catch-up-subscriptions) at work, and the list is a
[read model](/concepts/read-models). Then the open page reconnected and asked for the whole list.

Reading everything at every start is simple and fast enough for a few thousand events. [More load](/beyond/scaling) says
what to do when it no longer is.

## 4. Let two underwriters decide at once

You need an application that says **Needs review**. If there is none, simulate until there is.

Two browser windows will not do for this one. As soon as one underwriter decides, the live update removes the form from
the other window. A script can send both decisions at nearly the same moment.

**Do.** Open the application and copy the long id from the name of its stream, the part after `loanRequest-`. Put it in
the first line and run the script. The PowerShell version needs PowerShell 7.

::: code-group
```sh [Bash]
ID=put-the-id-here
for WHO in Ana Ben; do
  curl -ks -w " <- $WHO got %{http_code}\n" -X POST \
    -H "Content-Type: application/json" \
    -d "{\"decision\":\"Approve\",\"underwriter\":\"$WHO\",\"reason\":\"Stable income\"}" \
    "https://localhost:7061/api/applications/$ID/decision" &
done
wait
```
```powershell [PowerShell]
$id = 'put-the-id-here'
'Ana', 'Ben' | ForEach-Object -Parallel {
  $body = @{ decision = 'Approve'; underwriter = $_; reason = 'Stable income' } |
    ConvertTo-Json
  $answer = Invoke-WebRequest `
    "https://localhost:7061/api/applications/$using:id/decision" `
    -Method Post -ContentType 'application/json' -Body $body `
    -SkipCertificateCheck -SkipHttpErrorCheck
  "$_ got $($answer.StatusCode) $($answer.Content)"
}
```
:::

**Expect.** One of them gets `202`, which means accepted. The other gets `409`, which means conflict, with one of two
messages:

- "This application changed while you were deciding. Refresh and try again."
- "This application is no longer waiting for manual review."

Which one wins is a matter of luck. In the web app, the stream has one decision, `#3`, with the winner's name.

**Why.** There are two checks, one behind the other.

The web app first looks at its own list. If the winner's event has already come back from KurrentDB, the application is
no longer waiting, and the loser gets the second message. But the list is always a little behind. When both requests
arrive at nearly the same moment, both see an application that is waiting, and both pass.

So the web app adds the decision on a condition:

```csharp
await client.AppendToStreamAsync(
    $"loanRequest-{id:N}",
    StreamState.StreamRevision(accepted.ExpectedRevision),
    [accepted.Event.Serialize()],
    cancellationToken: ct);
```

`ExpectedRevision` is the number of the last event the web app has seen, here 2. KurrentDB adds the event only if 2 is
still the last one. The first decision becomes number 3. For the second, the condition no longer holds, KurrentDB
refuses it, and the loser gets the first message. [Versions and conflicts](/concepts/concurrency) explains the idea in
full.

## 5. Stop KurrentDB

This time you take away the one part that all the others need.

::: warning Stop it with Docker, not with the dashboard
When Aspire starts a KurrentDB container that was stopped, it replaces it with a new, empty one, as
[Run with Aspire](/run/aspire#what-stays-when-you-stop) explains. That includes stop and start on the dashboard. Docker
starts the same container again, with its data.
:::

**Do.** Find the container's name:

```sh
docker ps --filter publish=32113 --format "{{.Names}}"
```

Click **Simulate application** four times. Stop the container right away, while some rows still say **Submitted**:

```sh
docker stop <name>
```

Then click **Simulate application** once more.

**Expect.**

- The Applications page still shows every application, and the label still says **Live**. The list is in the web app's
  memory, and the label is only about the connection between your browser and the web app.
- The rows that were not finished stay where they are.
- **Simulate application** fails after a moment with "The server answered 500."
- In **Structured logs**, both workers and the web app write an error that ends with "dropped; resubscribing.", again and
  again.

**Do.** Start the container again, and touch nothing else:

```sh
docker start <name>
```

**Expect.** After a few seconds the errors stop, and each worker writes "Subscribed to". The open applications go on: they
get their score and their result, one after another. Click **Simulate application** again, and the new one goes through
as well. You didn't restart a single program.

**Why.** The workers and the web app read their subscriptions in a loop. When the connection breaks, they log the error,
wait two seconds and subscribe again, as often as it takes. The events that were waiting are safe in KurrentDB, and so
is the position of each group. An event that a worker had started and not finished is delivered again.

[What happens when a part fails](/operations/failures) shows the code of this loop.

::: details Lines you may see after the restart
You may find some "was already handled" lines in the workers' logs. They are normal.

KurrentDB does not write down a group's position after every event. With the settings the sample uses, it does so after
at least ten. After a restart it goes back to the last position it wrote down and hands out the events after that again.
If it has not written down any position yet, it starts again at the first event.

The work for these events is already done, so the condition on the append no longer holds. KurrentDB refuses the second
score, and the worker takes that as "already handled", acknowledges the event and goes on.
[Duplicates, retries and parking](/concepts/delivery) tells the whole story.

Should one application stay behind, its event was probably parked just before KurrentDB went down. The logs then have a
"Failed to handle event" line, and [Parked events](/operations/parked-events) shows how to send it again.
:::

::: details Deeper: stop a worker between storing and saying "done"
A worker stores its event and then tells KurrentDB that it is done, the **ack**. What if it stops between the two? The
gap is far too short to hit by hand, but a debugger can hold it open.

1. Start the AppHost with the debugger of your IDE instead of `aspire start`.
2. Put a breakpoint on the first `await subscription.Ack(resolvedEvent);` in
   [`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs),
   the one right after `await handle(...)`.
3. Simulate an application. When the breakpoint is hit in Credit Check, the score is stored but not acknowledged. End the
   Credit Check process from your operating system, for example in Task Manager or with `kill`. The Decision Engine runs
   the same code, so it can stop at the breakpoint too. Let that one continue.
4. Let the debugger continue, remove the breakpoint, and start `credit-check` again on the dashboard.

KurrentDB never heard "done", so it hands out the same request again. Credit Check picks a second score and tries to
store it after event 0. Event 1 exists already, so KurrentDB refuses. The application keeps its first score, and Credit
Check writes "Event 0 in 'loanRequest-…' was already handled." to its log.
:::

<div class="deeper">

**Go deeper:** [What happens when a part fails](/operations/failures) goes through every program and what recovers by
itself. [Troubleshooting](/operations/troubleshooting) starts from what you see on the screen.

</div>
