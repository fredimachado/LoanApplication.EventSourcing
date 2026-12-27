using LoanApplication.EventSourcing.Shared.Events;
using LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Tests;

public class ManualDecisionTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 2, 9, 3, 0, TimeSpan.Zero);
    private static readonly LoanApplicationView Pending = new(
        Guid.Parse("ee2eebe5-ae49-436a-a836-85ca85a304a4"), "Alice Nguyen", "A123", "Brisbane", "QLD", 12_500m,
        5, ApplicationStatus.PendingManualReview, null, null, "Review score", Now.AddMinutes(-3), Now.AddMinutes(-1), 2, []);

    [Fact]
    public void Decide_pending_application_approve()
    {
        var result = ManualDecision.Decide(Pending, DecisionOutcome.Approve, "  Jane  ", "  Documents verified  ", Now);

        var accepted = Assert.IsType<ManualDecisionResult.Accepted>(result);
        Assert.Equal(new LoanApproved(Pending.Id, DecisionType.Manual, "Jane", "Documents verified", Now),
            Assert.IsType<LoanApproved>(accepted.Event));
        Assert.Equal(Pending.StreamRevision, accepted.ExpectedRevision);
    }

    [Fact]
    public void Decide_deny_builds_LoanDenied()
    {
        var result = ManualDecision.Decide(Pending, DecisionOutcome.Deny, "  Jane  ", "  Missing documents  ", Now);

        var accepted = Assert.IsType<ManualDecisionResult.Accepted>(result);
        Assert.Equal(new LoanDenied(Pending.Id, DecisionType.Manual, "Jane", "Missing documents", Now),
            Assert.IsType<LoanDenied>(accepted.Event));
        Assert.Equal(Pending.StreamRevision, accepted.ExpectedRevision);
    }

    [Fact]
    public void Decide_already_decided_is_conflict()
    {
        var approved = Pending with { Status = ApplicationStatus.Approved };

        var result = ManualDecision.Decide(approved, DecisionOutcome.Approve, "Jane", "Documents verified", Now);

        Assert.IsType<ManualDecisionResult.Conflict>(result);
    }

    [Fact]
    public void Decide_blank_underwriter_is_invalid()
    {
        var result = ManualDecision.Decide(Pending, DecisionOutcome.Approve, "  ", "Documents verified", Now);

        Assert.IsType<ManualDecisionResult.Invalid>(result);
    }

    [Fact]
    public void Decide_unknown_outcome_is_invalid()
    {
        var result = ManualDecision.Decide(Pending, (DecisionOutcome)7, "Jane", "Documents verified", Now);

        Assert.IsType<ManualDecisionResult.Invalid>(result);
    }

    [Fact]
    public void Decide_missing_application_is_not_found()
    {
        var result = ManualDecision.Decide(null, DecisionOutcome.Approve, "Jane", "Documents verified", Now);

        Assert.IsType<ManualDecisionResult.NotFound>(result);
    }
}
