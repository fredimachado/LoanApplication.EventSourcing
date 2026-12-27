# The How it works page

::: tip In short
The How it works page shows events as they happen. Each event becomes a colored dot that travels to KurrentDB and on to
whoever reads it next. The page gets the same live messages as the Applications page, and five small scripts turn them
into movement. The part worth studying is the queue that keeps each application's events in order.
:::

![The How it works page draws the applicants, KurrentDB, the two workers, the underwriter and the two outcomes, with arrows between them and an event log on the right.](/images/how-it-works.gif)

## A model railway of the bank

Imagine a model of the bank on a table, with a small train for every folder. When a real sheet goes into a real folder,
somebody pushes the matching train to the next station. You see where everything is without reading a single sheet.

Two rules keep the model honest. A train moves only when something really happened. And one folder's train visits its
stations in the right order, even when the news arrives in a hurry.

## Five scripts, five jobs

| Script | Job |
|---|---|
| [`flow-page.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-page.js) | Receives messages, keeps the queues, writes the caption and the log, switches between 2D and 3D |
| [`flow-model.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-model.js) | Knows the stations, the arrows and which event takes which way |
| [`flow-motion.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-motion.js) | Knows how long a move takes and how to stop one |
| [`flow-2d.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-2d.js) | Draws the flat view |
| [`flow-3d.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-3d.js) | Draws the 3D view |

`flow-model.js` is the only script that knows anything about loans. The two that draw know stations and arrows, and
nothing about credit scores. To teach the page a new event type, you add a case to the model, and both views can play it.

## From a message to a route

Every message from the hub holds the application and the event that has just been applied. `routeFor` turns that into a
**route**, which is a list of hops and a caption. This is the case for a score:

```js
case 'CreditChecked':
    return {
        hops: [['creditCheck', 'store'], ['store', 'decision']],
        caption: `Credit Check appends CreditChecked with score ${score}. ...`,
    };
```

Each route has two hops. The first is the append, from the writer into KurrentDB. The second is the delivery, from
KurrentDB to the next reader or to an outcome:

| Event | First hop | Second hop |
|---|---|---|
| `LoanRequested` | Applicants to KurrentDB | KurrentDB to Credit Check |
| `CreditChecked` | Credit Check to KurrentDB | KurrentDB to Decision Engine |
| `ManualApprovalRequired` | Decision Engine to KurrentDB | KurrentDB to Underwriter |
| `LoanApproved`, automatic | Decision Engine to KurrentDB | KurrentDB to Approved |
| `LoanApproved`, manual | Underwriter to KurrentDB | KurrentDB to Approved |
| `LoanDenied` | The same two, by who decided | KurrentDB to Denied |

An unknown event type gives `null`, and the page skips it.

## One queue per application

Events can arrive faster than a dot can travel. Dots of different applications may move at the same time. Two dots of the
same application may not, or its approval could overtake its score. So every application gets its own queue:

```js
function enqueue(message) {
    const id = message.application.id;
    const queue = queues.get(id);
    if (queue) {
        queue.push(message);
        queue.sort((a, b) => a.event.revision - b.event.revision);
        return;
    }
    const fresh = [message];
    queues.set(id, fresh);
    drain(id, fresh);
}
```

If the application already has a queue, a dot is on its way, and the new message waits behind it. The list is sorted by
revision, the event's number in its stream. If there is no queue, one is created and `drain` starts to play it. `drain`
takes one message at a time and waits for the dot to arrive before it takes the next. When the queue is empty, it is
removed.

```mermaid
flowchart TB
  Hub["ApplicationChanged"]
  Has{"Queue for this<br/>application?"}
  Wait["Wait in its queue,<br/>sorted by revision"]
  New["New queue"]
  Play["Play one event:<br/>two hops"]
  More{"More waiting?"}
  Done["Remove the queue"]
  Hub --> Has
  Has -->|"yes"| Wait
  Has -->|"no"| New
  New --> Play
  Wait --> Play
  Play --> More
  More -->|"yes"| Play
  More -->|"no"| Done
```

It is the same idea that the event store uses: strict order within one application, no promise between two applications.
[Streams and event order](/concepts/streams) explains it for the real thing.

## Moving a dot

A hop takes 700 milliseconds, so an event is on the screen for about 1.4 seconds. The events themselves are faster. A
worker takes its two-second pause only after it has written its event, so the pause holds up the next application and not
this one. The later events of an application have therefore often arrived while its first dot is still moving, and they
wait in the queue.

The movement is driven by
[`requestAnimationFrame`](https://developer.mozilla.org/docs/Web/API/Window/requestAnimationFrame), which asks the
browser to call a function before it draws the next picture. On each call the script works out the position from the
**time that has passed**, not from the number of calls. Browsers stop these calls in a hidden tab. When you come back, the
dot jumps to where it should be by now, and the queue goes on.

::: details For people who prefer less motion
Operating systems have a setting to reduce animation, and browsers report it as
[`prefers-reduced-motion`](https://developer.mozilla.org/docs/Web/CSS/@media/prefers-reduced-motion). With it, the dot
does not travel. It jumps from station to station and rests for 450 milliseconds on each. The 3D view also stops turning.
:::

## Two views of the same model

Both views offer the same two functions: `play`, which animates one route, and `dispose`, which cleans up. `flow-page.js`
does not know which one it is talking to.

**The 2D view** is one [SVG](https://developer.mozilla.org/docs/Web/SVG) drawing. A dot follows the curve of an arrow,
because the browser can tell the script where a point at a given distance along the curve is.

**The 3D view** uses [three.js](https://threejs.org/), a library for 3D graphics in the browser. It is loaded only when you
choose **3D**, since the library is large. Every appended event puts one more disc on the KurrentDB station, in the
application's color. After 24 discs the oldest one goes, and the label keeps counting. If the browser cannot start 3D
graphics, the page says so and shows the 2D view. The browser remembers which view you chose.

::: details Switching views while a dot is moving
A switch removes the old drawing in the middle of a hop. `play` then returns `false`, which means "interrupted".
`flow-page.js` waits for the new view and plays the same event again there:

```js
while (!(await (await currentRenderer()).play(route, application, token))) {
    /* interrupted: replay */
}
```

The caption, the log and the counter are updated before this loop, so the event is written down and counted once, even if
it is played twice.
:::

## What the page does not tell you

**It starts empty.** The page shows only what happens while it is open. It does not load the past, and the hub does not
send it. The number inside KurrentDB counts the events played since you opened the page. It is not the number of events in
the store.

**The delivery is an assumption.** The first hop is real, since the message exists because the event was stored. The
second hop shows where the event goes when all is well. If Credit Check is stopped, the dot still travels to it. The page
has no way to know, because it hears from the event store and not from the workers. What you will notice is that no next
dot follows. [Break it yourself](/run/break-it) uses exactly that.

**Missed events stay missed.** The Applications page fetches the list again after a reconnect. This page does not, since
there is nothing to animate in a list. Events from the time without a connection never appear here.

**The log is short.** It keeps the newest 50 entries and disappears when you leave the page. The lasting record is the
stream.

<div class="deeper">

**Go deeper:** [Follow one application](/guide/follow-an-application) tells the same journey in words.
[Services that react to events](/concepts/event-driven-services) explains why no arrow on this page connects two workers
directly.

</div>
