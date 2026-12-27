using KurrentDB.Client;
using LoanApplication.EventSourcing.Shared;
using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.DecisionEngine;

public class DecisionEngineService(
    KurrentDBClient kurrentDBClient,
    KurrentDBPersistentSubscriptionsClient subscriptionsClient,
    ILogger<DecisionEngineService> logger) : BackgroundService
{
    private readonly KurrentDBClient _kurrentDBClient = kurrentDBClient;
    private readonly KurrentDBPersistentSubscriptionsClient _subscriptionsClient = subscriptionsClient;
    private readonly ILogger<DecisionEngineService> _logger = logger;

    private const string StreamName = "$et-CreditChecked";
    private const string GroupName = "decision-engine";

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        _subscriptionsClient.ConsumeAsync(StreamName, GroupName, DecideOnCreditScore, _logger, stoppingToken);

    private async Task DecideOnCreditScore(ResolvedEvent resolvedEvent, CancellationToken cancellationToken)
    {
        var @event = resolvedEvent.Deserialize<CreditChecked>();

        IEvent? decisionEvent = null;

        if (@event.Score >= 7)
        {
            decisionEvent = new LoanApproved(@event.Id, DecisionType.Automatic, "DECISION_ENGINE", $"Score of {@event.Score} is high enough.", DateTimeOffset.UtcNow);
        }
        else if (@event.Score >= 5)
        {
            decisionEvent = new ManualApprovalRequired(@event.Id, DecisionType.Automatic, "DECISION_ENGINE", $"Score of {@event.Score} requires manual approval.", DateTimeOffset.UtcNow);
        }
        else
        {
            decisionEvent = new LoanDenied(@event.Id, DecisionType.Automatic, "DECISION_ENGINE", $"Score of {@event.Score} is too low.", DateTimeOffset.UtcNow);
        }

        await _kurrentDBClient.AppendToStreamAsync(
            $"loanRequest-{@event.Id:N}",
            StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
            [decisionEvent.Serialize()],
            cancellationToken: cancellationToken);
    }
}
