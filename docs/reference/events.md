# Events and streams

::: tip In short
The five events of the sample, field by field, with the JSON that is stored for each. Then the streams they are stored
in, and the subscriptions that read them with all their settings. Use this page to look things up.
[How an event is stored](/concepts/storing-events) explains the ideas.
:::

## All events at a glance

| Event | Meaning | Written by | Read by |
|---|---|---|---|
| `LoanRequested` | Someone applied for a loan | Automated Applicants, Underwriting (**Simulate application**) | Credit Check, Underwriting |
| `CreditChecked` | The credit score is known | Credit Check | Decision Engine, Underwriting |
| `ManualApprovalRequired` | A person has to decide, a referral | Decision Engine | Underwriting |
| `LoanApproved` | The loan is approved | Decision Engine, Underwriting | Underwriting |
| `LoanDenied` | The loan is denied | Decision Engine, Underwriting | Underwriting |

The classes are in [`LoanApplication.EventSourcing.Shared/Events`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared/Events). Each is a C#
[record](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record) that implements `IEvent`, an
interface without members that marks a class as an event. No field has a default value.

## The order in a stream

An application's stream holds three or four events. The **revision** is an event's number in its stream, counted from 0.

| Revision | Decided automatically | Decided by an underwriter |
|---|---|---|
| 0 | `LoanRequested` | `LoanRequested` |
| 1 | `CreditChecked` | `CreditChecked` |
| 2 | `LoanApproved` or `LoanDenied` | `ManualApprovalRequired` |
| 3 | | `LoanApproved` or `LoanDenied` |

A stream with fewer events belongs to an application that is still on its way, or stuck. No event follows an approval or
a denial.

## What is stored for every event

[`EventStoreExtensions.Serialize`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs) fills in these parts:

| Part | Value |
|---|---|
| Event id | A new random [UUID](https://en.wikipedia.org/wiki/Universally_unique_identifier) on every call. It is not the application's id. |
| Event type | The class name, such as `LoanRequested` |
| Content type | `application/json`, the client's default |
| Data | The event as JSON, in UTF-8 |
| Metadata | A JSON object with the entry `EventClrTypeName` |

KurrentDB adds the stream name, the revision, the position in the global log and the time of the write.

### Metadata

```json
{
  "EventClrTypeName": "LoanApplication.EventSourcing.Shared.Events.LoanRequested, LoanApplication.EventSourcing.Shared, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null"
}
```

`EventClrTypeName` is the full .NET name of the class, with its assembly. `Deserialize` uses it, and nothing else, to
decide which class to create. The event type is not looked at. A renamed or moved class therefore makes old events
unreadable. [Changing events](/beyond/changing-events) says what to do about it.

When tracing is on, the KurrentDB client adds two more entries, `$traceId` and `$spanId`. With them, the
client can show the delivery of the event in the same [trace](/concepts/observability) as the write.

### Rules for the data

The data is written with the default settings of
[System.Text.Json](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/overview). That gives these
rules:

| .NET type | In the stored JSON | Example |
|---|---|---|
| Property names | As in C#, with a capital letter | `"LoanAmount"` |
| `Guid` | Text with hyphens | `"5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90"` |
| `decimal`, `int` | A number | `10000` |
| `DateTimeOffset` | Text in [ISO 8601](https://en.wikipedia.org/wiki/ISO_8601), in UTC | `"2026-12-27T05:48:09.1265029+00:00"` |
| `DecisionType` | A **number** | `0` for `Automatic`, `1` for `Manual` |
| `string` | Text, with some characters escaped | `"Liam O\u0027Connor"` |

When an event is read back, a field that the JSON lacks becomes `null`, `0` or the type's other empty value, without an
error. Extra fields are ignored. Names must match exactly, upper and lower case included. If the JSON is broken or the
class cannot be found, `Deserialize` throws an exception. The workers then park the event, and the web app skips it. Both
write an error to their log.

## LoanRequested

A new application. It is always the first event of its stream.

| Field | Type | Content |
|---|---|---|
| `Id` | `Guid` | The application's id. The stream name is made from it. |
| `Customer.FullName` | `string` | The applicant's name |
| `Customer.NationalId` | `string` | The applicant's national ID, ten digits in the sample's data |
| `Customer.Address.Street` | `string` | Street and number |
| `Customer.Address.City` | `string` | City |
| `Customer.Address.State` | `string` | State or territory |
| `LoanAmount` | `decimal` | The amount asked for. The page shows it as Australian dollars. |
| `Timestamp` | `DateTimeOffset` | When the program created the event |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "Customer": {
    "FullName": "Alice Spencer",
    "NationalId": "1234567890",
    "Address": {
      "Street": "123 Some Street",
      "City": "Some City",
      "State": "Queensland"
    }
  },
  "LoanAmount": 10000,
  "Timestamp": "2026-12-27T05:48:09.1265029+00:00"
}
```

The examples on this page are spread over several lines. In the store, each is one line without spaces.

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/LoanRequested.cs)

## CreditChecked

The score is known. Written once per application.

| Field | Type | Content |
|---|---|---|
| `Id` | `Guid` | The application's id |
| `Score` | `int` | 1 to 9, drawn at random. The class itself allows any number. |
| `NationalId` | `string` | Copied from `LoanRequested`. No program reads it from here. |
| `Timestamp` | `DateTimeOffset` | When Credit Check created the event |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "Score": 6,
  "NationalId": "1234567890",
  "Timestamp": "2026-12-27T05:48:09.4410217+00:00"
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/CreditChecked.cs)

## ManualApprovalRequired

The score is 5 or 6, and an underwriter has to decide.

| Field | Type | Content |
|---|---|---|
| `Id` | `Guid` | The application's id |
| `DecisionType` | `DecisionType` | Always `Automatic`, since a program made the referral |
| `Responsible` | `string` | Always `DECISION_ENGINE` |
| `Reason` | `string` | `Score of {score} requires manual approval.` |
| `Timestamp` | `DateTimeOffset` | When Decision Engine created the event |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "DecisionType": 0,
  "Responsible": "DECISION_ENGINE",
  "Reason": "Score of 6 requires manual approval.",
  "Timestamp": "2026-12-27T05:48:09.6035518+00:00"
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/ManualApprovalRequired.cs)

## LoanApproved

The application is approved, by the rule or by a person.

| Field | Type | From Decision Engine | From Underwriting |
|---|---|---|---|
| `Id` | `Guid` | The application's id | The application's id |
| `DecisionType` | `DecisionType` | `Automatic` | `Manual` |
| `Responsible` | `string` | `DECISION_ENGINE` | The name the underwriter typed |
| `Reason` | `string` | `Score of {score} is high enough.` | The reason the underwriter typed |
| `Timestamp` | `DateTimeOffset` | When the event was created | When the request was handled |

```json
{
  "Id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
  "DecisionType": 1,
  "Responsible": "Priya Shah",
  "Reason": "Stable income for ten years.",
  "Timestamp": "2026-12-27T05:51:33.0184406+00:00"
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/LoanApproved.cs)

## LoanDenied

The application is denied. It has the same fields as `LoanApproved`. The automatic reason is `Score of {score} is too low.`

```json
{
  "Id": "8a4b0e52-3c1f-4a86-b0d7-64e1f2a95d13",
  "DecisionType": 0,
  "Responsible": "DECISION_ENGINE",
  "Reason": "Score of 3 is too low.",
  "Timestamp": "2026-12-27T05:48:13.2297741+00:00"
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/LoanDenied.cs)

## The same data in the store and in the API

The web app sends JSON to the browser with other settings. If you compare the two, do not be surprised:

| | Stored event | HTTP API and hub |
|---|---|---|
| Property names | `DecisionType` | `decisionType` |
| Enum values | `1` | `"Manual"` |
| What it describes | One thing that happened | The application as it is now, with its history |

[HTTP API and hub](/reference/http-api) shows the second form.

## Streams

| Stream | What it holds | Written by |
|---|---|---|
| `loanRequest-{id}` | All events of one application. `{id}` is the id as 32 hexadecimal digits without hyphens. | The four programs |
| `$et-LoanRequested` | A link to every `LoanRequested` | KurrentDB |
| `$et-CreditChecked` | A link to every `CreditChecked` | KurrentDB |
| `$all` | Every event of every stream, in the order of writing | KurrentDB |
| `$persistentsubscription-{stream}::{group}-parked` | Links to the events a group has parked | KurrentDB |

The `$et-` streams come from KurrentDB's system projection
[`$by_event_type`](https://docs.kurrent.io/server/v26.1/features/projections/system.html#by-event-type). It makes one for
every event type, so `$et-LoanApproved` and others exist as well. Nothing in the sample reads them.
[Streams and event order](/concepts/streams) explains links.

### Expected revisions

Every append says in which state it expects the stream:

| Program | Event | Expected state |
|---|---|---|
| Automated Applicants | `LoanRequested` | `StreamState.Any`, no check |
| Underwriting, simulate | `LoanRequested` | `StreamState.NoStream`, the stream must not exist |
| Credit Check | `CreditChecked` | The revision of the `LoanRequested` it handles |
| Decision Engine | The three decisions | The revision of the `CreditChecked` it handles |
| Underwriting, decision | `LoanApproved`, `LoanDenied` | The revision in the web app's list |

[Versions and conflicts](/concepts/concurrency) explains what happens when the state is another one.

## Persistent subscription groups

| | Credit Check | Decision Engine |
|---|---|---|
| Stream | `$et-LoanRequested` | `$et-CreditChecked` |
| Group | `credit-check` | `decision-engine` |
| Created by | The program, each time it connects, if the group does not exist | The same |
| Parked stream | `$persistentsubscription-$et-LoanRequested::credit-check-parked` | `$persistentsubscription-$et-CreditChecked::decision-engine-parked` |

Both groups are created with
`new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start)`. The other settings keep the
defaults of the KurrentDB client 1.6.1:

| Setting | Value | Meaning |
|---|---|---|
| `ResolveLinkTos` | `true`, set by the code | Deliver the event behind a link and not the link |
| `StartFrom` | The start of the stream, set by the code | A new group also gets the events that were stored before its creation |
| `MessageTimeout` | 30 seconds | An event without an ack by then is delivered again |
| `MaxRetryCount` | 10 | After that many retries KurrentDB parks the event itself |
| `ConsumerStrategyName` | `RoundRobin` | Several subscribers take turns |
| `MaxSubscriberCount` | 0 | No limit |
| `LiveBufferSize` | 500 | Events kept in memory for a group that is up to date |
| `ReadBatchSize` | 20 | Events read at a time when the group is behind |
| `HistoryBufferSize` | 500 | Events kept in memory while the group is behind |
| `CheckPointAfter` | 2 seconds | How long KurrentDB waits before it saves the group's position |
| `CheckPointLowerBound` | 10 | At least this many events before it saves |
| `CheckPointUpperBound` | 1000 | At most this many before it must save |
| `ExtraStatistics` | `false` | No detailed latency figures |

When subscribing, the programs keep the client's buffer of 10. KurrentDB sends one program at most 10 events that have
not been acknowledged.

The settings are stored in KurrentDB with the group. Changing them in the code has no effect on a group that already
exists. [Persistent subscriptions](/concepts/persistent-subscriptions) explains the settings that matter here.

## The web app's catch-up subscription

| | |
|---|---|
| Reads | `$all`, filtered by KurrentDB to streams that begin with `loanRequest-` |
| Starts | At the first event, every time the program starts |
| After a drop | Continues after the last event it received, two seconds later |
| Remembers its position | In memory only |
| Ack, retry, parking | None |

[Catch-up subscriptions](/concepts/catch-up-subscriptions) explains this kind of subscription.
