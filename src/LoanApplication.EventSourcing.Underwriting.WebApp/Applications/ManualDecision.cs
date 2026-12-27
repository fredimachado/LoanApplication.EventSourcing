using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

public enum DecisionOutcome
{
    Approve,
    Deny
}

public static class ManualDecision
{
    public static ManualDecisionResult Decide(LoanApplicationView? application, DecisionOutcome outcome,
        string? underwriter, string? reason, DateTimeOffset now)
    {
        if (application is null)
            return new ManualDecisionResult.NotFound();

        if (application.Status != ApplicationStatus.PendingManualReview)
            return new ManualDecisionResult.Conflict("This application is no longer waiting for manual review.");

        if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(reason))
            return new ManualDecisionResult.Invalid("Enter an underwriter name and a reason.");

        // JSON may carry any number for an enum, so 7 gets this far.
        if (!Enum.IsDefined(outcome))
            return new ManualDecisionResult.Invalid("Choose Approve or Deny.");

        var responsible = underwriter.Trim();
        var decisionReason = reason.Trim();
        IEvent decision = outcome switch
        {
            DecisionOutcome.Approve => new LoanApproved(application.Id, DecisionType.Manual, responsible, decisionReason, now),
            DecisionOutcome.Deny => new LoanDenied(application.Id, DecisionType.Manual, responsible, decisionReason, now),
            _ => throw new ArgumentOutOfRangeException(nameof(outcome), outcome, "Unknown decision outcome.")
        };

        return new ManualDecisionResult.Accepted(decision, application.StreamRevision);
    }
}

public abstract record ManualDecisionResult
{
    public sealed record Accepted(IEvent Event, ulong ExpectedRevision) : ManualDecisionResult;
    public sealed record NotFound : ManualDecisionResult;
    public sealed record Conflict(string Message) : ManualDecisionResult;
    public sealed record Invalid(string Message) : ManualDecisionResult;
}
