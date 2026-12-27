using KurrentDB.Client;
using LoanApplication.EventSourcing.Shared;
using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.CreditCheck;

public class CreditCheckService(
    KurrentDBClient kurrentDBClient,
    KurrentDBPersistentSubscriptionsClient subscriptionsClient,
    ILogger<CreditCheckService> logger) : BackgroundService
{
    private readonly KurrentDBClient _kurrentDBClient = kurrentDBClient;
    private readonly KurrentDBPersistentSubscriptionsClient _subscriptionsClient = subscriptionsClient;
    private readonly ILogger<CreditCheckService> _logger = logger;

    private const string StreamName = "$et-LoanRequested";
    private const string GroupName = "credit-check";

    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        _subscriptionsClient.ConsumeAsync(StreamName, GroupName, CheckCreditScore, _logger, stoppingToken);

    private async Task CheckCreditScore(ResolvedEvent resolvedEvent, CancellationToken cancellationToken)
    {
        var @event = resolvedEvent.Deserialize<LoanRequested>();

        var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
        var creditChecked = new CreditChecked(@event.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);

        await _kurrentDBClient.AppendToStreamAsync(
            $"loanRequest-{@event.Id:N}",
            StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
            [creditChecked.Serialize()],
            cancellationToken: cancellationToken);

        _logger.LogInformation("Credit checked for '{EventId}' with score '{CreditScore}'.", creditChecked.Id, creditChecked.Score);
    }
}
