using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

public enum ApplicationStatus
{
    Submitted,
    CreditChecked,
    PendingManualReview,
    Approved,
    Denied
}

public sealed record ApplicationEvent(string Type, ulong Revision, DateTimeOffset Timestamp, string Summary);

public sealed record LoanApplicationView(
    Guid Id,
    string ApplicantName,
    string NationalId,
    string City,
    string State,
    decimal LoanAmount,
    int? CreditScore,
    ApplicationStatus Status,
    DecisionType? DecisionType,
    string? DecidedBy,
    string? Reason,
    DateTimeOffset SubmittedAt,
    DateTimeOffset LastUpdatedAt,
    ulong StreamRevision,
    IReadOnlyList<ApplicationEvent> History);
