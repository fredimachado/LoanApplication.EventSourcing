using System.Collections.Concurrent;
using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

public sealed record ApplicationChanged(LoanApplicationView Application, ApplicationEvent Event);

public sealed class LoanApplicationStore
{
    private readonly ConcurrentDictionary<Guid, LoanApplicationView> _applications = new();
    private readonly TaskCompletionSource _caughtUp = new(TaskCreationOptions.RunContinuationsAsynchronously);

    // Completes once the subscription has replayed every existing event, so readers never see a partial snapshot.
    public Task CaughtUp => _caughtUp.Task;

    public void MarkCaughtUp() => _caughtUp.TrySetResult();

    // Only UnderwritingService calls this (single writer). Returns the updated view, or null if ignored.
    public LoanApplicationView? Apply(IEvent @event, ulong revision)
    {
        Guid? id = @event switch
        {
            LoanRequested e => e.Id,
            CreditChecked e => e.Id,
            ManualApprovalRequired e => e.Id,
            LoanApproved e => e.Id,
            LoanDenied e => e.Id,
            _ => null
        };
        if (id is not { } applicationId)
            return null;

        var current = _applications.GetValueOrDefault(applicationId);
        var updated = LoanApplicationProjection.Apply(current, @event, revision);
        if (updated is null || ReferenceEquals(updated, current))
            return null;

        _applications[applicationId] = updated;
        return updated;
    }

    public IReadOnlyList<LoanApplicationView> GetAll() =>
        [.. _applications.Values.OrderByDescending(a => a.LastUpdatedAt)];

    public LoanApplicationView? Get(Guid id) => _applications.GetValueOrDefault(id);
}
