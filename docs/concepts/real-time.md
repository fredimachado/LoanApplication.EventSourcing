# Live updates

::: tip In short
The Applications page changes by itself when a score or a decision arrives. The web app sends each new event to every
open browser over a connection that stays open, using SignalR. This page explains the hub, the one message it sends, why
old events are not sent, and how a browser gets back in step after it was disconnected.
:::

## A bell instead of a question every minute

Think of the waiting area at the bank. A customer could walk to the counter every minute and ask "is there any news?".
Most of the time the answer is no. The clerk is busy saying no, and the news, when it comes, is up to a minute old.

Or the bank hangs up a bell. The customer sits and reads the paper. When something happens, the bell rings and a voice
says what it was.

The bell has one weakness. If the customer steps outside for a moment, the bell rings without them. So everyone who comes
back in should look at the board first, and then listen for the bell again.

A web page has the same choices. It can ask the server again and again, which is called **polling**. Or it can keep a
connection open and let the server speak first, which is called **push**. This sample pushes.

## SignalR and the hub

[SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction) is the part of ASP.NET Core for push. It keeps a
connection to each browser, over a [WebSocket](https://developer.mozilla.org/docs/Web/API/WebSockets_API) where possible,
and lets the server call a function in the page by name.

The server side of the connection is a **hub**. Here is all of it:

```csharp
public class UnderwritingHub : Hub
{
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingHub.cs)

It is empty on purpose. Methods on a hub are for messages from the browser to the server, and the page has none. When an
underwriter decides, the page sends an ordinary [HTTP request](/concepts/http-apis), which has a status code for every
outcome. The hub is a loudspeaker and not a telephone.

## From an event to every browser

The loudspeaker is used in one place, the [loop that reads the events](/concepts/catch-up-subscriptions):

```csharp
var view = store.Apply(@event, resolved.Event.EventNumber.ToUInt64());
// Before CaughtUp this is history being replayed, not news for open browsers.
if (view is not null && caughtUp)
    await hub.Clients.All.SendAsync("ApplicationChanged",
        new ApplicationChanged(view, view.History[^1]), stoppingToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs)

First the event goes into the [list in memory](/concepts/read-models), then the new state of that application goes out to
all browsers. The message holds two things:

- `application`, the whole view after the change;
- `event`, the last line of its history, which says what just happened.

The Applications page uses the first. The How it works page uses the second as well, to decide which dot moves where.

```mermaid
sequenceDiagram
  participant K as KurrentDB
  participant U as UnderwritingService
  participant H as Hub
  participant A as Jane's browser
  participant B as Sam's browser
  K->>U: LoanApproved
  U->>U: Update the list in memory
  U->>H: ApplicationChanged
  H->>A: ApplicationChanged
  H->>B: ApplicationChanged
```

The endpoint that stores Jane's decision sends nothing to the browsers itself. It doesn't need to. The event comes back
from KurrentDB like any other, so a decision from Jane, a score from Credit Check and an event added by some future program
all reach the page in the same way.

::: details Why the whole view and not only the change
A message with just "score is now 6" would be smaller. But then the page would have to know how to apply each kind of
event, which is the projection's job, written a second time in JavaScript. And one lost message would leave the page wrong
until someone reloads it.

With the whole view, the newest message is all that counts. A page that missed three of them is right again after the
fourth.
:::

::: details Why history isn't sent
When the web app starts, it reads every event ever stored. Browsers that stayed open reconnect by themselves, sometimes
before that is finished. Without the check on `caughtUp`, they would get all of it as if it had just happened: hundreds of
rows would flash, and the How it works page would play a year of loans.

So the loop stays silent until KurrentDB says that the past is over. The browsers miss nothing, because they load the
finished list when they connect.
:::

## In the browser: listen first, then load

When the page opens, it needs two things: the list as it is now, and every change after that. The order matters:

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

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/applications.js)

If the page loaded the list first and listened afterwards, a change in between would be lost. It listens first, so the
opposite can happen: a live message arrives, and then the list comes in with an older copy of the same application. `merge`
handles that by comparing [revisions](/concepts/streams):

```js
function merge(view) {
    const current = applications.get(view.id);
    if (current && current.streamRevision >= view.streamRevision) return false;
    applications.set(view.id, view);
    // ...
    return true;
}
```

The higher number wins, whatever came first. A message that arrives twice changes nothing. The revision is a better judge
than the time, because KurrentDB counts it up by one for each event of the stream.

## After a break

Laptops sleep and servers restart. SignalR doesn't store messages for a browser that isn't there, so whatever is sent in
the meantime is lost to that browser.

The page does what the customer should do: come back in, look at the board, listen again. `onConnected(refresh)` runs on
the first connection and on every later one, and it loads the whole list again.

The connection itself is retried for as long as the page is open:

```js
.withAutomaticReconnect({ nextRetryDelayInMilliseconds: ({ previousRetryCount }) => Math.min(previousRetryCount * 1000, 5000) })
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/hub.js)

At once, then after 1 second, 2 seconds and so on, up to every 5 seconds. SignalR's standard schedule gives up after four
tries. The small label at the top of the page shows the state: Connecting, Live, Reconnecting or Offline.

::: details The How it works page doesn't look at the board
That page only plays the messages that it gets. It doesn't load a list, because it shows movement and not a state. An event
that happened while it was disconnected is never played, so a dot may be missing or skip a step. For an animation that is
fine. For anything that people rely on, use the pattern of the Applications page.
:::

::: details Several copies of the web app
`Clients.All` means all browsers connected to this copy of the program. With two copies, you would often need a
[backplane](https://learn.microsoft.com/aspnet/core/signalr/scale), a channel over which the copies pass messages on to
each other.

This design doesn't. Each copy has its own subscription, gets every event and tells its own browsers. A backplane would even
do harm: every browser would get each message once per copy. What you do need is that a browser stays with one copy while it
connects, which is called sticky sessions. [More load](/beyond/scaling) has the rest.
:::

::: details Who hears the loudspeaker?
Everyone who can open the page. The hub asks for no sign-in, and each message holds the full view, including the
applicant's name and national ID. The people in this sample are invented. In a real system the hub would need the same
protection as the API, and the message would hold less. See [Security in a real system](/beyond/security).
:::

<div class="deeper">

**Go deeper:** [The Applications page](/services/underwriting/applications-page) and
[The How it works page](/services/underwriting/flow-page) show the browser's side in full.

</div>

## Learn more

- Microsoft, [Introduction to SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction)
- Microsoft, [SignalR hosting and scaling](https://learn.microsoft.com/aspnet/core/signalr/scale)
