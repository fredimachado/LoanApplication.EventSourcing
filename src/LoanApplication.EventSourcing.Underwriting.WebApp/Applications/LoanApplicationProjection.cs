using System.Globalization;
using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

public static class LoanApplicationProjection
{
    private static readonly CultureInfo AustralianCulture = CultureInfo.GetCultureInfo("en-AU");

    public static LoanApplicationView? Apply(LoanApplicationView? current, IEvent @event, ulong revision) =>
        (current, @event) switch
        {
            (null, LoanRequested e) => new LoanApplicationView(
                e.Id, e.Customer.FullName, e.Customer.NationalId, e.Customer.Address.City, e.Customer.Address.State,
                e.LoanAmount, null, ApplicationStatus.Submitted, null, null, null, e.Timestamp, e.Timestamp, revision,
                [new(nameof(LoanRequested), revision, e.Timestamp,
                    string.Create(AustralianCulture, $"{e.Customer.FullName} requested {e.LoanAmount:C0}"))]),
            (not null, CreditChecked e) =>
                Append(current, nameof(CreditChecked), revision, e.Timestamp, $"Credit score {e.Score}")
                    with { CreditScore = e.Score, Status = ApplicationStatus.CreditChecked },
            (not null, ManualApprovalRequired e) =>
                Append(current, nameof(ManualApprovalRequired), revision, e.Timestamp, $"Manual review required: {e.Reason}")
                    with { Status = ApplicationStatus.PendingManualReview, Reason = e.Reason },
            (not null, LoanApproved e) =>
                Append(current, nameof(LoanApproved), revision, e.Timestamp, $"Approved: {e.Reason}")
                    with { Status = ApplicationStatus.Approved, DecisionType = e.DecisionType, DecidedBy = e.Responsible, Reason = e.Reason },
            (not null, LoanDenied e) =>
                Append(current, nameof(LoanDenied), revision, e.Timestamp, $"Denied: {e.Reason}")
                    with { Status = ApplicationStatus.Denied, DecisionType = e.DecisionType, DecidedBy = e.Responsible, Reason = e.Reason },
            _ => current
        };

    private static LoanApplicationView Append(LoanApplicationView current, string type, ulong revision,
        DateTimeOffset timestamp, string summary) =>
        current with
        {
            StreamRevision = revision,
            LastUpdatedAt = timestamp,
            History = [.. current.History, new(type, revision, timestamp, summary)]
        };
}
