using System.Text;
using KurrentDB.Client;
using LoanApplication.EventSourcing.Shared;
using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Tests;

public class EventStoreExtensionsTests
{
    private static readonly CreditChecked Event = new(Guid.NewGuid(), 6, "A123", new(2026, 12, 2, 9, 3, 0, TimeSpan.Zero));

    [Fact]
    public void Deserialize_reads_what_Serialize_wrote()
    {
        var data = Event.Serialize();

        Assert.Equal(Event, Stored(data.Data, data.Metadata).Deserialize<IEvent>());
    }

    [Fact]
    public void Deserialize_throws_for_an_unknown_class()
    {
        var metadata = Encoding.UTF8.GetBytes("""{"EventClrTypeName":"Some.Renamed.Event, Some.Assembly"}""");

        Assert.ThrowsAny<Exception>(() => Stored(Event.Serialize().Data, metadata).Deserialize<IEvent>());
    }

    [Fact]
    public void Deserialize_throws_for_another_event_type()
    {
        var data = Event.Serialize();

        Assert.Throws<InvalidCastException>(() => Stored(data.Data, data.Metadata).Deserialize<LoanRequested>());
    }

    private static ResolvedEvent Stored(ReadOnlyMemory<byte> data, ReadOnlyMemory<byte> metadata) =>
        new(new EventRecord("loanRequest-1", Uuid.NewUuid(), StreamPosition.Start, Position.Start,
            new Dictionary<string, string>
            {
                ["type"] = nameof(CreditChecked),
                ["created"] = "0",
                ["content-type"] = "application/json"
            }, data, metadata), null, null);
}
