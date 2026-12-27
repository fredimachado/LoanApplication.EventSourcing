# Personal data in an event log

::: tip In short
The sample stores a person's name, address and national ID in an event that is meant to stay for ever. Many laws give
people the right to have their data erased. Those two wishes collide. This page lists where the data ends up today,
shows three ways out, and explains why deleting a stream in KurrentDB is not the end of the work. It is not legal
advice.
:::

## The page you may not tear out

The bank promised itself that nobody ever removes a sheet from a folder. Then a letter arrives: "You denied my loan two
years ago. Please delete everything you have about me." The request may be justified. Now the rule that made the folders
so trustworthy is in the way.

A careful bank thinks about this **before** it writes the first folder. It keeps the personal sheet in a separate drawer
and writes only a number in the folder. When the letter comes, it empties the drawer. The folder still says that
application 4711 was denied with a score of 3, but nobody can tell any more who that was.

## Where the data is today

All the people in the sample are made up. With real ones, this would be the list:

| Where | What |
|---|---|
| `LoanRequested` | Full name, national ID, street, city, state, amount |
| `CreditChecked` | National ID once more, and the score |
| `LoanApproved`, `LoanDenied` | The underwriter's name and the reason, which is free text |
| Memory of the web app | Name, national ID, city, state, score, reason, the underwriter's name |
| Every open browser | The same, for **all** applications |
| Logs | Normally only ids and scores, but an error message may hold more |
| Error messages in [parked events](/operations/parked-events) | Normally none, but it depends on the error |

Logs are easy to forget on such a list. Automated Applicants writes only the id of an application:

```csharp
_logger.LogInformation("Appending event {EventId} to stream.", eventToAppend.Id);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs)

Passing the whole event would be just as short, and it would put the name, the address and the national ID into the log.
The event is a [record](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record), and .NET
writes a record as text with all its fields. Such a line is copied to wherever logs go, and logs are usually readable by
many more people than the database.

The copy in `CreditChecked` has no purpose either. Neither the Decision Engine nor the web app reads `NationalId` from
that event. A field that nobody reads is the cheapest one to leave out.

## What the law asks for, roughly

In the EU, [article 17 of the GDPR](https://gdpr-info.eu/art-17-gdpr/) gives people a right to erasure in several cases.
Brazil's LGPD and laws in other countries have similar rules. The right has limits. A bank often **must** keep records of
its credit decisions for years, and then it may refuse. But that duty ends some day, and it rarely covers every field.

So the real question is "how long do we need this, and what happens then?". Only the bank and its lawyers can answer it.
The software must be able to carry the answer out.

## Three ways out

### Keep it out of the events

Store personal data in an ordinary table, and put only its key in the event:

```csharp
public sealed record LoanRequested(Guid Id, Guid CustomerId, decimal LoanAmount,
    DateTimeOffset Timestamp) : IEvent;
```

This is an example, not code in the repository. To erase a person, delete one row. This is the simplest way to
understand and usually the best one.

It has a price. The events alone no longer tell the whole story, and the page needs both sources. There is also a second
store to back up. And if the customer moves, the old application shows the new address, unless you keep the address as it
was at the time.

### Encrypt it and throw away the key

With **crypto-shredding**, personal fields are encrypted before they are stored, with a separate key for each person. The
keys live in another store. To erase a person, delete their key. The events stay where they are, and the encrypted part
becomes noise, also in every backup.

The events stay complete, which is why people like this for event sourcing. In return, you have to run a key store
that must never lose a key by accident and must reliably forget one on purpose. Old backups of the **key store** have to
expire too. And whether deleting a key counts as erasing the data is a question
[people disagree about](https://verraes.net/2019/05/eventsourcing-patterns-throw-away-the-key/). Ask before you build on
it.

### Delete the stream

Here each application has a stream of its own, so deleting that stream removes one application and touches nothing else.
That is an advantage of small streams. If the bank may forget the whole application, this is a real option.

But deleting in KurrentDB takes more than one step.

## What deleting a stream really does

1. **Delete the stream.** Reading it now says that it does not exist. The data is still on the disk.
2. **Run a scavenge.** That is KurrentDB's cleanup, which rewrites its files without the deleted events. It does not run
   by itself unless you set it up, and in a cluster it has to run on every server.
3. **Think of the backups.** The old ones still have everything until they expire.

Between steps 1 and 2 something surprising happens in this sample. The web app does not read single streams. It reads the
log of **all** events, named `$all`, and filters it by the name `loanRequest-`. According to KurrentDB's documentation,
deleted events stay visible in `$all` until a scavenge has removed them. So after a restart, the web app would still list
the deleted application.

And after the scavenge, a web app that has not been restarted still has it in memory, because nothing told it to forget.

::: details Deeper: the links that stay behind
The streams `$et-LoanRequested` and `$et-CreditChecked`, which the workers read, contain links to the original events. When
the original is deleted, the link stays and points at nothing. It holds no personal data, only the stream's name and a
number.

If such a link reaches a worker, for example because an old event is delivered again, there is no event to read.
`Deserialize` throws, and the worker parks the link like any other event it cannot read. The log line then names the link,
for example `Failed to handle event 5 in '$et-LoanRequested'; parking it.` You can leave it parked. A replay would only
park it again.

KurrentDB can also shorten a stream instead of deleting it. The setting `$tb` (truncate before) hides all events before a
number, and `$maxAge` hides events after a time. Events in the middle of a stream cannot be removed. For this sample
that does not help much, since the personal data is in the first two events and everything after them builds on those.
There is also a licensed
[redaction tool](https://docs.kurrent.io/server/v26.1/operations/redaction.html) that blanks single events. KurrentDB
calls it a last resort.
:::

## The other copies

Whatever you choose, erasing has to reach everything that was copied: the web app's list, browser tabs, logs, traces,
exports, e-mails, and any system you [sent messages to](/beyond/message-brokers).

A clean way to do that is one more event. `CustomerErased` tells every reader to forget this person. The web app would
handle it like any other event and remove the name from its list. It contains only the id.

## What this project would add first

1. Remove `NationalId` from `CreditChecked`. Nothing reads it.
2. Send the national ID to the browser only when someone opens an application, and only to people who may see it. That
   needs the [sign-in](/beyond/security) first.
3. Move name, address and national ID to a table of their own, with a date on which each row can go.

## Learn more

- KurrentDB, [Deleting streams and events](https://docs.kurrent.io/server/v26.1/features/streams.html)
- KurrentDB, [Scavenging](https://docs.kurrent.io/server/v26.1/operations/scavenge.html)
- Mathias Verraes, [Crypto-shredding](https://verraes.net/2019/05/eventsourcing-patterns-throw-away-the-key/)
- NCafe, [Personal data in an event log](https://fredimachado.github.io/NCafe/beyond/personal-data), with more on the
  laws in the EU, Brazil and Australia
