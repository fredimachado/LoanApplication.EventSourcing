using Grpc.Core;
using KurrentDB.Client;
using Microsoft.Extensions.Logging;

namespace LoanApplication.EventSourcing.Shared;

public static class PersistentSubscriptionExtensions
{
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(2);

    // Hands each event of the group to the handler until the service stops, and subscribes again when the connection drops.
    public static async Task ConsumeAsync(
        this KurrentDBPersistentSubscriptionsClient client,
        string streamName,
        string groupName,
        Func<ResolvedEvent, CancellationToken, Task> handle,
        ILogger logger,
        CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await client.CreateGroupIfMissingAsync(streamName, groupName, logger, stoppingToken);

                await using var subscription = client.SubscribeToStream(streamName, groupName, cancellationToken: stoppingToken);

                await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
                {
                    switch (message)
                    {
                        case PersistentSubscriptionMessage.SubscriptionConfirmation(var subscriptionId):
                            logger.LogInformation(
                                "Subscribed to '{StreamName}' in group '{GroupName}' with subscription id '{SubscriptionId}'.",
                                streamName, groupName, subscriptionId);
                            break;

                        case PersistentSubscriptionMessage.Event(var resolvedEvent, _):
                            // Event is null when the link points to an event that was deleted.
                            var source = resolvedEvent.Event ?? resolvedEvent.OriginalEvent;
                            try
                            {
                                await handle(resolvedEvent, stoppingToken);
                                await subscription.Ack(resolvedEvent);

                                // Slows the sample down, so that you can follow the events on the screen.
                                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
                            }
                            catch (WrongExpectedVersionException)
                            {
                                // The answer to this event is already in the stream, so this is a second delivery.
                                logger.LogInformation("Event {EventNumber} in '{StreamId}' was already handled.",
                                    source.EventNumber, source.EventStreamId);
                                await subscription.Ack(resolvedEvent);
                            }
                            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
                            {
                                logger.LogError(exception, "Failed to handle event {EventNumber} in '{StreamId}'; parking it.",
                                    source.EventNumber, source.EventStreamId);
                                await subscription.Nack(PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
                            }

                            break;
                    }
                }

                logger.LogWarning("Subscription to '{StreamName}' in group '{GroupName}' ended; resubscribing.", streamName, groupName);
            }
            catch (Exception) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Subscription to '{StreamName}' in group '{GroupName}' dropped; resubscribing.", streamName, groupName);
            }

            await Task.Delay(RetryDelay, stoppingToken);
        }
    }

    private static async Task CreateGroupIfMissingAsync(
        this KurrentDBPersistentSubscriptionsClient client,
        string streamName,
        string groupName,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        try
        {
            await client.CreateToStreamAsync(
                streamName,
                groupName,
                // The default start is the end of the stream, which skips events stored before the group existed.
                new PersistentSubscriptionSettings(resolveLinkTos: true, startFrom: StreamPosition.Start),
                cancellationToken: cancellationToken);

            logger.LogInformation("Created group '{GroupName}' on '{StreamName}'.", groupName, streamName);
        }
        catch (RpcException exception) when (exception.StatusCode == StatusCode.AlreadyExists)
        {
        }
    }
}
