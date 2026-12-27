# Rules as plain functions

::: tip In short
The two places in Underwriting that hold rules, "may this decision be made?" and "what does the application look like
now?", are plain functions. Values go in, a value comes out, and nothing else happens. This page shows why that makes
them easy to read and to test, what the result types are for, and where the outside world comes in.
:::

## A rule card on the counter

At the underwriting desk lies a printed card: "Only decide applications that wait for a person. A decision needs a name
and a reason." Anyone can take the card, look at a folder and say yes or no. You need no computer, no archive and no
telephone for that. You can also practice with made-up folders, and nothing in the real archive changes.

Carrying the sheet to the archive is a different job. It can go wrong in ways the card knows nothing about: the archive is
closed, or somebody else was faster.

Good code keeps the card and the carrying apart.

## The rule for a manual decision

This is the card in C#:

```csharp
public static ManualDecisionResult Decide(LoanApplicationView? application, DecisionOutcome outcome,
    string? underwriter, string? reason, DateTimeOffset now)
{
    if (application is null)
        return new ManualDecisionResult.NotFound();

    if (application.Status != ApplicationStatus.PendingManualReview)
        return new ManualDecisionResult.Conflict("This application is no longer waiting for manual review.");

    if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(reason))
        return new ManualDecisionResult.Invalid("Enter an underwriter name and a reason.");

    // JSON may carry any number for an enum, so 7 gets this far.
    if (!Enum.IsDefined(outcome))
        return new ManualDecisionResult.Invalid("Choose Approve or Deny.");

    // ... build LoanApproved or LoanDenied
    return new ManualDecisionResult.Accepted(decision, application.StreamRevision);
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs)

Look at what is missing. There is no `await`, no database client, no logger and no HTTP. Everything it needs comes in
through the parameters, and everything it has to say goes out through the return value. It doesn't store the event. It
returns the event that should be stored.

Such a function is called a **pure function**: the same input always gives the same output, and calling it changes
nothing else.

## Two halves: decide and do

```mermaid
flowchart TB
  A["Endpoint: read the application<br/>from the list"] --> B["ManualDecision.Decide<br/>pure function"]
  B -- "Accepted, with the event" --> C["Endpoint: append<br/>to KurrentDB"]
  B -- "NotFound, Conflict<br/>or Invalid" --> D["Endpoint: answer<br/>404, 409 or 400"]
  C -- "stored" --> E["202"]
  C -- "refused" --> F["409"]
```

The endpoint does everything that touches the outside: it fetches the application, reads the clock, calls the rule,
appends the event and picks the status code. The rule sits in the middle and touches nothing. This arrangement is often
called a "functional core" with an "imperative shell" around it.

## The answer is a value

`Decide` can end in four ways, and each is a type of its own:

```csharp
public abstract record ManualDecisionResult
{
    public sealed record Accepted(IEvent Event, ulong ExpectedRevision) : ManualDecisionResult;
    public sealed record NotFound : ManualDecisionResult;
    public sealed record Conflict(string Message) : ManualDecisionResult;
    public sealed record Invalid(string Message) : ManualDecisionResult;
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs)

The return type in the method's first line already tells you that it can say no. Each answer carries just what it needs: `Accepted` has
the event and the [revision](/concepts/concurrency) it was decided on, `Conflict` has a message, `NotFound` has nothing.
Only an accepted decision has an event, so a caller can't append one by mistake after a "no".

The endpoint turns each type into an HTTP answer with a `switch`. The rule itself knows nothing about status codes.
[HTTP APIs](/concepts/http-apis) shows that half.

::: details Why not throw an exception?
An underwriter who forgets the reason is a normal event of the day. An exception says "something is broken here", and it
jumps past all the code between the `throw` and the `catch`. From the outside you can't see that a method throws, so
callers forget to handle it.

The rule of thumb in this code: an answer that the user can cause is a value, and a mistake in the program is an
exception. `Decide` has both.

The JSON setting for enums accepts numbers as well as names, so a request can carry `"decision": 7`. That is a mistake
of the user, and `Enum.IsDefined` turns it into the value `Invalid`. Further down, the `switch` that builds the event
knows only Approve and Deny, and throws an `ArgumentOutOfRangeException` for anything else. Nothing reaches that line
today. It would fire if someone added a third outcome to the enum and forgot the event for it.
:::

## The time comes in from outside

`Decide` has a parameter `now`, and it is easy to overlook why. If the function read `DateTimeOffset.UtcNow` itself, it
would give another result on every call, and a test could only check that the time is "about right".

The endpoint passes the real time. A test passes any time it likes:

```csharp
private static readonly DateTimeOffset Now = new(2026, 12, 2, 9, 3, 0, TimeSpan.Zero);
```

The same holds for the [projection](/concepts/read-models), which takes the time of each history line from the event. Built
today or next year, the view says the same.

## Tests without anything around them

Because the rule needs nothing, a test needs nothing either:

```csharp
[Fact]
public void Decide_blank_underwriter_is_invalid()
{
    var result = ManualDecision.Decide(Pending, DecisionOutcome.Approve, "  ", "Documents verified", Now);

    Assert.IsType<ManualDecisionResult.Invalid>(result);
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs)

`Pending` is an ordinary object in the test class: an application with a score of 5 that waits for review. No KurrentDB
runs, no web server starts, and nothing has to be faked. The five tests of `ManualDecision` cover both decisions and all
three ways to say no.

The projection is tested the same way. Give it a view and an event, and compare the view that comes back.

::: details What these tests don't tell you
They show that the rule is right. They don't show that the endpoint calls it, that the event can be stored and read back,
or that KurrentDB refuses the second decision. Nothing in the repository tests those parts today. They need a test with a
real KurrentDB, which is slower to run, so you would write fewer of them. [Run the checks](/contributing/checks) lists what
is covered and what isn't.
:::

## Where the sample doesn't do this

The most important rule of the sample, which score leads to which answer, isn't a function of its own. It sits inside the
Decision Engine method that also appends, acknowledges and waits:

```csharp
if (@event.Score >= 7)
{
    decisionEvent = new LoanApproved(@event.Id, DecisionType.Automatic, "DECISION_ENGINE", $"Score of {@event.Score} is high enough.", DateTimeOffset.UtcNow);
}
else if (@event.Score >= 5)
{
    // ... ManualApprovalRequired
}
else
{
    // ... LoanDenied
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/DecisionEngineService.cs)

It is short and easy to read. But a test for "5 needs a person, 7 is approved" would need a subscription and a KurrentDB
client, so there is no such test. A function that takes the `CreditChecked` event and the time, and returns the decision
event, would look like `ManualDecision.Decide` and could be tested in a few lines.

The same numbers also appear in the web app, in the colors and texts of both pages. If you change them in Decision
Engine, change them there too. [Decision Engine](/services/decision-engine) goes through the rules.

::: details When pure functions are not enough
Some rules need to ask someone else, such as "is this person already a customer?". Then split the work in three: fetch the
answer first, pass it to the pure function, and act on the result. This works as long as you know beforehand what to
fetch.

If a rule must decide halfway what to ask next, you can have several pure steps with calls in between. The parts that
decide stay small and testable, and the parts that call stay simple.
:::

<div class="deeper">

**Go deeper:** [Manual decisions](/services/underwriting/manual-decision) follows a decision through both halves.

</div>

## Learn more

- Microsoft, [Records in C#](https://learn.microsoft.com/dotnet/csharp/fundamentals/types/records)
- Microsoft, [Best practices for unit tests in .NET](https://learn.microsoft.com/dotnet/core/testing/unit-testing-best-practices)
