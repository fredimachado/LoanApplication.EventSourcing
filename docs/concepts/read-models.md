# Read models and projections

::: tip In short
Events are good for recording and bad for browsing. So Underwriting, the web app, keeps a second copy of the facts,
shaped like the screen: one object per application, ready to show. This is a read model, and the function that builds it
from events is a projection. Here both live in memory and are built again at every start.
:::

## The whiteboard on the wall

The bank keeps every application in a [paper folder](/concepts/event-sourcing) full of dated sheets. That is the truth,
but it is no help when the manager asks "how many are waiting for us?". Nobody wants to open three hundred folders to
answer that.

So the underwriting desk has a whiteboard: one line per application, with the name, the amount, the score and where it
stands. When a new sheet goes into a folder, someone changes the line.

The board is handy, and it is not the truth. If someone wipes it by accident, nothing is lost. You take the folders and
write it again. If the board and a folder disagree, the folder is right.

In software the board is a **read model**, data arranged for reading. The rule "when a credit check comes in, write the
score on the line and change the status" is a **projection**.

## The projection: one event in, a new view out

The read model has one `LoanApplicationView` per application. The projection takes the view so far and one event, and
returns the next view:

```csharp
public static LoanApplicationView? Apply(LoanApplicationView? current, IEvent @event, ulong revision) =>
    (current, @event) switch
    {
        // ...
        (not null, CreditChecked e) =>
            Append(current, nameof(CreditChecked), revision, e.Timestamp, $"Credit score {e.Score}")
                with { CreditScore = e.Score, Status = ApplicationStatus.CreditChecked },
        (not null, ManualApprovalRequired e) =>
            Append(current, nameof(ManualApprovalRequired), revision, e.Timestamp, $"Manual review required: {e.Reason}")
                with { Status = ApplicationStatus.PendingManualReview, Reason = e.Reason },
        // ...
        _ => current
    };
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationProjection.cs)

Read each arm as a sentence: "if we know this application and its credit was checked, add a line to the history, set the
score and change the status". `Append` adds the history line and remembers the event's
[revision](/concepts/streams). The `with` part copies the record with a few values changed, so the old view stays as it
was.

Run it over all the events of one application, each time feeding in the last result, and you get the current view. This
is called a **fold**, or a reduce, and it is all that "replaying a stream" means.

| Event | Status after it |
|---|---|
| `LoanRequested` | `Submitted` |
| `CreditChecked` | `CreditChecked` |
| `ManualApprovalRequired` | `PendingManualReview`, shown as "Needs review" |
| `LoanApproved` | `Approved` |
| `LoanDenied` | `Denied` |

The function doesn't call a database, a clock or a network. The same events always give the same view, which is what
makes a rebuild safe. The time on each history line comes from the event, not from now.

::: details Events that don't fit
The last arm, `_ => current`, covers everything else. A `CreditChecked` for an application that nobody requested gives
`null`, and a second `LoanRequested` for one that exists changes nothing. There are two tests for the first case.

A projection must not argue with an event. The event is stored, it happened, and refusing it would only stop the board
from being updated. Checks belong before an event is written, as [Rules as plain functions](/concepts/business-rules)
shows.
:::

## The store: a dictionary in memory

`LoanApplicationStore` holds the views, by application id:

```csharp
var current = _applications.GetValueOrDefault(applicationId);
var updated = LoanApplicationProjection.Apply(current, @event, revision);
if (updated is null || ReferenceEquals(updated, current))
    return null;

_applications[applicationId] = updated;
return updated;
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationStore.cs)

It returns the new view when something changed, so the caller can send it to open browsers, and `null` when nothing did.

```mermaid
flowchart TB
  K[("KurrentDB<br/>the truth")] -- "every loanRequest- event" --> S["UnderwritingService"]
  S --> P["Projection<br/>view + event = new view"]
  P --> M["LoanApplicationStore<br/>in memory"]
  M -- "the list" --> A["GET /api/applications"]
  M -- "each change" --> B["Open browsers"]
```

The events come in through a [catch-up subscription](/concepts/catch-up-subscriptions). It starts at the first event ever
stored each time the web app starts, so the list is always built from nothing.

::: details Reading and writing at the same time
One background loop writes to the store, one event after another, while many HTTP requests read from it. Two things keep
that safe without a lock:

- `ConcurrentDictionary` lets readers and a writer work at the same time.
- A view is never changed after it is made. The writer builds a new one and swaps it in, so a reader gets the old view or
  the new one and never a half-changed one.

The read, the projection and the write are three separate steps. With two writers, one could overwrite the other's work.
The comment above `Apply` says why that can't happen here: "Only UnderwritingService calls this (single writer)".
:::

## Reading and writing take different paths

The web app has two paths that never share a model:

- **Writing** builds an event and appends it to KurrentDB. It never touches the list in memory.
- **Reading** looks at the list in memory. It never asks KurrentDB.

They meet only through the events. An underwriter's approval goes to KurrentDB, comes back through the subscription, goes
through the projection and then appears in the list. This split is called
[CQRS](https://martinfowler.com/bliki/CQRS.html), command query responsibility segregation: one model for changing things
and another for looking at them.

It costs a short delay between the two, which [Eventual consistency](/concepts/consistency) covers. In return, each side
is simple. The writing side cares about what is allowed. The reading side can have any shape a screen needs.

::: details The decision reads the read model, and that is safe here
Before a manual decision is stored, the code checks in memory whether the application still waits for a person. Strictly,
a write should not trust a read model, because it can be behind.

The append closes that gap. It carries the revision of the view the check was made on, and KurrentDB refuses it if the
stream has moved on. An old view can cost the underwriter a second try. It can't cause a second decision. See
[Versions and conflicts](/concepts/concurrency).
:::

## In memory or in a database?

| | In memory, as here | Stored in a database |
|---|---|---|
| After a restart | Replay every event | Go on from the saved place |
| Start time | Grows with the history | Stays short |
| Changing the shape | Change the code and restart | Rebuild the table, often next to the old one |
| Size limit | The memory of one machine | The disk |
| Queries | Whatever you write in C# | SQL, indexes, full-text search |
| Several copies of the app | Each holds its own list | All read the same one |

For this sample, memory is the better choice. There is no second database to run and no code to keep a bookmark and a
table in step. A new column on the screen is a change to one function, and a restart applies it to every application
ever made.

The limits are plain too. The list grows with every application and nothing removes the old ones, and each start reads
the whole history. `GET /api/applications` returns all of them in one answer, with no pages.
[More load](/beyond/scaling) shows when to store the read model instead, and how.

::: details One read model or many?
You can have as many as you have questions. A report on approvals per state would be a second projection with its own
subscription and its own shape. It would start from the first event, and neither the services nor the first read model
would notice.

This is the part of event sourcing that people often miss after going back to plain tables: you can decide today what you
want to know about last year.
:::

<div class="deeper">

**Go deeper:** [The list behind the page](/services/underwriting/read-model) goes through the store and the loop that
feeds it.

</div>

## Learn more

- Microsoft, [Materialized View pattern](https://learn.microsoft.com/azure/architecture/patterns/materialized-view)
- Martin Fowler, [CQRS](https://martinfowler.com/bliki/CQRS.html)
