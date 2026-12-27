# Streams and event order

::: tip In short
Every loan application has its own stream, and every event in it has a number that starts at 0. KurrentDB also keeps
one long log of everything, `$all`, and lists of links by event type, such as `$et-LoanRequested`. This page explains
those three ways to look at the same events, and which order you can count on in each.
:::

## Folders, a journal and an index

Go back to the bank with its [paper folders](/concepts/event-sourcing). Three things in its archive help staff find a
sheet:

- **The folder.** One per application. The sheets inside are numbered in the order they were added.
- **The journal at the front desk.** Every sheet that enters the archive also gets a line in one thick book, in order
  of arrival, whichever folder it goes to.
- **The index boxes.** One box per kind of sheet. When a "credit checked" sheet is filed, a small card goes in the
  "credit checked" box: "see sheet 1 in Olivia's folder". The card is not a copy. It only says where to look.

KurrentDB, the database that holds the events, works the same way:

| In the archive | In KurrentDB | Used here by |
|---|---|---|
| Folder | The stream `loanRequest-<id>` | Every service, to append |
| Journal | The `$all` log | Underwriting, to read everything |
| Index box | `$et-LoanRequested`, `$et-CreditChecked` | Credit Check and Decision Engine, to read one kind of event |

## One stream per application

A [stream](https://docs.kurrent.io/server/v26.1/features/streams.html) is an ordered list of events with a name. This
sample names each one after the application:

```csharp
await client.AppendToStreamAsync(
    $"loanRequest-{request.Id:N}",
    StreamState.NoStream,
    [request.Serialize()],
    cancellationToken: ct);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

`:N` writes the id as 32 hexadecimal digits with no hyphens, so a stream is called something like
`loanRequest-0f8fad5bd9cb469fa16570867728950e`. The first append creates the stream. Nothing has to be set up before.

All the services must agree on this name. Credit Check builds it from the `Id` inside `LoanRequested`, Decision Engine
from the `Id` inside `CreditChecked`, and both must get the same text. With another format, such as the id with hyphens,
they would name a stream that doesn't exist, and KurrentDB would refuse the append.

::: details Why one stream per application and not one big stream
Order and conflicts are checked per stream. With one stream per application, two applications never get in each
other's way, and a check such as "nothing happened to this application since" is cheap.

One stream for all applications would make every checked append compete with every other one. One stream per event would lose
the order. The usual advice is one stream per thing that has a life of its own, and here that is the application.
:::

## Revisions: the number of a sheet

Each event in a stream has an **event number**, also called its **revision**. The first is 0, and each append adds
one. An application that a person decided ends like this:

| Revision | Event |
|---|---|
| 0 | `LoanRequested` |
| 1 | `CreditChecked` |
| 2 | `ManualApprovalRequired` |
| 3 | `LoanApproved` or `LoanDenied` |

The revision of the last event is the stream's version. A service can say "append this only if the stream is still at
revision 2", which is how the sample stops two underwriters from both deciding.
[Versions and conflicts](/concepts/concurrency) is about that check.

## The $all log: everything in order of arrival

KurrentDB writes every event of every stream into one log, called
[`$all`](https://docs.kurrent.io/server/v26.1/features/streams.html). An event has a **position** there. It is not a
neat 0, 1, 2 but a pair of large numbers, commit and prepare, that grow as the log grows.

Underwriting reads `$all`, because it needs all the applications and there is no list of them anywhere else. The log
also holds KurrentDB's own events, whose streams start with `$`, so the web app asks for streams that start with
`loanRequest-` only:

```csharp
await using var subscription = client.SubscribeToAll(start,
    filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
    cancellationToken: stoppingToken);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs)

KurrentDB applies this filter on the server, so the rest never crosses the network.

## Lists by event type: $et- streams and links

Credit Check only cares about `LoanRequested`, wherever it was stored. KurrentDB can keep a list per event type. A small
program inside the database, called a
[system projection](https://docs.kurrent.io/server/v26.1/features/projections/system.html), reads the log and adds an
entry to `$et-<event type>` for every event. This one is named `$by_event_type`.

```mermaid
flowchart TB
  A["loanRequest-aaa<br/>0 LoanRequested"] --> P["$by_event_type<br/>projection"]
  B["loanRequest-bbb<br/>0 LoanRequested<br/>1 CreditChecked"] --> P
  P --> L["$et-LoanRequested<br/>0: link to 0@loanRequest-aaa<br/>1: link to 0@loanRequest-bbb"]
  P --> C["$et-CreditChecked<br/>0: link to 1@loanRequest-bbb"]
```

The entries are **link events**. A link has the type `$>`, and its data is only an address, such as
`0@loanRequest-aaa`: event 0 of that stream. The real event stays where it is, once.

A reader can ask for the link itself or for the event it points to. Both workers want the event, so they create their
[subscriptions](/concepts/persistent-subscriptions) with `resolveLinkTos: true`. Without it they would receive the text
`0@loanRequest-aaa`, which holds no applicant and no amount.

::: details Two events in one: Event, Link and OriginalEvent
With links resolved, the client hands over a `ResolvedEvent` that holds both:

| Property | What it is | Its number |
|---|---|---|
| `Event` | The real event, such as `LoanRequested` | Its revision in `loanRequest-<id>` |
| `Link` | The link that led there | Its revision in `$et-LoanRequested` |
| `OriginalEvent` | The link if there is one, else the event | The number in the list you subscribed to |

Both workers use `resolvedEvent.Event.EventNumber` as the expected revision for their append, and that is the right
one. `OriginalEvent.EventNumber` would be the place in `$et-LoanRequested`. For the fifth application ever it would be 4
while the application's own stream is at 0, and the append would be refused.

Acknowledging works the other way round. `Ack(resolvedEvent)` sends the id of the `OriginalEvent`, because the
subscription tracks the links it handed out.
:::

::: details The projection must be running
System projections exist in every KurrentDB database but are stopped by default. The Aspire integration that starts the
container sets `KURRENTDB_RUN_PROJECTIONS=All` and `KURRENTDB_START_STANDARD_PROJECTIONS=true`, and
[`.kedgr/compose/kurrentdb.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/compose/kurrentdb.yml)
sets the same two. On a KurrentDB without them, `LoanRequested` is stored, `$et-LoanRequested` stays empty, and Credit
Check waits for ever with no error.

The projection works after the append, not as part of it. So a link appears a moment later than its event.

The same setting starts `$by_category`, which fills `$ce-loanRequest` with a link to every event of every stream whose
name starts with `loanRequest-`. This sample doesn't read it. It would also have worked for the web app, in place of
`$all` with a filter.
:::

::: details Newer KurrentDB versions have another way
Since version 25.1, KurrentDB has built-in
[secondary indexes](https://docs.kurrent.io/server/v26.1/features/indexes/secondary.html) by category and by event
type. They give the same lists without writing a link event for each event, and KurrentDB's documentation recommends
them over the two projections for new work. The sample uses the `$et-` streams, which still work.
:::

## Which order can you count on?

| Where you read | What order you get |
|---|---|
| One stream | The order of the appends, always |
| `$all` | The order of arrival across all streams, always |
| `$et-LoanRequested` | The same order as the log, but with a small delay |
| A persistent subscription | Usually that order, but not promised |

The last line matters. A [persistent subscription](/concepts/persistent-subscriptions) hands out events to one or more
workers and sends some again after a failure, so a later event can be handled first. This sample can live with it,
because Credit Check and Decision Engine only care about one event of one application at a time. Whether Olivia or Liam
gets a score first makes no difference to either of them.

Inside one application the order holds for another reason: each step reacts to the event before it. `CreditChecked` can't
exist before `LoanRequested`, because Credit Check writes it in answer to that event.

Don't use the clock for order. Every event has a `Timestamp`, but the program that wrote it filled it in, and clocks on
two machines differ. Use the revision inside a stream and the position across streams.

<div class="deeper">

**Go deeper:** [How an event is stored](/concepts/storing-events) opens one event, and
[Events and streams](/reference/events) lists every stream name in the sample.

</div>

## Learn more

- KurrentDB, [Event streams](https://docs.kurrent.io/server/v26.1/features/streams.html)
- KurrentDB, [System projections](https://docs.kurrent.io/server/v26.1/features/projections/system.html)
- KurrentDB, [Catch-up subscriptions and filters](https://docs.kurrent.io/clients/dotnet/v1.4/subscriptions.html)
