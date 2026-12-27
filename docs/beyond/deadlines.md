# Applications nobody decides

::: tip In short
A score of 5 or 6 sends an application to an underwriter, and there it waits. Nothing in the sample notices how long. It
could wait for a year. A real bank needs reminders, a time limit, and an event that says the limit was reached. This page
shows where such a timer could live and why the version check makes it safe.
:::

## The folder at the bottom of the pile

An underwriter goes on holiday with six folders on the desk. The credit desk did its part, the decision desk did its
part, and both consider the matter closed. The applicant hears nothing. No rule was broken, so no alarm rings.

Banks solve this with a habit. Every morning someone goes through the pile and looks at the dates. Three days old: a
reminder. Two weeks old: the file is closed or goes to somebody else, and a dated sheet says so.

## What happens today

When the Decision Engine writes `ManualApprovalRequired`, its work is done. The application gets the status **Needs
review**, and the only thing that can change it is a person clicking **Approve** or **Deny**.

The page helps a little. There is a **Needs review** filter with a count, and each row shows when the application last
changed. But the list puts the most recent changes first, so the application that has waited longest is at the bottom.

A program that only reacts to events cannot notice silence. Every worker here wakes up because something happened.
"Nothing happened for two weeks" is not an event, until someone writes one.

## Two kinds of stuck

| Stuck on | Meaning | Who should act |
|---|---|---|
| **Needs review** | A person has not decided | The business: remind, reassign, expire |
| **Submitted** or **Credit checked** | A program did not do its work | The people who run the system |

The second kind is a fault, not a slow decision. Letting it expire would punish the applicant for a stopped worker. It
belongs in the [alerts](/beyond/monitoring), and [What happens when a part fails](/operations/failures) says how to fix
it. The rest of this page is about the first kind.

## Remind first

The date of the referral is already stored, as the `Timestamp` of `ManualApprovalRequired`. So the first step needs no new
events. Sort the referrals by age, oldest first, and show how long each has waited.

The next step is a message, such as an e-mail to the team after three days. That one does need an event. Without a
record such as `ReminderSent`, the program does not know after a restart whether it already sent the message, and people
get it again every morning.

## Then expire

After the limit, the application gets one more event, for example `ReferralExpired`. Use a new event, not a
`LoanDenied`. Nobody looked at the application and found it wanting, and a year later the history should not claim that.
What the applicant is told, and whether the file goes to another underwriter first, is a question for the bank.

Do not compute expiry only on the screen, as "older than 14 days, so show it as expired". Then two programs could
disagree, the history would not say when it happened, and nothing could react to it.

## Where the timer lives

Something has to look at the clock. There are three usual places:

| Place | Good | Less good |
|---|---|---|
| A background task in the web app | It already has the list in memory | Runs only while the web app runs |
| A separate worker | One job, easy to understand | Needs its own way to find old referrals |
| A scheduler with stored timers | Exact times, survives everything | One more thing to install and run |

For this sample the first is enough. Nobody needs a two-week limit to be exact to the minute, and a timer that was
stopped for an hour simply finds the old referrals later.

::: warning Not built
This sketch is not in the repository, and neither is the event `ReferralExpired`.
[Add a new event](/contributing/add-an-event) shows every place a new event needs.
:::

```csharp
public sealed class ReferralDeadline(LoanApplicationStore store, KurrentDBClient client,
    ILogger<ReferralDeadline> logger) : BackgroundService
{
    private static readonly TimeSpan Limit = TimeSpan.FromDays(14);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await store.CaughtUp.WaitAsync(stoppingToken);
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(5));

        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            var now = DateTimeOffset.UtcNow;
            var overdue = store.GetAll().Where(a =>
                a.Status == ApplicationStatus.PendingManualReview && now - a.LastUpdatedAt > Limit);

            foreach (var application in overdue)
                await Expire(application, now, stoppingToken);
        }
    }

    private async Task Expire(LoanApplicationView application, DateTimeOffset now, CancellationToken ct)
    {
        try
        {
            await client.AppendToStreamAsync(
                $"loanRequest-{application.Id:N}",
                StreamState.StreamRevision(application.StreamRevision),
                [new ReferralExpired(application.Id, now).Serialize()],
                cancellationToken: ct);
        }
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            // Often someone decided first. Otherwise the next round tries again.
            logger.LogInformation(exception, "'{Id}' was not expired.", application.Id);
        }
    }
}
```

In the web app's `Program.cs`, `AddHostedService<ReferralDeadline>()` would start it.

The first line of `ExecuteAsync` matters. Until the web app has read all old events, its list is incomplete. An
application could look like an open referral although its decision is just a few events further on.

## The underwriter and the clock

What if Jane clicks **Approve** at the same moment the timer fires? Both append with the version they last saw, and
KurrentDB accepts only one. If Jane is first, the timer's write is refused and nothing is lost. If the timer is first,
Jane gets a `409` and sees that the referral has expired. There is never an application that is both.

The same check makes several copies of the web app harmless. Each copy has its own timer, and each may try. One write
succeeds and the others are refused. You do not need to choose one copy to be in charge.
[Versions and conflicts](/concepts/concurrency) explains the check.

::: details Deeper: why not put a delay on the message
Some message systems can deliver a message later, for example in 14 days. KurrentDB's subscriptions deliver events as
they come and have no such delay. Even where it exists, a delayed message has a weakness: it is a promise made two weeks
ago. When it arrives, the application may have been decided, reopened or decided again. So the receiver has to check the
current state anyway, and at that point a timer that looks at the current state is simpler.
:::

## What this project would add first

1. The age of each open referral on the page, and the oldest first in the **Needs review** filter.
2. A number for "age of the oldest referral", so that someone is told when it grows.
3. `ReferralExpired` and the timer above, once the bank has decided what expiry means.

## Learn more

- Microsoft, [Background tasks with hosted services](https://learn.microsoft.com/aspnet/core/fundamentals/host/hosted-services)
- Microsoft, [PeriodicTimer](https://learn.microsoft.com/dotnet/api/system.threading.periodictimer)
- NCafe, [Processes that never finish](https://fredimachado.github.io/NCafe/beyond/deadlines), the same question when
  several services are involved
