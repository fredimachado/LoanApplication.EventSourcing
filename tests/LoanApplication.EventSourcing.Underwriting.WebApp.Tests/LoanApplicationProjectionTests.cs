using System.Globalization;
using LoanApplication.EventSourcing.Shared.Events;
using LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Tests;

public class LoanApplicationProjectionTests
{
    private static readonly LoanRequested Request = new(
        Guid.Parse("ee2eebe5-ae49-436a-a836-85ca85a304a4"),
        new("Alice Nguyen", "A123", new("1 Queen Street", "Brisbane", "QLD")),
        12_500m,
        new DateTimeOffset(2026, 12, 2, 9, 0, 0, TimeSpan.Zero));

    [Fact]
    public void LoanRequested_creates_submitted_view()
    {
        var previousCulture = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("fr-FR");
            var view = Assert.IsType<LoanApplicationView>(LoanApplicationProjection.Apply(null, Request, 0));

            Assert.Equal(ApplicationStatus.Submitted, view.Status);
            Assert.Equal(Request.Id, view.Id);
            Assert.Equal("Alice Nguyen", view.ApplicantName);
            Assert.Equal("A123", view.NationalId);
            Assert.Equal("Brisbane", view.City);
            Assert.Equal("QLD", view.State);
            Assert.Equal(12_500m, view.LoanAmount);
            Assert.Null(view.CreditScore);
            Assert.Null(view.DecisionType);
            Assert.Null(view.DecidedBy);
            Assert.Null(view.Reason);
            Assert.Equal(Request.Timestamp, view.SubmittedAt);
            Assert.Equal(Request.Timestamp, view.LastUpdatedAt);
            Assert.Equal(0UL, view.StreamRevision);
            Assert.Equal(new ApplicationEvent(nameof(LoanRequested), 0, Request.Timestamp,
                "Alice Nguyen requested $12,500"), Assert.Single(view.History));
        }
        finally
        {
            CultureInfo.CurrentCulture = previousCulture;
        }
    }

    [Fact]
    public void Full_auto_approval_flow()
    {
        var checkedView = ApplyCreditCheck(8);
        var timestamp = Request.Timestamp.AddMinutes(2);
        var approval = new LoanApproved(Request.Id, DecisionType.Automatic, "DECISION_ENGINE", "High score", timestamp);

        var view = Assert.IsType<LoanApplicationView>(LoanApplicationProjection.Apply(checkedView, approval, 2));

        Assert.Equal(ApplicationStatus.Approved, view.Status);
        Assert.Equal(8, view.CreditScore);
        Assert.Equal(DecisionType.Automatic, view.DecisionType);
        Assert.Equal("DECISION_ENGINE", view.DecidedBy);
        Assert.Equal("High score", view.Reason);
        Assert.Equal(2UL, view.StreamRevision);
        Assert.Equal(Request.Timestamp, view.SubmittedAt);
        Assert.Equal(timestamp, view.LastUpdatedAt);
        Assert.Collection(view.History,
            entry => Assert.Equal((nameof(LoanRequested), 0UL, Request.Timestamp), (entry.Type, entry.Revision, entry.Timestamp)),
            entry => Assert.Equal(new ApplicationEvent(nameof(CreditChecked), 1, Request.Timestamp.AddMinutes(1),
                "Credit score 8"), entry),
            entry => Assert.Equal((nameof(LoanApproved), 2UL, timestamp), (entry.Type, entry.Revision, entry.Timestamp)));
        Assert.Equal(2, checkedView.History.Count);
    }

    [Fact]
    public void Auto_denial_flow()
    {
        var denial = new LoanDenied(Request.Id, DecisionType.Automatic, "DECISION_ENGINE", "Low score",
            Request.Timestamp.AddMinutes(2));

        var view = Assert.IsType<LoanApplicationView>(LoanApplicationProjection.Apply(ApplyCreditCheck(2), denial, 2));

        Assert.Equal(ApplicationStatus.Denied, view.Status);
        Assert.Equal(DecisionType.Automatic, view.DecisionType);
        Assert.Equal("DECISION_ENGINE", view.DecidedBy);
        Assert.Equal("Low score", view.Reason);
    }

    [Fact]
    public void Manual_review_then_manual_approval()
    {
        var referral = new ManualApprovalRequired(Request.Id, DecisionType.Automatic, "DECISION_ENGINE", "Review score",
            Request.Timestamp.AddMinutes(2));
        var pending = Assert.IsType<LoanApplicationView>(LoanApplicationProjection.Apply(ApplyCreditCheck(5), referral, 2));

        Assert.Equal(ApplicationStatus.PendingManualReview, pending.Status);
        Assert.Equal("Review score", pending.Reason);
        Assert.Null(pending.DecisionType);

        var approval = new LoanApproved(Request.Id, DecisionType.Manual, "Jane", "Documents verified",
            Request.Timestamp.AddMinutes(3));
        var view = Assert.IsType<LoanApplicationView>(LoanApplicationProjection.Apply(pending, approval, 3));

        Assert.Equal(ApplicationStatus.Approved, view.Status);
        Assert.Equal(DecisionType.Manual, view.DecisionType);
        Assert.Equal("Jane", view.DecidedBy);
        Assert.Equal("Documents verified", view.Reason);
    }

    [Fact]
    public void Event_without_LoanRequested_is_ignored()
    {
        var creditCheck = new CreditChecked(Request.Id, 8, Request.Customer.NationalId, Request.Timestamp.AddMinutes(1));

        Assert.Null(LoanApplicationProjection.Apply(null, creditCheck, 1));
    }

    private static LoanApplicationView ApplyCreditCheck(int score)
    {
        var submitted = LoanApplicationProjection.Apply(null, Request, 0);
        var creditCheck = new CreditChecked(Request.Id, score, Request.Customer.NationalId, Request.Timestamp.AddMinutes(1));
        var view = Assert.IsType<LoanApplicationView>(LoanApplicationProjection.Apply(submitted, creditCheck, 1));
        Assert.Equal(ApplicationStatus.CreditChecked, view.Status);
        return view;
    }
}
