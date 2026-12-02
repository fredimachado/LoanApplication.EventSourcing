using KurrentDB.Client;
using LoanApplication.EventSourcing.Shared;
using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

public static class ApplicationEndpoints
{
    public sealed record DecisionRequest(DecisionOutcome? Decision, string? Underwriter, string? Reason);

    private static readonly TimeSpan CatchUpTimeout = TimeSpan.FromSeconds(10);

    public static IEndpointRouteBuilder MapApplicationEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/applications");

        api.MapGet("/", async (LoanApplicationStore store, CancellationToken ct) =>
            await WaitForCatchUp(store, ct) ?? Results.Ok(store.GetAll()));

        api.MapGet("/{id:guid}", async (Guid id, LoanApplicationStore store, CancellationToken ct) =>
            await WaitForCatchUp(store, ct)
                ?? (store.Get(id) is { } application ? Results.Ok(application) : Results.NotFound()));

        api.MapPost("/{id:guid}/decision", async (Guid id, DecisionRequest request, LoanApplicationStore store,
            KurrentDBClient client, CancellationToken ct) =>
        {
            if (await WaitForCatchUp(store, ct) is { } loading)
                return loading;

            if (request.Decision is not { } outcome)
                return Results.BadRequest(new { error = "Choose Approve or Deny." });

            switch (ManualDecision.Decide(store.Get(id), outcome, request.Underwriter, request.Reason, DateTimeOffset.UtcNow))
            {
                case ManualDecisionResult.NotFound:
                    return Results.NotFound();
                case ManualDecisionResult.Invalid invalid:
                    return Results.BadRequest(new { error = invalid.Message });
                case ManualDecisionResult.Conflict conflict:
                    return Results.Conflict(new { error = conflict.Message });
                case ManualDecisionResult.Accepted accepted:
                    try
                    {
                        await client.AppendToStreamAsync(
                            $"loanRequest-{id:N}",
                            StreamState.StreamRevision(accepted.ExpectedRevision),
                            [accepted.Event.Serialize()],
                            cancellationToken: ct);
                    }
                    catch (WrongExpectedVersionException)
                    {
                        return Results.Conflict(new { error = "This application changed while you were deciding. Refresh and try again." });
                    }
                    return Results.Accepted(value: new { id });
                default:
                    throw new InvalidOperationException("Unknown manual decision result.");
            }
        });

        api.MapPost("/simulate", async (KurrentDBClient client, CancellationToken ct) =>
        {
            var customer = SampleApplicants.All[Random.Shared.Next(SampleApplicants.All.Count)];
            var amount = Random.Shared.Next(10, 101) * 500m;
            var request = new LoanRequested(Guid.NewGuid(), customer, amount, DateTimeOffset.UtcNow);

            await client.AppendToStreamAsync(
                $"loanRequest-{request.Id:N}",
                StreamState.NoStream,
                [request.Serialize()],
                cancellationToken: ct);

            return Results.Accepted(value: new { id = request.Id });
        });

        return app;
    }

    // Null when the read model has replayed every existing event; a 503 result while it is still loading.
    private static async Task<IResult?> WaitForCatchUp(LoanApplicationStore store, CancellationToken ct)
    {
        try
        {
            await store.CaughtUp.WaitAsync(CatchUpTimeout, ct);
            return null;
        }
        catch (TimeoutException)
        {
            return Results.Json(new { error = "Read model is still loading" }, statusCode: StatusCodes.Status503ServiceUnavailable);
        }
    }
}
