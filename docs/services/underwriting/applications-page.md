# The Applications page

::: tip In short
The Applications page is an empty HTML frame and two scripts. One opens a live connection to the web app. The other
fetches the list, draws it, and folds in every change that arrives. The interesting part is what happens when the two
sources, the fetched list and the live messages, overlap or arrive in the wrong order.
:::

![The Applications page shows four totals at the top, filter buttons below them, and a table of applications with amount, score, status and decision.](/images/applications.png)

## A photo and a phone call

You want to know what the bank's board says while you sit at home. You could ask for a photo of it. The photo is complete,
and it is old a second later. Or you could stay on the phone while a colleague reads out each change. That is always
fresh, but you miss everything that was on the board before you called.

The page does both. It asks for the photo once and stays on the phone. For that to work it needs an answer to one
question: if the photo and the phone disagree, which one is newer?

## The live connection

[`hub.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/hub.js) opens one [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction)
connection, a channel through which the server can send messages to the browser at any time:

```js
const connection = new signalR.HubConnectionBuilder()
    .withUrl('/underwritingHub')
    // Never give up: 0 s, 1 s, 2 s … then every 5 s, so a restarted web app is picked up again.
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
        Math.min(previousRetryCount * 1000, 5000) })
    .configureLogging(signalR.LogLevel.Warning)
    .build();
```

SignalR's own reconnect stops after four tries by default. A page that stays open on a second screen should not give up
after a coffee break, so this function always returns a delay.

The label at the top right shows the state: **Connecting…**, **Live**, **Reconnecting…** or **Offline**. Offline appears
when the very first connection fails. SignalR does not retry that one by itself, so `hub.js` tries again after 5 seconds.

Other scripts get two functions from this file. `onApplicationChanged` runs for each message, and `onConnected` runs
after every connect, the first one included.

## Listen first, then fetch

These are the last lines of [`applications.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/applications.js):

```js
// Order matters: listen before fetching the snapshot, so nothing between the two is missed;
// merge() keeps whichever copy is newer.
onApplicationChanged(({ application }) => {
    merge(application);
    render();
});
onConnected(refresh);
refresh();
```

The page keeps every application it knows in a `Map`. Everything that arrives, from either source, goes through one
function:

```js
function merge(view) {
    const current = applications.get(view.id);
    if (current && current.streamRevision >= view.streamRevision) return false;
    applications.set(view.id, view);
    awaitingEvent.delete(view.id);
    if (loaded) flashIds.add(view.id);
    return true;
}
```

`streamRevision` is the number of the last event in the application's stream, so it answers the question about the photo
and the phone. The higher number is newer, however late the other one arrives.

```mermaid
sequenceDiagram
  participant P as Page
  participant W as Web app
  P->>W: GET /api/applications
  Note over W: list is copied, Ana is at revision 1
  W-->>P: hub message, Ana at revision 2
  W-->>P: the list, Ana at revision 1
  Note over P: 2 is higher than 1, the message wins
```

Without the comparison, the slower answer would overwrite the newer message, and Ana would stay one step behind until
something else changed.

`onConnected(refresh)` closes the last gap. Messages that were sent while the page was offline are gone. After every
reconnect the page therefore fetches the whole list again and merges it. [Live updates](/concepts/real-time) explains why
the server does not store them.

## Drawing the list

`render()` runs after every change and does three things: it counts the four totals and the numbers on the filter
buttons, updates the table, and updates the detail panel if it is open.

The five filters are plain functions. **In progress** means `Submitted` or `CreditChecked`, everything between the
counter and a decision. The filters work on the list in the browser. Choosing one sends no request.

The table is updated with care. Each application keeps its own table row for as long as the page is open. A row is filled
again only when its revision has changed or a decision about it was just sent, and it is moved only if it is in the wrong
place. So a row you reached with the keyboard keeps its focus while others move around it.

::: details Names are text, never HTML
Applicant names, reasons and underwriter names come from people. If the page put them into the document as HTML, a name
such as `<img src=x onerror=...>` would run as code in the browser of whoever opens the page. That attack is called
[cross-site scripting](https://developer.mozilla.org/docs/Web/Security/Attacks/XSS).

The script creates elements and sets their `textContent`, and never uses `innerHTML`. The browser shows such a name as
the characters it is made of.
:::

## The detail panel

A click on a row, or Enter on a focused one, opens a panel on the right. It shows the facts, the reason for the decision
and the **Event stream**: every event of this application with its number, type, time and one line of text. The name of
the stream is there as well, so that you can look it up in [KurrentDB's own web page](/run/look-inside).

The panel is a [`<dialog>`](https://developer.mozilla.org/docs/Web/HTML/Reference/Elements/dialog) element. The browser
supplies much of what a panel needs: Escape closes it, and the page behind it cannot be used in the meantime. If an event
arrives while the panel is open, the panel is drawn again, and the new entry is marked.

## Sending a decision

The form is visible only for an application with the status **Needs review**. The script sends the request and handles
the answer:

```js
if (response.status === 202) {
    reasonInput.value = '';
    // The event may already have arrived over SignalR while the request was in flight.
    if (applications.get(id).streamRevision === submittedRevision) awaitingEvent.add(id);
} else {
    decisionError.textContent = await errorMessage(response);
    decisionError.hidden = false;
    if (response.status === 409) await refreshOne(id);
}
```

`202` means that the event is stored, and not that the list has changed. So the page does not pretend. It shows "Decision
recorded" with a small spinner and **Decision sent…** in the table. Both go away when the event arrives and `merge` sees a
higher revision.

The `if` in the first branch covers a race. The message from the hub can overtake the answer to the request. Then the
application is already up to date, and the spinner would wait for an event that has come and gone.

On `409` somebody else was faster. The page keeps the message on the screen and fetches that one application, so the
underwriter sees the other decision. [Manual decisions](/services/underwriting/manual-decision) follows the request on the
server.

::: details Two small protections in the form
**Enter does not approve.** In an HTML form, pressing Enter in a text field presses the first submit button. Here that
would be **Approve**. The script ignores Enter in the name field, so that a decision always takes a click on a button.

**The name is remembered.** The underwriter's name is kept in the browser's
[`localStorage`](https://developer.mozilla.org/docs/Web/API/Window/localStorage) and filled in the next time. This is a
convenience. It proves nothing about who is sitting there.
:::

## Simulate application

The button sends `POST /api/applications/simulate` without a body. The page does not add a row itself. It waits for the
event, like everyone else who has the page open. If the chosen filter would hide a new application, the page switches to
**All**, so that you can see it arrive.

## What happens at the edges

**The web app is still reading history.** The first fetch gets a `503` after about 10 seconds. The page shows "Waiting for
the read model…" with the server's message and tries again after 3 seconds, as often as needed.

**The web app is gone.** The label changes to **Reconnecting…** and the table keeps what it has. Nothing is lost, and
nothing is new either. The label is the only sign of that.

**An application disappears.** It cannot, as far as this page is concerned. `merge` adds and replaces, and it never
removes. If you [reset the data](/operations/reset), a page that was open the whole time shows the old applications next
to the new ones until you reload it.

**Times.** "2 mins ago" is worked out in the browser from the event's time and refreshed every 15 seconds. If the clock of
the computer is wrong, so is the text. The exact time appears when you point at it.

<div class="deeper">

**Go deeper:** [The How it works page](/services/underwriting/flow-page) uses the same connection to draw something else.
[Live updates](/concepts/real-time) covers the server side of the messages.

</div>
