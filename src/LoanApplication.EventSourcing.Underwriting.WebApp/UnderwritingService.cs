using KurrentDB.Client;
using LoanApplication.EventSourcing.Shared;
using LoanApplication.EventSourcing.Shared.Events;
using LoanApplication.EventSourcing.Underwriting.WebApp.Applications;
using Microsoft.AspNetCore.SignalR;

namespace LoanApplication.EventSourcing.Underwriting.WebApp;

// Catch-up subscription to every loanRequest-* stream. Replays from the start on each run, so the
// read model is rebuilt from KurrentDB after a restart; no server-side group and no acks.
public class UnderwritingService(
    KurrentDBClient client,
    LoanApplicationStore store,
    IHubContext<UnderwritingHub> hub,
    ILogger<UnderwritingService> logger) : BackgroundService
{
    private const string StreamPrefix = "loanRequest-";

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var caughtUp = false;
        var start = FromAll.Start;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var subscription = client.SubscribeToAll(start,
                    filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
                    cancellationToken: stoppingToken);

                await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
                {
                    switch (message)
                    {
                        case StreamMessage.Event(var resolved):
                            start = FromAll.After(resolved.OriginalPosition!.Value);
                            LoanApplicationView? view;
                            try
                            {
                                view = store.Apply(resolved.Deserialize<IEvent>(), resolved.Event.EventNumber.ToUInt64());
                            }
                            catch (Exception exception)
                            {
                                logger.LogError(exception, "Skipping event {EventNumber} in '{StreamId}': the read model could not apply it.",
                                    resolved.Event.EventNumber, resolved.Event.EventStreamId);
                                continue;
                            }

                            // Before CaughtUp this is history being replayed, not news for open browsers.
                            if (view is not null && caughtUp)
                                await hub.Clients.All.SendAsync("ApplicationChanged",
                                    new ApplicationChanged(view, view.History[^1]), stoppingToken);
                            break;

                        case StreamMessage.CaughtUp:
                            if (!caughtUp)
                                logger.LogInformation("Read model caught up with {Count} applications.", store.GetAll().Count);
                            caughtUp = true;
                            store.MarkCaughtUp();
                            break;
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Subscription to '{StreamPrefix}*' dropped; resubscribing.", StreamPrefix);
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
        }
    }
}
