using LoanApplication.EventSourcing.Shared.Events;
using LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Tests;

public class LoanApplicationStoreTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 2, 9, 0, 0, TimeSpan.Zero);

    private static LoanRequested Request(string id, string name, DateTimeOffset at) =>
        new(Guid.Parse(id), new(name, "N-" + name, new("1 Queen Street", "Brisbane", "QLD")), 10_000m, at);

    [Fact]
    public void Apply_routes_events_by_id_and_GetAll_orders_newest_first()
    {
        var store = new LoanApplicationStore();
        // The first-created application is updated last, so neither insertion nor submission order is the answer.
        var first = Request("11111111-0000-0000-0000-000000000001", "Alice", Start);
        var second = Request("22222222-0000-0000-0000-000000000002", "Bob", Start.AddMinutes(1));
        var third = Request("33333333-0000-0000-0000-000000000003", "Carol", Start.AddMinutes(2));

        store.Apply(first, 0);
        store.Apply(second, 0);
        store.Apply(third, 0);
        var updated = store.Apply(new CreditChecked(first.Id, 8, first.Customer.NationalId, Start.AddMinutes(3)), 1);

        Assert.Equal(ApplicationStatus.CreditChecked, updated?.Status);
        Assert.Equal(8, store.Get(first.Id)?.CreditScore);
        Assert.Equal(ApplicationStatus.Submitted, store.Get(second.Id)?.Status);
        Assert.Equal([first.Id, third.Id, second.Id], store.GetAll().Select(a => a.Id));
    }

    [Fact]
    public void Apply_ignores_unknown_application()
    {
        var store = new LoanApplicationStore();

        var result = store.Apply(new CreditChecked(Guid.NewGuid(), 8, "N-1", Start), 1);

        Assert.Null(result);
        Assert.Empty(store.GetAll());
    }

    [Fact]
    public void CaughtUp_completes_once_marked()
    {
        var store = new LoanApplicationStore();

        Assert.False(store.CaughtUp.IsCompleted);

        store.MarkCaughtUp();
        store.MarkCaughtUp();

        Assert.True(store.CaughtUp.IsCompletedSuccessfully);
    }
}
