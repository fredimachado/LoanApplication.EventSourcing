# What to watch in production

::: tip In short
In this system a failure is mostly quiet. No page breaks, no error reaches the visitor, applications just stop moving.
So watch for work that waits: events a worker has not handled, parked events, and referrals that get old. The sample has
logs, traces and simple health checks, but no alerts, and its health checks miss the most important failure.
:::

## Counting folders, not lights

A manager who wants to know whether the credit desk works can look through the window: the light is on, someone is
sitting there. That says little. The person may be staring at an empty tray while folders pile up outside the door,
because the messenger stopped coming.

It is better to count. How many folders are waiting? How long has the oldest one waited? How many are in the problem
tray? These numbers show every kind of trouble, also the kind nobody thought of.

## What the sample has today

- **Logs, metrics and traces** go to the Aspire dashboard while you run it locally, set up by the shared
  [service defaults](/services/apphost). [Observability](/concepts/observability) explains the three.
- **Health checks.** The web app and the two workers answer on `/health`, which includes a check that KurrentDB can be
  read.
- **Nothing that calls a person.** Nobody hears about an error unless they look.

::: warning A healthy worker can be doing nothing
When KurrentDB restarts, both workers lose their subscription and do not subscribe again. `/health` only asks "can I read
from KurrentDB?", and soon the answer is yes again. The program is up, the check is green, and no application gets a
score. [What happens when a part fails](/operations/failures) describes this case.
:::

## The numbers that matter

| Watch | Why | Alert when |
|---|---|---|
| Connections per group | A worker that lost its subscription is not connected | It is 0 for a few minutes |
| Events waiting per group | The worker is stopped or too slow | It grows for several minutes |
| Parked events per group | Each one is an application that may be stuck | It is above 0 |
| Age of the oldest open referral | An applicant waits for a person | It passes the bank's own limit |
| Applications without a decision or a referral | The one number that covers every fault of the workers | Any is older than a few minutes |

The last row is the best one to start with. It does not care why an application stopped. A healthy system scores and
decides one within seconds, so an application that is still **Submitted** or **Credit checked** after five minutes is a
problem, whatever the cause.

## Where the numbers come from

### KurrentDB

KurrentDB publishes its own numbers at `/metrics`, in the format of [Prometheus](https://prometheus.io/), a common tool
that collects numbers over time. While the AppHost runs, that is `http://localhost:32113/metrics`. These are the useful
ones for the two groups:

| Metric | Says |
|---|---|
| `kurrentdb_persistent_sub_connections` | How many workers are connected |
| `kurrentdb_persistent_sub_parked_messages` | How many events are parked |
| `kurrentdb_persistent_sub_oldest_parked_message_seconds` | How long the oldest has been parked |
| `kurrentdb_persistent_sub_last_known_event_number` | The newest event in the stream |
| `kurrentdb_persistent_sub_checkpointed_event_number` | The position the group has saved |

With these, the first three rows of the table above need no new code.

::: details Deeper: why "waiting" is not simply newest minus saved
The difference between the last two metrics is the **lag**, how far a group is behind. But a group saves its position only
after at least 10 handled events. With little traffic, a lag of up to 9 is normal even when everything is done. So an
alert on lag needs a limit well above 10, or a look at whether it keeps growing. For a system as quiet as this one, the
age of the oldest unscored application is the clearer signal.
:::

### The web app

The web app has every application in memory, with its status and the time of its last event. It could publish the last
two rows of the table as metrics:

::: warning Not built
This sketch is not in the repository. A
[gauge](https://learn.microsoft.com/dotnet/core/diagnostics/metrics-instrumentation) is a metric that reports its current
value whenever someone asks.
:::

```csharp
public sealed class ApplicationMetrics
{
    public const string MeterName = "LoanApplication.Underwriting";

    public ApplicationMetrics(LoanApplicationStore store, IMeterFactory meters)
    {
        var meter = meters.Create(MeterName);
        meter.CreateObservableGauge("loan.referrals.oldest_age",
            () => OldestAge(store, ApplicationStatus.PendingManualReview), unit: "s");
        meter.CreateObservableGauge("loan.unfinished.oldest_age",
            () => OldestAge(store, ApplicationStatus.Submitted, ApplicationStatus.CreditChecked),
            unit: "s");
    }

    private static double OldestAge(LoanApplicationStore store,
        params ApplicationStatus[] statuses) =>
        store.GetAll()
            .Where(a => statuses.Contains(a.Status))
            .Select(a => (DateTimeOffset.UtcNow - a.LastUpdatedAt).TotalSeconds)
            .DefaultIfEmpty(0)
            .Max();
}
```

In the web app's `Program.cs`, you would register the class with `AddSingleton` and ask for it once after
`builder.Build()`, because the gauges exist only after the class has been created. This call sends them along with the
other metrics: `builder.Services.AddOpenTelemetry().WithMetrics(m => m.AddMeter(ApplicationMetrics.MeterName))`.

The numbers contain no names and no ids. Keep it that way: metrics are often stored
where many people can see them.

## Health checks that tell the truth

A **readiness** check answers "can this program do its job right now?", and a **liveness** check answers "is it stuck, so
that a restart would help?". For a worker, "I can read from KurrentDB" is not enough for either. The honest answer is "I
am subscribed".

That is easy to add. The worker remembers whether its subscription is active, sets it to false in `SubscriptionDropped`,
and a health check reports it. A platform that restarts unhealthy programs then repairs the worker without a person.
Better still, the worker [subscribes again by itself](/operations/failures), and the check covers the cases where that
does not work.

Do not let the liveness check depend on KurrentDB being up. If KurrentDB is down for ten minutes, restarting the web app
again and again does not help. It only throws away the list it could still have shown.

## Alerts people take seriously

An alert is a promise that someone has to act. If it rings for things that solve themselves, people stop looking, and
the important one gets lost. For each alert, write down what it means and what to do. For this system that would be
short:

- Parked events: follow [Parked events](/operations/parked-events).
- No connection, or applications stay **Submitted** or **Credit checked**: restart the worker, then find out why it lost
  its subscription.
- Old referral: tell the underwriting team, not the people who run the servers.

And watch the log, but do not alert on every line at the Error level. The workers log `Subscription Dropped` as an error
even when they are stopped on purpose.

## What this project would add first

1. An alert on `kurrentdb_persistent_sub_connections` and `kurrentdb_persistent_sub_parked_messages`. This needs no new
   code.
2. Workers that subscribe again, and a health check that knows whether they are subscribed.
3. The age of the oldest application without a decision or a referral, and of the oldest referral, as metrics.

## Learn more

- KurrentDB, [Metrics](https://docs.kurrent.io/server/v26.1/diagnostics/metrics.html)
- Microsoft, [Health checks in ASP.NET Core](https://learn.microsoft.com/aspnet/core/host-and-deploy/health-checks)
- Google SRE book, [Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
