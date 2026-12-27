# Changing events

::: tip In short
Code changes all the time, but stored events stay as they were written. New code has to read old events for as long as
they exist. Adding a field is easy, renaming one loses data without an error, and renaming an event's class makes every
old event unreadable. On your machine you can [reset the data](/operations/reset) instead. A real bank cannot.
:::

## Old forms in the folder

The bank prints a new version of the loan form. It has a box for the currency that the old form did not have. Folders
from last year still hold the old form, and nobody will fill in the new box for them. So everyone who reads folders
must know both forms: "if there is no currency box, it was Australian dollars".

The bank could also rename a box, from "Credit score" to "Risk score". Then a clerk who was told to look for "Risk
score" finds nothing in an old folder, and may think the box was left empty.

Stored events behave the same way. The version of the form that was written is the version you get.

## What is stored

Each event is saved as two pieces of [JSON](https://www.json.org/), a text format for data. One is the event itself. The
other holds **metadata**, data about the event. The sample puts one thing there, the full name of the .NET class:

```csharp
return new EventData(
    Uuid.NewUuid(),
    @event.GetType().Name,
    data: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(@event, @event.GetType())),
    metadata: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Dictionary<string, string>
        {
            { "EventClrTypeName", @event.GetType().AssemblyQualifiedName! }
        }))
);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs)

So the class name is stored twice: the short name as the event's type, such as `CreditChecked`, and the full name with
its namespace and assembly in `EventClrTypeName`. Reading goes the other way. It looks up the class by the full name
and fills it from the JSON. If anything fails, it throws an exception. The worker then
[parks](/operations/parked-events) the event with the exception's message as the reason. The web app writes an error to
its log and skips the event.

## What each change does to old events

| Change | What happens with an old event | Verdict |
|---|---|---|
| Add a field | The new field is `null` or `0` | Fine, if the code expects that |
| Remove a field | The extra value in the JSON is ignored | Fine |
| Rename a field | The old value is ignored, the new field is `null` or `0` | Data lost, no error |
| Change a field's type | Reading fails when the old value does not fit | Unreadable |
| Rename or move the class | The class is not found | Unreadable |
| Reorder `DecisionType` | The same number means another value | Wrong, no error |

The quiet ones are the most dangerous. If someone renames `Score` to `CreditScore`, every old `CreditChecked` reads as a
score of `0`. After a restart, the web app shows 0 for every old application, and nothing in the log says why.

The last row comes from how .NET writes an enum, a fixed list of named values. Without other settings, JSON gets the
number: `0` for `Automatic`, `1` for `Manual`. The web app turns enums into words for the browser, but the events are
stored with the default settings.

::: details Deeper: make missing fields an error
The JSON reader in .NET treats the parameters of a record's constructor as optional. You can turn on
[`RespectRequiredConstructorParameters`](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/required-properties),
and then a missing value fails unless the parameter has a default. A renamed field then fails loudly on the first old
event instead of turning into `0`. The price is that every field you add later needs a default value.
:::

## Add a field

Say loans can now be in several currencies. Give the new field a type that can be empty, and put it last:

```csharp
public sealed record LoanRequested(Guid Id, LoanRequested.CustomerInformation Customer,
    decimal LoanAmount, DateTimeOffset Timestamp, string? Currency = null) : IEvent
{
    // ...
}
```

This is an example, not code in the repository. Then decide in one place what an empty value means, such as
`e.Currency ?? "AUD"` in the projection, the code that turns events into the list on the page. Do not guess when you do
not know. "Unknown" is an honest value.

## Rename a field or a class

For a field, keep the stored name and rename only the C# property. The attribute
[`[property: JsonPropertyName("Score")]`](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/customize-properties)
does that.

A class is harder in this sample, because its full name is in every stored event. Moving
`LoanApplication.EventSourcing.Shared.Events` to another namespace would make the whole history unreadable. The short
name matters too: KurrentDB builds the streams `$et-LoanRequested` and `$et-CreditChecked` from it, and the two workers
read those. If new events are called `CreditScored`, they go to `$et-CreditScored`, and the Decision Engine never hears
of them.

The usual way out is a list that connects a stored name to a class:

::: warning Not built
This sketch is not in the repository. It reads by the short type name, so classes can move and be renamed freely.
:::

```csharp
private static readonly Dictionary<string, Type> EventTypes = new()
{
    ["LoanRequested"] = typeof(LoanRequested),
    ["CreditChecked"] = typeof(CreditChecked),
    ["ManualApprovalRequired"] = typeof(ReferredToUnderwriter), // the class was renamed
    ["LoanApproved"] = typeof(LoanApproved),
    ["LoanDenied"] = typeof(LoanDenied)
};
```

`Serialize` would use the same list the other way round. The short name is already stored with every event, so old events
would work without a change.

## When the meaning changes

Sometimes a new field is not enough. Suppose the score changes from 1 to 9 to a scale of 0 to 1000. A `CreditChecked`
with a score of 8 now reads as terrible.

- **Upcasting** converts the old shape while reading. A small function takes an old event and returns the new one, for
  example 8 becomes 890. The rest of the code only knows the new shape. The stored event stays as it was.
- **A new event type**, such as `CreditCheckedV2`, keeps both forms apart. Every reader has to handle both for as long
  as old events exist. In this sample a new type also needs a new subscription in the Decision Engine.

Upcasting suits a change of shape. A new type suits a change of meaning.

What you do not do is edit the old events. KurrentDB does not let a program change a stored event, and the history would
no longer say what was true at the time. If an event is wrong, append another one that corrects it.

## A new kind of event

Adding an event type leaves old events alone, but it can confuse old programs. If a new program writes
`MoreInformationRequested` while an old web app is still running, the old one cannot find the class and skips the event.
Then it shows the application without it. It also keeps the older version number, so every decision on that application
is refused with `409`, "someone changed this", until the web app is updated and restarted.

So change the readers first and the writers second. [Add a new event](/contributing/add-an-event) goes through every
file for exactly this example.

## What this project would add first

1. The list from stored name to class, so that classes can move.
2. A test for each event with JSON copied from a real stored event. It fails as soon as a change breaks the old form.
3. Enums stored as words, before there is history worth keeping.
4. A line in the log when the web app reads an event it has no rule for. Today it is silent.

## Learn more

- Greg Young, [Versioning in an Event Sourced System](https://leanpub.com/esversioning), a book you can read online
- Microsoft, [How to customize property names with System.Text.Json](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/customize-properties)
- NCafe, [Changing events and messages](https://fredimachado.github.io/NCafe/beyond/changing-events),
  the same subject with messages between services
