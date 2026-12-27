# Troubleshooting

::: tip In short
The problems people can meet when they run this sample, each with the symptom you see, the cause and the fix. Many of
them come down to one program that is stopped, or that is running but no longer listening. The longer explanations are
on other pages, and each entry links to them.
:::

## First, see what is running

In the paper bank you would walk past the desks and see which one is empty. Here the desks are programs. Open the
Aspire dashboard. Its first page lists them, and the colored dot in each row is the state. Hold the mouse over a dot to
read its name:

| Resource | Normal state |
|---|---|
| `eventstore` | Running |
| `credit-check`, `decision-engine`, `underwriting-webapp` | Running |
| `automated-applicants` | Finished, a few seconds after the start |

`automated-applicants` is meant to finish. It submits four applications and exits. For any other resource that is not
running, open its log from the dashboard and look for the last error.

## Starting the sample

### Docker is not running

- **Symptom.** `eventstore` does not start, and the four programs keep waiting.
- **Cause.** KurrentDB, the database that stores the events, runs in a [Docker](https://docs.docker.com/) container.
  The AppHost, the program that starts everything, holds the other four back until KurrentDB is healthy.
- **Fix.** Start Docker and wait until `docker info` answers without an error. Then start the sample again. If you had
  applications you want to keep, read [The applications are gone](#the-applications-are-gone) first.

### A port is already in use

- **Symptom.** `eventstore` or one of the programs does not start, with an error that an address or port is already in
  use.
- **Cause.** Only one program can listen on a port. KurrentDB uses `32113`, the web app `7061` and `5285`, Credit Check
  `5286` and the Decision Engine `5287`. Often the port is held by a second copy of this sample.
- **Fix.** Stop the other copy, for example with `aspire stop`, and start again. [Ports](/reference/ports) lists them
  all.

### The build says it cannot target .NET 11

- **Symptom.** `dotnet` stops with an error that the current SDK does not support targeting .NET 11.0.
- **Cause.** Every project in the solution targets `net11.0`, and your newest [SDK](https://dotnet.microsoft.com/download)
  is older.
- **Fix.** Install the .NET 11 SDK. `dotnet --list-sdks` shows what you have.

### The browser warns about the certificate

- **Symptom.** The browser says the connection to `https://localhost:7061` is not private.
- **Cause.** The web app uses the .NET development certificate, and your computer does not trust it yet.
- **Fix.** Run `dotnet dev-certs https --trust` once and restart the browser.

### A worker logs "Failed to list subscriptions" on the first start

- **Symptom.** Credit Check or the Decision Engine logs a warning with a long error right after the first start.
- **Cause.** The worker asks KurrentDB which subscription groups exist. On an empty database there are none, and
  KurrentDB answers with an error instead of an empty list.
- **Fix.** None needed. The next lines should say "Creating subscription for" and "Subscribed to". If they do not come,
  read the error that follows.

## On the Applications page

### Every new application stays on Submitted

- **Symptom.** New applications appear, but none gets a score.
- **Cause.** Credit Check is stopped, or it is running but its subscription has ended. The second case happens after
  KurrentDB was stopped or restarted. Its log then has a line that starts with "Subscription Dropped for", and nothing
  after it. The resource still shows Running.
- **Fix.** Restart `credit-check` from the dashboard, and `decision-engine` too, since the same thing happened to it.
  [What happens when a part fails](/operations/failures) explains why they do not reconnect.

If applications get a score but stay on **Credit checked**, the same applies to the Decision Engine alone.

### One application is stuck, others go through

- **Symptom.** One application stays on **Submitted** or **Credit checked** while newer ones get a decision.
- **Cause.** Its event was [parked](/operations/parked-events), which means set aside after an error. Or it arrived
  before the worker had created its subscription group, which can happen to the first application on an empty database.
- **Fix.** Look for a parked event and replay it. If there is none, the event was never delivered and there is nothing
  to replay. Click **Simulate application** to get a new one.

### The page says "Waiting for the read model"

- **Symptom.** Instead of the list you see "Waiting for the read model…" with "Read model is still loading" below it.
- **Cause.** The web app rebuilds its list from every event when it starts, and it has not finished. With a small
  database that takes a moment. If it does not end, the web app cannot read from KurrentDB.
- **Fix.** Check that `eventstore` is running. If its container is stopped,
  [start it with Docker](/operations/failures#kurrentdb-stops). The web app tries again every two seconds and the page
  every three, so neither needs a restart.

### "The server answered 500."

- **Symptom.** The message appears next to **Simulate application** or above the decision form.
- **Cause.** The web app could not write to KurrentDB. The list still shows, because it is in the web app's memory.
- **Fix.** Start KurrentDB's container with `docker start`, then restart both workers.
  [KurrentDB stops](/operations/failures#kurrentdb-stops) has the commands. Do not start `eventstore` from the
  dashboard, because that gives you a new, empty database.

### "Could not reach the web app."

- **Symptom.** This message, and a badge that says **Reconnecting…** or **Offline**.
- **Cause.** The web app is stopped or restarting.
- **Fix.** Start `underwriting-webapp`. The page reconnects by itself and loads the current list.

### A decision is refused

- **Symptom.** "This application is no longer waiting for manual review." or "This application changed while you were
  deciding. Refresh and try again."
- **Cause.** Someone else decided first, perhaps you in another tab. The web app writes a decision only if the
  application is still at the version it last saw.
- **Fix.** Look at the application again. The page has already loaded its new state.

::: details Deeper: the second message comes back every time
If it returns on every try and the application's timeline does not change, the web app is behind the database for good.
That happens when the stream holds an event the web app could not read or does not know. It skipped the event, so it
keeps expecting an older version. Its log has a warning that starts with "Skipping event", or nothing if the event was
read but has no rule in the code. [Changing events](/beyond/changing-events) explains how you get there and how to
avoid it.
:::

### Nothing ever needs a review

- **Symptom.** Applications are approved or denied, and the **Needs review** filter stays empty.
- **Cause.** Chance. The score is a random number from 1 to 9, and only 5 and 6 go to a person. That is two out of
  nine.
- **Fix.** Click **Simulate application** a few more times.

### The applications are gone

- **Symptom.** The list is empty or holds only the four newest applications.
- **Cause.** The KurrentDB container was removed or replaced, and the events were inside it. Aspire replaces a container
  that it finds stopped, for example after you restarted the computer or Docker, or after you stopped and started
  `eventstore` in the dashboard. It also replaces it when its settings change, for example after an update of the Aspire
  packages.
- **Fix.** They cannot be brought back. Next time, run `docker start` on the old container before you start the sample.
  [Reset the data](/operations/reset#you-may-lose-the-data-without-asking) shows that and how to keep the data for
  longer.

### Old applications are still listed after a reset

- **Symptom.** You removed the KurrentDB container, but the page shows applications from before.
- **Cause.** An open page only adds and updates rows. If they are still there after a reload, the web app was never
  restarted and holds them in memory.
- **Fix.** Reload the page. If that is not enough, restart `underwriting-webapp`. Restart both workers too, because their
  subscriptions ended with the old container.

## On the How it works page

### The dots do not move

- **Symptom.** The page opens, but nothing happens.
- **Cause.** It only shows events that arrive while it is open. Older events are not played again.
- **Fix.** Click **Simulate application** at the top of the page. If a message appears next to the button instead, look
  it up under [On the Applications page](#on-the-applications-page).

### The 3D view does not open

- **Symptom.** "The 3D view needs WebGL, which this browser could not start. Showing the 2D view instead."
- **Cause.** The 3D view draws with [WebGL](https://developer.mozilla.org/docs/Web/API/WebGL_API), and the browser has
  it switched off or cannot use the graphics card.
- **Fix.** Turn on hardware acceleration in the browser's settings, or stay with the 2D view. Both show the same steps.

## In the logs

### "Subscription Dropped" while the sample is stopping

- **Symptom.** A worker logs this at the Error level just as you stop the AppHost.
- **Cause.** Stopping a worker ends its subscription, and the same method logs every ending as an error.
- **Fix.** None needed. The line matters only when the worker keeps running after it.

### "Failed to check credit" or "Failed to decide"

- **Symptom.** A worker logs one of these with an error.
- **Cause.** The worker could not write its result, and it parked the event. If the error is about a wrong expected
  version, the application already had its next event and the delivery was a duplicate.
- **Fix.** Follow [Parked events](/operations/parked-events). A duplicate needs nothing.

<div class="deeper">

**Go deeper:** [Look inside](/run/look-inside) shows where to read the events, the subscription groups and the logs, and
[Break it yourself](/run/break-it) lets you cause several of these problems on purpose.

</div>
