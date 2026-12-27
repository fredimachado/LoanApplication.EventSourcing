# How an event is stored

::: tip In short
A C# record becomes four things in KurrentDB: an id, a type name, the data as JSON, and a little metadata. This page
follows one `LoanRequested` into the database and back out again. It also shows what the stored type name ties the code
to, and how to pick a good name for an event.
:::

## The form behind each sheet

Every sheet in the bank's [paper folder](/concepts/event-sourcing) is a printed form with the same four parts:

- a **serial number**, different on every sheet;
- a **title** at the top, "Loan request" or "Credit check", so the archive knows what kind of sheet it is;
- the **body**, with the facts: who, how much, which score;
- a **note for the archive** in small print, such as which edition of the form was used. The applicant never reads it.

An event in KurrentDB has the same parts. When an event is stored, KurrentDB adds what only the archive can know: the
[stream](/concepts/streams) it is in, its number there, its position in the whole log and the time it was stored.

## Writing: from a record to EventData

Every service stores events through one method in the `Shared` project:

```csharp
public static EventData Serialize<T>(this T @event) where T : class, IEvent
{
    return new EventData(
        Uuid.NewUuid(),
        @event.GetType().Name,
        data: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(@event, @event.GetType())),
        metadata: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Dictionary<string, string>
            {
                { "EventClrTypeName", @event.GetType().AssemblyQualifiedName! }
            }))
    );
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs)

| Part | Value here | Who uses it |
|---|---|---|
| Event id | A new random id each time | KurrentDB, to recognize a repeated append |
| Type | The class name, `LoanRequested` | KurrentDB's `$et-LoanRequested` list |
| Data | The record as [JSON](https://developer.mozilla.org/docs/Learn_web_development/Core/Scripting/JSON) | The services |
| Metadata | The full .NET name of the class | `Deserialize`, to know which class to build |

The method calls `@event.GetType()` instead of using `T`. Decision Engine holds its decision in a variable of type
`IEvent`, which has no properties. Serializing by the declared type would store an empty object.

This is what the stored data looks like. The names keep the capital letters of the C# properties:

```json
{
  "Id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "Customer": {
    "FullName": "Olivia Harper",
    "NationalId": "3141592653",
    "Address": { "Street": "12 Wattle Street", "City": "Brisbane", "State": "Queensland" }
  },
  "LoanAmount": 12500,
  "Timestamp": "2026-12-02T09:00:00+00:00"
}
```

And the metadata:

```json
{
  "EventClrTypeName": "LoanApplication.EventSourcing.Shared.Events.LoanRequested, LoanApplication.EventSourcing.Shared, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null"
}
```

::: details Two more metadata fields you may see: $traceId and $spanId
The sample writes only `EventClrTypeName`. When tracing is on, the KurrentDB client adds `$traceId` and `$spanId` to the
metadata before it sends the event. A service that receives the event can then show it in the same trace.
[Observability](/concepts/observability) explains what that gives you.
:::

::: details A stored enum is a number
`JsonSerializer` writes an [enum](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/enum) as a
number unless you tell it otherwise, and `Serialize` doesn't. So `DecisionType.Automatic` is stored as `0` and
`DecisionType.Manual` as `1`.

The stored number has no memory of its name. Put a new value at the top of the enum, or change the order, and every old
decision changes its meaning without any error. New values must go at the end.

The web app's HTTP API and its live messages do use names, because `Program.cs` adds a `JsonStringEnumConverter` for
them. That setting doesn't touch what is stored.
:::

## Reading: from bytes back to a record

`Deserialize` does the reverse. It reads the class name from the metadata, finds that class, and lets the JSON
serializer build it:

```csharp
// Throws when the event cannot be read, so the caller decides whether to park or skip it.
public static T Deserialize<T>(this ResolvedEvent resolvedEvent) where T : class
{
    var eventClrTypeName = JsonDocument.Parse(resolvedEvent.Event.Metadata)
        .RootElement
        .GetProperty("EventClrTypeName")
        .GetString();

    return (T)JsonSerializer.Deserialize(
        Encoding.UTF8.GetString(resolvedEvent.Event.Data.Span),
        Type.GetType(eventClrTypeName!, throwOnError: true)!)!;
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs)

A lot can go wrong here: metadata that is missing, a class that no longer exists, JSON that doesn't fit, or an event of
another type than the caller asked for. Each of these throws an exception that says what the problem is. The method
doesn't catch it, because the right answer depends on who is asking:

| Service | When an event can't be read |
|---|---|
| Credit Check, Decision Engine | Logs an error and [parks](/concepts/delivery) the event, which sets it aside for a person |
| Underwriting | Logs an error and skips the event. The application's view stays as it was |

The two answers fit the two jobs. A worker that skipped an event would leave an application without a score and nobody
would know. The web app only shows data, and one odd event should not hide all the others.

In both cases the exception goes into the [log](/concepts/observability) with the event's number and its stream, so you
can see which event it was and why it failed.

## What the class name ties you to

`EventClrTypeName` is easy to use. Any event can be read with one line, and nobody has to keep a list of event types.
The price is that a name from your code is now written into every stored event, for ever:

- **Rename or move the class** and `Type.GetType` finds nothing. Reading any event stored under the old name then ends
  in an exception. The same goes for renaming the namespace or the project.
- **Other languages can't use it.** A Python service could read the type `LoanRequested`, but not the .NET name.
- **The reader trusts the data.** Whoever can write to KurrentDB chooses which .NET type the reader looks up and builds.

A rename also changes the event's type, because that is the class name too. New events would then go to another list,
such as `$et-LoanSubmitted`, and Credit Check, which listens to `$et-LoanRequested`, would hear nothing more.

The usual cure is a small table in the code, from a stored name that never changes to whatever the class is called
today. This is a sketch, not code from the repository:

```csharp
// Not in the repository.
private static readonly Dictionary<string, Type> EventTypes = new()
{
    ["LoanRequested"] = typeof(LoanRequested),
    ["CreditChecked"] = typeof(CreditChecked),
    // ...
};
```

KurrentDB's own documentation also
[advises against](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html) using a class name as the event
type, for the same reason. For a sample with five events and one repository, the short version is fine.
[Changing events](/beyond/changing-events) goes on from here.

## Naming events

A good event name says what happened, in the words of the people who do the work:

- **Use the past tense.** `LoanRequested`, not `RequestLoan`. The second is a command, something you want to happen, and
  a command can be refused. An event can't, because it is history.
- **Say why, not only what changed.** `LoanUpdated` would tell a reader nothing. `LoanDenied` with a `Reason` tells the
  whole story.
- **Name the fact, not the next step.** `CreditChecked` says a score exists. It doesn't say "now decide", because the
  writer should not care who listens.

`ManualApprovalRequired` is the borderline case. It sounds like a request, but the fact is real: the rules looked at the
score and concluded that a person must decide.

::: details Which facts belong inside the event?
Put in what was true at that moment and what a reader needs. `CreditChecked` holds the score, so Decision Engine can
work without a second read. `LoanApproved` holds who decided and why, because nobody could work that out later.

`CreditChecked` also copies the `NationalId` from `LoanRequested`. Nothing in the sample reads that copy. It is one more
place where personal data stays for ever, which [Personal data in an event log](/beyond/personal-data) discusses.
:::

<div class="deeper">

**Go deeper:** [Events and streams](/reference/events) lists every event with its fields, and
[Services that react to events](/concepts/event-driven-services) shows what happens after an event is stored.

</div>

## Learn more

- KurrentDB, [Appending events with the .NET client](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html)
- Microsoft, [JSON serialization in .NET](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/overview)
- Microsoft, [Assembly names](https://learn.microsoft.com/dotnet/standard/assembly/names)
