# Event sourcing

::: tip In short
Loan Application never stores "this application is approved". It stores what happened to the application, as a list of
events, and works out the status from that list. This is called event sourcing. This page explains the idea, compares
it with a table that is updated in place, and says what it costs and when to leave it alone.
:::

## The paper folder

Picture a bank that keeps every loan application in a paper folder. When Olivia Harper asks for a loan, a clerk opens a
folder and puts in the first sheet: "2 December, Olivia asked for $12,500". The credit department adds a sheet with the
score, 6. Another sheet says the score is not clear enough, so a person must decide. A day later an underwriter adds
the last one: "Approved by Jane, documents verified".

The bank has one rule. Staff only ever add a dated sheet. Nobody erases a sheet, replaces it or takes it out.

Nobody writes "status: approved" on the cover either. To know where the application stands, you read the sheets from
the first to the last.

[Event sourcing](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing) builds software this way. Each
sheet is an **event**, a fact about something that already happened. The folder is a **stream**, the ordered list of
events of one application. The events are the record of truth, and everything else is worked out from them. A bank
statement does the same: it lists the deposits and withdrawals, and the balance is what they add up to.

## A row or a list of events

Most programs keep one row per application and update it. After Jane's decision, the row could look like this:

| Applicant | Amount | Score | Status |
|---|---|---|---|
| Olivia Harper | 12,500 | 6 | Approved |

Each update wrote over what was there before. Here is the same application as events:

| Number | Event | What it says |
|---|---|---|
| 0 | `LoanRequested` | Olivia Harper asked for 12,500 |
| 1 | `CreditChecked` | The score is 6 |
| 2 | `ManualApprovalRequired` | A score of 6 needs a person |
| 3 | `LoanApproved` | Jane approved it: "Documents verified" |

Both can tell you the status. The difference shows when somebody asks something else:

| Question | The row | The events |
|---|---|---|
| Is it approved? | Yes | Yes, the last event says so |
| Did the rules or a person approve it? | Only if someone added a column for it | `LoanApproved` says `Manual`, and by whom |
| How long did it wait for a person? | Lost, unless someone planned for it | The time between events 2 and 3 |
| Was the status ever something else? | Lost | Read the list |

The row answers the questions its designer thought of. The events also answer the ones nobody had yet.

## The events in this sample

The whole sample runs on five events. Each one is a small C#
[record](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record), such as this one:

```csharp
public record CreditChecked(Guid Id, int Score, string NationalId, DateTimeOffset Timestamp) : IEvent;
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/CreditChecked.cs)

| Event | Written by | Means |
|---|---|---|
| `LoanRequested` | Automated Applicants, or Underwriting's "Simulate application" button | Someone asked for a loan |
| `CreditChecked` | Credit Check | The score is known |
| `LoanApproved` | Decision Engine or an underwriter | The answer is yes |
| `LoanDenied` | Decision Engine or an underwriter | The answer is no |
| `ManualApprovalRequired` | Decision Engine | The rules can't decide, a person must |

An event's name is in the past tense, because it already happened. You can disagree with it, but you can't undo it. You
can only add a later event. Nothing in this repository changes or deletes a stored event. With events, the
services only ever do two things: append them and read them.

The events live in [KurrentDB](https://docs.kurrent.io/), a database made for streams of events. It was called
EventStoreDB before.

## The current state is worked out

To find the state of one application, start with nothing and apply each event in order:

```mermaid
flowchart TB
  N(["Nothing yet"]) -- "LoanRequested" --> S["Submitted"]
  S -- "CreditChecked" --> C["Credit checked, score 6"]
  C -- "ManualApprovalRequired" --> P["Needs review"]
  P -- "LoanApproved" --> A["Approved by Jane"]
```

This is called **replaying** the events. In this sample only Underwriting, the web app, does it. Every time it starts,
it reads every event of every application and rebuilds its list in memory. Stop it, start it, and the same list comes
back, because the list was never the truth, only a result.
[Read models and projections](/concepts/read-models) shows the function that does it.

Credit Check and Decision Engine never replay anything. Each reacts to one event, and that event already holds what it
needs. Decision Engine reads the score from `CreditChecked` and doesn't look at the rest of the stream.

::: details If you know aggregates: why this sample has none
Many event-sourced systems load an [aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html): an object that
replays its own stream, checks a rule against the result, and produces new events. This sample skips that step.

- The two workers decide from the event in their hands. The expected revision they send with the append guarantees that
  nothing else happened to the application since that event. See [Versions and conflicts](/concepts/concurrency).
- The web app decides from its in-memory view, which is built from the same events, and protects the append the same
  way.

This works because the process is a short line with one step after another. When a rule needs several earlier events,
load the stream and replay it before you decide.
:::

## What you get

- **The history is the data.** The detail panel of an application lists its events. Nobody had to write a separate audit
  log, and it can't disagree with the data, because it is the data.
- **New views of old facts.** A new report can start from the first event ever stored, as if it had been there all
  along.
- **Something to react to.** A stored event is also a signal. The services here work together only by
  [reacting to each other's events](/concepts/event-driven-services).

## What it costs

- **You can't query streams like a table.** "Show me every application that waits for a person" needs a
  [read model](/concepts/read-models), a second shape of the data that you must build and keep up to date.
- **The read model lags.** It learns about an event a moment after the event was stored. See
  [Eventual consistency](/concepts/consistency).
- **Stored events are for ever.** Code written next year must still read the events of today. See
  [Changing events](/beyond/changing-events).
- **Personal data stays too.** `LoanRequested` holds a name, an address and a national ID, in a log that is made never
  to forget. See [Personal data in an event log](/beyond/personal-data).
- **People must learn it.** A new developer knows how to update a row. This way of working takes longer to pick up.

## When not to use it

Use a plain table when only the latest value matters: a user's settings, a product description, a list of branches. If
you only need to know who changed what, a table plus a history table is often enough.

Event sourcing earns its cost where people ask "how did it get like this?" and the answer matters. Loans, payments,
insurance claims and stock movements are typical. It is also a choice for one part of a system. The loan process can be
event-sourced while the list of branches next to it is a table.

::: details Event sourcing and event-driven are two different choices
**Event sourcing** is about storage: the events are how you keep your data. **Event-driven** is about communication:
programs react to events instead of calling each other. You can have either one without the other. A service can store
rows and still publish events, and a single program can be event-sourced with nobody listening.

This sample does both with the same events and the same database, which keeps it small.
[When to add a message broker](/beyond/message-brokers) explains why larger systems separate the two.
:::

<div class="deeper">

**Go deeper:** [Streams and event order](/concepts/streams) looks inside the folder, and
[How an event is stored](/concepts/storing-events) shows what one sheet holds.

</div>

## Learn more

- Martin Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)
- Microsoft, [Event Sourcing pattern](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing)
- KurrentDB, [Event streams](https://docs.kurrent.io/server/v26.1/features/streams.html)
