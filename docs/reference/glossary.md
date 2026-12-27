---
outline: 2
---

# Glossary

::: tip In short
The terms this site uses, in alphabetical order. Each one has a plain definition, what it means in this sample where
that helps, and a link to the page that goes deeper. Use your browser's search (Ctrl+F or Cmd+F) or the site search to
jump to a word.
:::

## A

### Acknowledgement
A worker's message to KurrentDB that says "I have finished with this event". Until it arrives, the event can be handed
out again. Often shortened to **ack**; the opposite is a [nack](#nack). In this sample: Credit Check and Decision Engine
acknowledge an event after they have stored their own. See
[Persistent subscriptions](/concepts/persistent-subscriptions).

### Aggregate
In many event-sourced systems, the object that owns one stream of events and the rules for adding to it. In this
sample: there is none. The rules are short enough to live in plain functions.
[Martin Fowler: DDD Aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html). See
[Rules as plain functions](/concepts/business-rules).

### All stream
KurrentDB's log of every event in the order it was stored, across all streams. Its name is `$all`. In this sample: the
web app reads it and keeps only the events whose stream name starts with `loanRequest-`. See
[Streams and event order](/concepts/streams).

### API
Short for application programming interface, the set of requests a program answers. In this sample: the four HTTP
endpoints under `/api/applications` in the web app. [Wikipedia](https://en.wikipedia.org/wiki/API). See
[HTTP API and hub](/reference/http-api).

### Append
To add an event at the end of a stream. It is the only way to write to one: there is no insert and no update. See
[How an event is stored](/concepts/storing-events).

### AppHost
The Aspire project that lists every program and container, and starts them on your machine. In this sample:
`src/LoanApplication.EventSourcing.AppHost`. See [AppHost and service defaults](/services/apphost).

### Applicant
The person who asks for a loan. In this sample: always fictional, either one of the four in Automated Applicants or one
of the eight behind the **Simulate application** button. See [Automated Applicants](/services/automated-applicants).

### Application
On this site, always a loan application: one request for a loan and everything that happens to it. Software is called a
program or a service. See [Follow one application](/guide/follow-an-application).

### Aspire
A set of tools that starts all the parts of a system on your machine, connects them, and shows them on a
[dashboard](#dashboard). [aspire.dev](https://aspire.dev/). See [Run with Aspire](/run/aspire).

### At-least-once delivery
A promise that every event is handed out once or more, never zero times. The price is that a worker can get the same
event twice. In this sample: the persistent subscriptions work this way, and the [expected revision](#expected-revision)
stops a repeat from doing harm. See [Duplicates, retries and parking](/concepts/delivery).

### AtomPub
An older way of reading KurrentDB's streams over HTTP, switched off by default. In this sample: the AppHost switches it
on, because the [stream browser](#stream-browser) needs it. See [Look inside](/run/look-inside).

### Audit trail
A record of who did what and when. An event-sourced system has one without extra work, because the events are the data.
[Wikipedia](https://en.wikipedia.org/wiki/Audit_trail). See [Event sourcing](/concepts/event-sourcing).

## B

### Background service
A class in a .NET program that starts with the program and runs until it stops, without anyone calling it. In this
sample: every worker is one, and so is the part of the web app that reads events.
[Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/workers). See
[Credit Check](/services/credit-check).

### Backplane
A shared channel through which several copies of a SignalR server send live updates to each other's browsers. In this
sample: none, because every copy of the web app would read all events itself. See [More load](/beyond/scaling).

## C

### Catch-up subscription
A way to read events from a chosen point up to the newest, and then keep getting new ones. The reader keeps track of its
own place. In this sample: the web app uses one, and starts from the very first event each time.
[KurrentDB docs](https://docs.kurrent.io/clients/dotnet/v1.4/subscriptions.html). See
[Catch-up subscriptions](/concepts/catch-up-subscriptions).

### Caught up
The moment a catch-up subscription has read every stored event and goes on with new ones. In this sample: the API holds
its answers back until then, so nobody sees half a list. See
[The list behind the page](/services/underwriting/read-model).

### Checkpoint
A saved position that says how far a reader has come. In this sample: KurrentDB saves one for each worker's group, after
at least ten handled events. The web app saves none. See
[Persistent subscriptions](/concepts/persistent-subscriptions).

### Choreography
A style in which each service reacts to events and no one directs the whole. The opposite is
[orchestration](#orchestration). [Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/choreography).
See [Services that react to events](/concepts/event-driven-services).

### Circuit breaker
Code that stops calling a service that keeps failing, and tries again after a while.
[Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/circuit-breaker). See
[Calling a real credit bureau](/beyond/real-credit-checks).

### Cluster
Several KurrentDB servers that hold the same data, so that one can fail. In this sample: a single server. See
[Backups and high availability](/beyond/backup).

### Competing consumers
Several copies of a worker that share one list of work, so that each event goes to one of them. In this sample: one copy
of each worker, though the groups would allow more.
[Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html).
See [More load](/beyond/scaling).

### Conflict
What happens when two writers act on the same version of something. The second one is refused. In this sample: the API
answers `409 Conflict` to the slower of two underwriters. See [Versions and conflicts](/concepts/concurrency).

### Connection string
A line of text that tells a program where a database is and how to connect. In this sample: Aspire hands it to each
program in `ConnectionStrings__eventstore`. See [Configuration](/reference/configuration).

### Container
A packaged program with everything it needs, which runs apart from the rest of the machine. In this sample: KurrentDB
runs in one. [Docker docs](https://docs.docker.com/get-started/docker-overview/). See
[What to install](/run/prerequisites).

### CQRS
Command Query Responsibility Segregation: one model for changing data and another for reading it. In this sample: changes
are events in KurrentDB, and reads come from the list in the web app's memory.
[Martin Fowler](https://martinfowler.com/bliki/CQRS.html). See [Read models and projections](/concepts/read-models).

### Credit bureau
A company that collects how people pay their debts and sells credit scores. In this sample: there is none, since the
score is random. See [Calling a real credit bureau](/beyond/real-credit-checks).

### Credit score
A number that says how likely a person is to pay a loan back. In this sample: a random number from 1 to 9. See
[Credit Check](/services/credit-check).

### Crypto-shredding
Encrypting a person's data with a key of their own, and deleting the key when the data must go. The stored events stay,
but nobody can read that part again. In this sample: not done.
[Wikipedia](https://en.wikipedia.org/wiki/Crypto-shredding). See
[Personal data in an event log](/beyond/personal-data).

## D

### Dashboard
Aspire's web page with the state, logs, traces and metrics of every program.
[aspire.dev](https://aspire.dev/dashboard/overview/). See [Look inside](/run/look-inside).

### Dead letter
A message put aside because nobody could handle it. Message brokers use this name. KurrentDB calls the same thing a
[parked event](#parked-event). See [When to add a message broker](/beyond/message-brokers).

### Decision
The answer to an application: approved or denied. It is **automatic** when Decision Engine makes it and **manual** when
an underwriter does. See [Decision Engine](/services/decision-engine).

### Development certificate
A certificate that .NET makes so that programs on your own machine can use `https`. Your browser warns about it until
you trust it. [Microsoft Learn](https://learn.microsoft.com/dotnet/core/tools/dotnet-dev-certs). See
[What to install](/run/prerequisites).

### Docker
The tool that runs [containers](#container). [docker.com](https://www.docker.com/). See
[What to install](/run/prerequisites).

### Dropped subscription
A subscription that ended because the connection broke or KurrentDB stopped. In this sample: the web app and both workers
subscribe again by themselves. See [What happens when a part fails](/operations/failures).

## E

### Endpoint
One address and method that a program answers, such as `POST /api/applications/simulate`. See
[HTTP API and hub](/reference/http-api).

### Environment variable
A named value that a program gets from whoever starts it. In this sample: Aspire uses them to pass settings to each
program. [Wikipedia](https://en.wikipedia.org/wiki/Environment_variable). See [Configuration](/reference/configuration).

### Event
A record of something that happened, named in the past tense and never changed. In this sample: there are five, from
`LoanRequested` to `LoanDenied`. See [Events and streams](/reference/events).

### Event-driven
Built from programs that react to events instead of calling each other.
[Martin Fowler](https://martinfowler.com/articles/201701-event-driven.html). See
[Services that react to events](/concepts/event-driven-services).

### Event sourcing
Storing every event as the only record of the truth, and working out the current state from them.
[Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing). See
[Event sourcing](/concepts/event-sourcing).

### Event store
A database made for appending events to streams and reading them back in order. In this sample:
[KurrentDB](#kurrentdb). See [How an event is stored](/concepts/storing-events).

### Event type
The name stored with an event that says what kind it is. In this sample: the name of the C# class, such as
`CreditChecked`. See [How an event is stored](/concepts/storing-events).

### Event type stream
A stream that KurrentDB fills with links to every event of one type. Its name starts with `$et-`. In this sample:
Credit Check reads `$et-LoanRequested`, and Decision Engine reads `$et-CreditChecked`. See
[Streams and event order](/concepts/streams).

### Eventual consistency
A state in which a copy of the data is a little behind the original and catches up by itself. In this sample: the list
on the page follows the events in KurrentDB. [Wikipedia](https://en.wikipedia.org/wiki/Eventual_consistency). See
[Eventual consistency](/concepts/consistency).

### Expected revision
A condition on an append: store this event only if the stream's last event still has this number. In this sample: the
workers and the manual decision all use it. See [Versions and conflicts](/concepts/concurrency).

## F

### Fold
To go through a list one item at a time and keep a running result. A projection is a fold over events: the row so far
plus one event gives the next row. [Wikipedia](https://en.wikipedia.org/wiki/Fold_(higher-order_function)). See
[Read models and projections](/concepts/read-models).

## G

### gRPC
A way for programs to call each other over HTTP/2 with compact messages. In this sample: the KurrentDB client uses it
underneath. [grpc.io](https://grpc.io/). See [Tech stack](/reference/tech-stack).

### GUID
A long random id that is practically never the same twice. In this sample: every application has one, and its stream's
name contains it without dashes. [Wikipedia](https://en.wikipedia.org/wiki/Universally_unique_identifier). See
[Streams and event order](/concepts/streams).

## H

### Handler
The method that is called for each event a program receives. In this sample: `CheckCreditScore` in Credit Check and
`DecideOnCreditScore` in the Decision Engine. See [Credit Check](/services/credit-check).

### Health check
A small request that asks a program whether it is well. In this sample: `/health` also checks that the program can reach
KurrentDB, and `/alive` only that it runs.
[Microsoft Learn](https://learn.microsoft.com/aspnet/core/host-and-deploy/health-checks). See
[Observability](/concepts/observability).

### High availability
Being built so that the system goes on when one machine fails. In this sample: not provided.
[Wikipedia](https://en.wikipedia.org/wiki/High_availability). See [Backups and high availability](/beyond/backup).

### HTTP status code
The three-digit number in an HTTP answer that says how it went, such as 202 or 409.
[MDN](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status). See [HTTP APIs](/concepts/http-apis).

### Hub
The part of a SignalR server that browsers connect to. In this sample: `/underwritingHub`, which only sends. See
[Live updates](/concepts/real-time).

## I

### Idempotency
The property that doing something twice has the same effect as doing it once. In this sample: a repeated event cannot add
a second score or decision, because the expected revision no longer fits.
[Wikipedia](https://en.wikipedia.org/wiki/Idempotence). See [Duplicates, retries and parking](/concepts/delivery).

### Idempotency key
An id you send with a request so that the other side can recognize a repeat. In this sample: none, since no outside
service is called. [Stripe docs](https://docs.stripe.com/api/idempotent_requests). See
[Calling a real credit bureau](/beyond/real-credit-checks).

### Integration message
A message written for other systems to read, kept apart from a system's own events so that each can change without the
other. In this sample: none, because the services share the stored events. See
[When to add a message broker](/beyond/message-brokers).

## J

### JSON
A text format for data, made of names and values. In this sample: both the stored events and the API use it.
[json.org](https://www.json.org/). See [How an event is stored](/concepts/storing-events).

## K

### Kedgr
A tool that deploys programs to your own Linux servers from a description kept in the repository.
[kedgr.com](https://kedgr.com/). See [Deploy to a server](/run/kedgr).

### KurrentDB
The event store this sample uses. It was called EventStoreDB before, which is why some names still say `eventstore`.
[kurrent.io](https://www.kurrent.io/). See [Tech stack](/reference/tech-stack).

## L

### Lag
How far a reader is behind the newest event. In this sample: usually very short, and longer when several applications
wait for a worker that pauses two seconds after each. See [What to watch in production](/beyond/monitoring).

### Launch profile
A named set of start settings for a .NET program, such as its addresses. They are in
`Properties/launchSettings.json`. [Microsoft Learn](https://learn.microsoft.com/aspnet/core/fundamentals/environments).
See [Ports and URLs](/reference/ports).

### Link event
A small event that only points to another one. In this sample: the `$et-` streams are made of them, and
`resolveLinkTos: true` tells KurrentDB to hand out the event behind the link. See
[Streams and event order](/concepts/streams).

### Live updates
Changes that the server sends to an open page without being asked. In this sample: [SignalR](#signalr) carries them. See
[Live updates](/concepts/real-time).

### Log
Lines of text a program writes about what it is doing. A **structured** log also keeps the values as separate fields, so
you can search them. The word is also used for a list that only grows, as in "event log". See
[Observability](/concepts/observability).

## M

### Message broker
A program that takes messages from one service and delivers them to others, such as
[RabbitMQ](https://www.rabbitmq.com/). In this sample: none, since KurrentDB passes the events on. See
[When to add a message broker](/beyond/message-brokers).

### Metadata
Data about an event, stored next to it. In this sample: the .NET type name, and the ids that connect a trace. See
[How an event is stored](/concepts/storing-events).

### Metric
A number measured over time, such as requests per second or memory in use.
[OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/metrics/). See [Observability](/concepts/observability).

### Minimal API
The short way to define HTTP endpoints in ASP.NET Core, with calls such as `MapGet` and `MapPost`. In this sample:
`ApplicationEndpoints.cs`. [Microsoft Learn](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis). See
[HTTP APIs](/concepts/http-apis).

## N

### Nack
Short for negative acknowledgement: a worker's message that it did not handle an event. It also says what to do with it.
In this sample: always "park". See [Persistent subscriptions](/concepts/persistent-subscriptions).

## O

### Observability
Being able to tell what a running system is doing from what it reports: logs, metrics and traces.
[OpenTelemetry](https://opentelemetry.io/docs/concepts/observability-primer/). See
[Observability](/concepts/observability).

### OpenTelemetry
An open standard, with libraries, for sending logs, metrics and traces. In this sample: every program sets it up through
the [service defaults](#service-defaults). [opentelemetry.io](https://opentelemetry.io/). See
[Observability](/concepts/observability).

### Optimistic concurrency
Letting everyone work without locks, and checking at the moment of writing that nothing has changed. In this sample: the
[expected revision](#expected-revision) is that check.
[Wikipedia](https://en.wikipedia.org/wiki/Optimistic_concurrency_control). See
[Versions and conflicts](/concepts/concurrency).

### Orchestration
A style in which one program directs the others and knows every step. The opposite is [choreography](#choreography). In
this sample: not used. See [Services that react to events](/concepts/event-driven-services).

### Outbox
A list of messages to send, stored together with the change they describe, so that neither exists without the other. In
this sample: not needed, since no messages leave KurrentDB.
[microservices.io](https://microservices.io/patterns/data/transactional-outbox.html). See
[When to add a message broker](/beyond/message-brokers).

## P

### Parked event
An event that a worker could not handle and that KurrentDB has put aside. The application behind it stops moving until
someone looks. See [Parked events](/operations/parked-events).

### Persistent lifetime
An Aspire setting that keeps a container running after the AppHost stops. It does not keep the data when the container
is replaced. In this sample: KurrentDB has it. [aspire.dev](https://aspire.dev/app-host/resource-lifetimes/). See
[Run with Aspire](/run/aspire).

### Persistent subscription
A list of work that KurrentDB keeps for a group of workers. The server remembers what is done. In this sample: Credit
Check and Decision Engine each have one.
[KurrentDB docs](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html). See
[Persistent subscriptions](/concepts/persistent-subscriptions).

### Position
An event's place in the [all stream](#all-stream). Its place in its own stream is its [revision](#revision). In this
sample: the web app keeps the last position in memory, to go on from there when its subscription drops. See
[Streams and event order](/concepts/streams).

### Projection
Code that turns events into something else, usually a read model. In this sample: `LoanApplicationProjection` in the web
app. KurrentDB has its own, called [system projections](#system-projection). See
[Read models and projections](/concepts/read-models).

### Pure function
A function whose result depends only on what you give it, and that changes nothing else. In this sample:
`ManualDecision.Decide` and the projection. [Wikipedia](https://en.wikipedia.org/wiki/Pure_function). See
[Rules as plain functions](/concepts/business-rules).

## R

### Race condition
A situation where the result depends on which of two things happens first. In this sample: two underwriters deciding at
once. [Wikipedia](https://en.wikipedia.org/wiki/Race_condition). See [Versions and conflicts](/concepts/concurrency).

### Read model
Data arranged for reading, worked out from the events. In this sample: the list of applications in the web app's memory.
See [Read models and projections](/concepts/read-models).

### Record
A C# type for data, compared by its values and usually never changed after it is made. In this sample: every event is
one. [Microsoft Learn](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record). See
[Events and streams](/reference/events).

### Referral
An application that needs a person's decision. In this sample: a score of 5 or 6 leads to `ManualApprovalRequired`, and
the page says **Needs review**. See [Manual decisions](/services/underwriting/manual-decision).

### Replay
To read old events again. The web app replays everything at each start to build its list. Replaying a
[parked event](#parked-event) means handing it to the worker once more. See
[Catch-up subscriptions](/concepts/catch-up-subscriptions) and [Parked events](/operations/parked-events).

### Resource
Aspire's word for one thing it runs, a program or a container. In this sample: there are five. See
[Run with Aspire](/run/aspire).

### Result type
A return value that says which of several outcomes happened, instead of throwing an exception for some of them. In this
sample: `ManualDecisionResult`. See [Rules as plain functions](/concepts/business-rules).

### Retry
To try again after a failure. In this sample: a subscription that dropped is tried again every two seconds. An event that
fails is not tried again. The worker parks it at the first error. [Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/retry). See
[Duplicates, retries and parking](/concepts/delivery).

### Revision
The number of an event in its stream, starting at 0. The last event's revision serves as the application's version. See
[Versions and conflicts](/concepts/concurrency).

## S

### SDK
Short for software development kit. The .NET SDK compiles and runs the sample.
[Microsoft Learn](https://learn.microsoft.com/dotnet/core/sdk). See [What to install](/run/prerequisites).

### Serialization
Turning an object into text or bytes so that it can be stored or sent. The way back is deserialization. In this sample:
`EventStoreExtensions.cs` does both. [Wikipedia](https://en.wikipedia.org/wiki/Serialization). See
[How an event is stored](/concepts/storing-events).

### Service
A program that does one job and runs on its own. In this sample: Automated Applicants, Credit Check, Decision Engine and
Underwriting. See [The big picture](/guide/big-picture).

### Service defaults
A small shared project that gives each program the same logging, traces, metrics and health checks. See
[AppHost and service defaults](/services/apphost).

### SignalR
The ASP.NET Core library that lets a server send messages to open browser pages.
[Microsoft Learn](https://learn.microsoft.com/aspnet/core/signalr/introduction). See
[Live updates](/concepts/real-time).

### Snapshot
The state saved after a known event, so that a later read needs only the events after it. In this sample: none, because
a stream has at most four events. See [More load](/beyond/scaling).

### Span
One timed step inside a [trace](#trace). [OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/traces/#spans).
See [Look inside](/run/look-inside).

### Stream
An ordered list of events about one thing. In this sample: one per application, named `loanRequest-` plus its id.
[KurrentDB docs](https://docs.kurrent.io/server/v26.1/features/streams.html). See
[Streams and event order](/concepts/streams).

### Stream browser
The tab in KurrentDB's web pages where you open a stream and read its events. See [Look inside](/run/look-inside).

### Subscription group
The name under which KurrentDB remembers how far a worker has come. In this sample: `credit-check` and
`decision-engine`. See [Persistent subscriptions](/concepts/persistent-subscriptions).

### System projection
A projection built into KurrentDB. In this sample: `$by_event_type`, which fills the `$et-` streams.
[KurrentDB docs](https://docs.kurrent.io/server/v26.1/features/projections/system.html). See
[Streams and event order](/concepts/streams).

## T

### Timeout
The longest time a program waits for something before it gives up. In this sample: the API waits up to 10 seconds for the
list to be complete. See [HTTP APIs](/concepts/http-apis).

### TLS
The encryption behind `https`. In this sample: the web app uses it on your machine, and the connection to KurrentDB does
not. [MDN](https://developer.mozilla.org/docs/Web/Security/Transport_Layer_Security). See
[Security in a real system](/beyond/security).

### Trace
The record of one piece of work across the programs that took part in it. In this sample: one application is several
traces. [OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/traces/). See
[Observability](/concepts/observability).

## U

### Underwriter
The person at a bank who weighs the risk of a loan and decides. In this sample: you, with any name you type. See
[Manual decisions](/services/underwriting/manual-decision).

### Upcasting
Turning an old event into the current shape while it is read. The stored event stays as it was. In this sample: not
done. [Versioning in an Event Sourced System](https://leanpub.com/esversioning). See
[Changing events](/beyond/changing-events).

## V

### Volume
Storage that outlives a container. In this sample: the AppHost sets none for KurrentDB, so the applications go when the
container is replaced. [Docker docs](https://docs.docker.com/engine/storage/volumes/). See
[Reset the data](/operations/reset).

## W

### WebSocket
A connection between a browser and a server that stays open, so that both can send at any time. SignalR uses one when it
can. [MDN](https://developer.mozilla.org/docs/Web/API/WebSockets_API). See [Live updates](/concepts/real-time).

### Worker
A program that works in the background and has no screen. In this sample: Credit Check and Decision Engine.
[Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/workers). See
[Credit Check](/services/credit-check).
