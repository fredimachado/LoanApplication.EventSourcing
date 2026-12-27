# The ideas in plain words

::: tip In short
The sample uses about twenty ideas that come up again and again in larger systems. This page explains each one in a few
sentences, with an example from the loan desk, and links to the page that goes deeper. Read it once from top to bottom.
Come back to it when a word on another page is unfamiliar.
:::

## Keeping what happened

**Event.** A record of something that already happened, named in the past tense: `LoanRequested`, `CreditChecked`,
`LoanDenied`. It is a dated sheet in the folder. Once stored, it is never changed.
→ [Event sourcing](/concepts/event-sourcing)

**Stream.** The events of one application, in the order they happened. It is the folder. Mia's application has its own
stream, and nobody else's events are in it.
→ [Streams and event order](/concepts/streams)

**Event sourcing.** Treating the streams as the only record of the truth. No table says "Mia: approved". To know where
the application stands, you read its events from the first to the last. A bank account works the same way: the balance
is what you get when you add up every deposit and payment.
→ [Event sourcing](/concepts/event-sourcing)

**Event store.** A database built to add events to streams and hand them out again. The sample uses KurrentDB, which was
called EventStoreDB before.
→ [How an event is stored](/concepts/storing-events)

## Working together without calling each other

**Service.** A program that does one job and runs on its own. Credit Check gives scores and does nothing else.
→ [The big picture](/guide/big-picture)

**Reacting to events.** No program tells another what to do. Credit Check waits for requests, Decision Engine waits for
scores, and each adds its own event when it is finished. Dancers who each know their own steps need nobody calling them
out, so this style is called [choreography](https://en.wikipedia.org/wiki/Service_choreography).
→ [Services that react to events](/concepts/event-driven-services)

**Persistent subscription.** A to-do list that KurrentDB keeps for a worker. It hands out events one after another and
remembers which are done, even while the worker is switched off.
→ [Persistent subscriptions](/concepts/persistent-subscriptions)

**Acknowledgement.** The worker's word that it has finished with an event, called an **ack** for short. Until KurrentDB
gets it, the event stays on the list and can be handed out again.
→ [Persistent subscriptions](/concepts/persistent-subscriptions)

**Catch-up subscription.** Reading the archive from a point you choose, and then staying to hear about new events. The
reader keeps track of its own place. The web app starts from the very first event each time it runs.
→ [Catch-up subscriptions](/concepts/catch-up-subscriptions)

## Turning events into a page

**Read model.** Data arranged for a screen. The list on the Applications page is one: a row per application with its
latest score and status. It is worked out from the events, so it can be thrown away and built again.
→ [Read models and projections](/concepts/read-models)

**Projection.** The code that turns events into a read model. It takes the current row and one event, and gives back the
new row. Feed it `CreditChecked` with a 5, and the row gets a score of 5.
→ [Read models and projections](/concepts/read-models)

**CQRS.** Using one model to change data and a different one to read it. The sample changes things by adding events, and
reads them from the list the projection built. The letters stand for
[Command Query Responsibility Segregation](https://learn.microsoft.com/azure/architecture/patterns/cqrs).
→ [Read models and projections](/concepts/read-models)

**Eventual consistency.** The list is always slightly behind the events, because an event is stored first and read
afterwards. The gap is usually too short to notice. It means that "your decision is stored" and "the page shows your
decision" are two moments and not one.
→ [Eventual consistency](/concepts/consistency)

**Live updates.** The browser keeps a connection to the web app open, and the web app sends each change down that
connection. You never need to reload the page. The sample uses
[SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction) for this.
→ [Live updates](/concepts/real-time)

## When things clash or fail

**Revision.** The number of an event in its stream, starting at 0. The revision of the last event works as the version
of the application.
→ [Versions and conflicts](/concepts/concurrency)

**Expected revision.** A condition on adding an event: "store this only if the last event is still number 2". If two
underwriters decide at once, the first one makes the last event number 3, and the second one's condition no longer
holds. Nothing gets locked. Checking at the end instead of locking at the start is called
[optimistic concurrency](https://en.wikipedia.org/wiki/Optimistic_concurrency_control).
→ [Versions and conflicts](/concepts/concurrency)

**At-least-once delivery.** KurrentDB may hand the same event to a worker twice, for example when the worker stopped
before saying "done". So a worker has to be safe against repeats. Here the expected revision does that job: a second
score for the same request is refused.
→ [Duplicates, retries and parking](/concepts/delivery)

**Parked event.** An event a worker could not handle, put aside so it does not block the ones behind it. It waits there
until a person looks at it. It is the folder in the tray marked "problem".
→ [Parked events](/operations/parked-events)

**Rules as plain functions.** The rule for a manual decision is a function that takes values and returns a value. It
reads no database and no clock. That makes it easy to read and quick to test.
→ [Rules as plain functions](/concepts/business-rules)

## Running and watching it

**Container.** A packaged program with everything it needs to run. KurrentDB runs in a
[Docker](https://docs.docker.com/get-started/docker-overview/) container, so you do not install it yourself.
→ [What to install](/run/prerequisites)

**Aspire.** A tool that starts KurrentDB and the four programs with one command, tells each program where KurrentDB is,
and gives you a page to watch them on.
→ [Run with Aspire](/run/aspire)

**Observability.** Being able to tell what a running program is doing from what it reports: its log lines, its numbers,
and **traces**, which follow one piece of work from step to step.
→ [Observability](/concepts/observability)
