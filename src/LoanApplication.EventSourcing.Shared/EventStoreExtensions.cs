using System.Text.Json;
using System.Text;
using LoanApplication.EventSourcing.Shared.Events;
using KurrentDB.Client;

namespace LoanApplication.EventSourcing.Shared;

public static class EventStoreExtensions
{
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
}
