# Look inside

::: tip In short
Two tools show what the web app hides. KurrentDB's own web pages let you read the stored events and see where each worker
is in its work. The Aspire dashboard shows every program's state, log lines and traces. This page follows one application
through both.
:::

## Why look inside

The Applications page is a board on the wall: one tidy row per application. The folders themselves are in the archive
room, and the staff keep their own notes about what they did. When something looks odd on the board, those are the two
places to go.

| Tool | What you see | Where |
|---|---|---|
| [KurrentDB's web pages](#kurrentdb-the-stored-events) | Every stream and event, and each worker's to-do list | `http://localhost:32113/web` |
| [Aspire dashboard](#the-aspire-dashboard) | Every program's state, logs, traces and metrics | The link that `aspire start` prints |

Submit an application first, as [Try it out](/run/try-it) shows, and open it in the web app. You need the name of its
stream, which is next to **Event stream** in the panel. It is `loanRequest-` followed by the application's id without
dashes.

## KurrentDB: the stored events

KurrentDB answers on `http://localhost:32113`. Version 26.1 has two sets of web pages. The root of that address opens the
newer one. This page uses the older one at `http://localhost:32113/web`, because it has the two tabs that matter here:
**Stream Browser** and **Persistent Subscriptions**.

The stream browser reads events over HTTP, a way of reading that KurrentDB keeps switched off by default. The AppHost
switches it on with `EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP`.

### One application's stream

1. Open **Stream Browser**.
2. Enter the name of your application's stream and open it.
3. You see its events: `LoanRequested` as number 0, then `CreditChecked`, then what Decision Engine decided. A fourth
   one is there if you decided the application yourself.

   ![KurrentDB's stream browser shows the stream of one application. The newest event is on top: number 2, LoanApproved, then 1, CreditChecked, then 0, LoanRequested](/images/kurrentdb-stream.png)

4. Open one event to read its content. This is what a stored `CreditChecked` looks like:

```json
{
  "Id": "5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34",
  "Score": 6,
  "NationalId": "1618033988",
  "Timestamp": "2026-03-02T09:15:02.1903377+00:00"
}
```

That is all there is. No row anywhere says "Mia Tanaka, score 6, needs review". The web app works that out from these
events each time it starts.

Next to its data, an event has **metadata**, which is data about the event itself. Here it holds `EventClrTypeName`, the
.NET type the programs need to turn the JSON back into an object. It usually holds `$traceId` and `$spanId` too, which
the KurrentDB client adds so that [traces](#follow-an-application-in-the-traces) can continue in another program.
[How an event is stored](/concepts/storing-events) explains each part.

### The streams KurrentDB makes by itself

Stream names that start with `$` belong to KurrentDB. Open these two in the stream browser:

| Stream | What is in it |
|---|---|
| `$et-LoanRequested` | A link to every `LoanRequested` event, from all applications |
| `$et-CreditChecked` | A link to every `CreditChecked` event, from all applications |

The letters `et` stand for "event type". A built-in feature of KurrentDB, the
[projection](https://docs.kurrent.io/server/v26.1/features/projections/system.html) `$by_event_type`, watches every new
event and puts a link to it in the stream for its type. The event itself stays where it is, in the application's own
stream.

Think of an index card at the credit desk that says "new request in folder 5f1c". The card is not the request. It tells
the clerk which folder to open. Credit Check reads the first of these streams, and Decision Engine reads the second.

### The workers' to-do lists

Open **Persistent Subscriptions** and click **+** next to each stream to see its groups. There is one per worker:

| Stream | Group | Worker |
|---|---|---|
| `$et-LoanRequested` | `credit-check` | Credit Check |
| `$et-CreditChecked` | `decision-engine` | Decision Engine |

A [persistent subscription](/concepts/persistent-subscriptions) is a list of work that KurrentDB keeps for a worker. For
each group you can see how far it has read and how many workers are connected. Click **Simulate application** several
times in the web app and look again: the groups are behind for a few seconds and then catch up.

A group can also have **parked** events, the ones its worker could not handle. Normally there are none.
[Parked events](/operations/parked-events) shows what to do when there are.

The web app is not in this list. It uses a [catch-up subscription](/concepts/catch-up-subscriptions), and KurrentDB
keeps no notes about those.

## The Aspire dashboard

Open the dashboard with the link that `aspire start` printed. [Run with Aspire](/run/aspire#the-dashboard) has the
address. The first page lists KurrentDB and the four programs, with the addresses of each. The colored dot in a row is
its state, and you can read the name of the state by holding the mouse over the dot. The house icon at the top brings you
back to this list. Next to it are the other pages:

- **Overview** shows the details of the resource you click in the list, such as the environment variables Aspire gave
  it. `ConnectionStrings__eventstore` is how a program learns where KurrentDB is.
- **Console logs** shows what each program prints, as a terminal would.
- **Structured logs** shows the same log lines as records with fields, from all programs or from one.
- **Traces** follows one piece of work from step to step.
- **Metrics** shows numbers over time, such as how many requests the web app answered and how much memory it uses.

In logs and traces, a program's name can end in a few extra letters, as in `credit-check-kpddymsk`. It is the same
program.

### Log lines worth finding

| Program | Log line | What it means |
|---|---|---|
| `automated-applicants` | `All loan requests have been appended to the stream.` | The four applications are stored, and the program stops |
| `credit-check` | `Credit checked for '...' with score '6'.` | A score was picked and stored |
| `underwriting-webapp` | `Read model caught up with 4 applications.` | The web app has read every stored event |
| `credit-check`, `decision-engine` | `Created group '...' on '...'.` | The worker's first start on a new database |
| `credit-check`, `decision-engine` | `Event 0 in '...' was already handled.` | An event came a second time. Nothing to do |
| `credit-check`, `decision-engine` | `Subscription to '...' in group '...' dropped; resubscribing.` | The worker lost KurrentDB, and tries again every two seconds |
| `credit-check`, `decision-engine` | `Failed to handle event 0 in '...'; parking it.` | The event was set aside, and its application stands still |

The line about the dropped subscription is an error and looks alarming, but it heals by itself as soon as KurrentDB is
back. You can cause it in [Break it yourself](/run/break-it#_5-stop-kurrentdb).

The last one is the one to look for. The application stays where it is until somebody sends the event again.
[Parked events](/operations/parked-events) shows how.

### Follow an application in the traces

A [trace](https://opentelemetry.io/docs/concepts/signals/traces/) is the record of one piece of work. Each step in it is
a **span**, with a name, a start time and a duration.

1. Click **Simulate application** in the web app.
2. Open **Traces** in the dashboard and find the newest one named `POST /api/applications/simulate`.
3. Open it and read the rows. The dashboard writes `DATA kurrentdb` in front of the names that start with `streams`.

![The trace of one simulated application in the Aspire dashboard: five rows with bars. The web app receives the POST and appends the event, then the web app and Credit Check each receive it](/images/aspire-trace.png)

| Span | Program | What happened |
|---|---|---|
| `POST /api/applications/simulate` | `underwriting-webapp` | The click arrived |
| `streams.append` | `underwriting-webapp` | `LoanRequested` was stored |
| `streams.subscribe` | `credit-check` | KurrentDB handed the event to Credit Check |
| `streams.subscribe` | `underwriting-webapp` | The web app read its own event back |

A trace crossed from one program to another, although they never call each other. The KurrentDB client wrote the trace's
id into the event's metadata, and the client in the other program picked it up there. You may also see `POST` rows to
`eventstore`. Those are the HTTP calls that the KurrentDB client makes underneath.

The trace stops at that point. The score is not in it. When Credit Check stores `CreditChecked`, that starts a second
trace, which Decision Engine and the web app continue, and the decision starts a third. One application is therefore
several traces. To put them together, use the application's id, which is in the log lines and in the stream's name.

::: details Why the score starts a new trace
The client opens the `streams.subscribe` span and closes it again before it calls the worker's code. When the worker
appends its own event, no span is open, so the client has nothing to attach the new one to.
[Observability](/concepts/observability) covers this and what it would take to join them.
:::

## Health checks

Credit Check, Decision Engine and the web app answer simple health requests, which you can open in a browser:

| Path | Answers `Healthy` when |
|---|---|
| `/health` | The program runs and can reach KurrentDB |
| `/alive` | The program runs. Only in the `Development` environment, which the launch profiles set. |

For example, `http://localhost:5286/health` asks Credit Check. A healthy answer says less than you may hope. It tells you
that KurrentDB can be reached, and not whether events are being handled. A worker that parks every event gives the same
answer.

<div class="deeper">

**Go deeper:** [Events and streams](/reference/events) lists every field of every event.
[What to watch in production](/beyond/monitoring) says which of these signals deserve an alert.

</div>

## Learn more

- KurrentDB, [Streams](https://docs.kurrent.io/server/v26.1/features/streams.html)
- Aspire, [Dashboard overview](https://aspire.dev/dashboard/overview/)
- OpenTelemetry, [Traces](https://opentelemetry.io/docs/concepts/signals/traces/)
