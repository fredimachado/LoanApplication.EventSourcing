# Run the checks

::: tip In short
Two commands check the code: `dotnet build` and `dotnet test`. They need no Docker and no running database. The 17 tests
cover the rules and the list of the web app and the JSON of an event, and nothing else. This page says how to run them,
what they prove, what no test looks at, and how to check this documentation.
:::

## Proofreading before the folder leaves the desk

Before a clerk hands in a folder, a colleague reads it. The colleague finds spelling mistakes and sums that do not add
up. They do not find out whether the mailbox outside is broken. Both kinds of checking are useful, as long as you know
which one was done.

## What you need

The .NET 11 SDK is enough for the code. For the documentation you need Node.js 24.
[What to install](/run/prerequisites) has the details. Run the commands from the root of the repository.

Stop the sample first if it is running. On Windows, the files of a running program are locked, so the build cannot
replace them.

## Check the code

```sh
dotnet build
dotnet test
```

`dotnet build` compiles every project in `LoanApplication.EventSourcing.slnx`: the four programs, the shared code, the
two Aspire projects and the tests. The first time, it also downloads the packages. Compiler warnings do not stop it, so
read them.

`dotnet test` builds what changed and runs the tests. If all pass, it ends with exit code 0, and otherwise with 1. A
script can rely on that.

While you work on one thing, run only a part. The text after `~` has to appear in the full name of the test:

```sh
dotnet test --filter "FullyQualifiedName~ManualDecisionTests"
```

## What the tests cover

There is one test project, `LoanApplication.EventSourcing.Underwriting.WebApp.Tests`. It uses
[xUnit](https://xunit.net/), a common test library for .NET, in which a method marked `[Fact]` is a test.

| Class | Tests | Checks |
|---|---|---|
| `LoanApplicationProjectionTests` | 5 | Each event changes an application in the right way |
| `LoanApplicationStoreTests` | 3 | The list: finding by id, order, unknown ids, "caught up" |
| `ManualDecisionTests` | 6 | Who may decide what, and which event comes out |
| `EventStoreExtensionsTests` | 3 | An event survives the way to JSON and back, and an unreadable one throws |

All of them are **unit tests**. They call a function with values and look at what comes back:

```csharp
[Fact]
public void Decide_already_decided_is_conflict()
{
    var approved = Pending with { Status = ApplicationStatus.Approved };

    var result = ManualDecision.Decide(approved, DecisionOutcome.Approve, "Jane", "Documents verified", Now);

    Assert.IsType<ManualDecisionResult.Conflict>(result);
}
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs)

There is no server, no database and no clock in it. `Now` is a fixed value, so the test gives the same answer tomorrow.
That works because the rules are [plain functions](/concepts/business-rules).

## What nothing tests

| Part | A mistake would show up as |
|---|---|
| The score bands in the Decision Engine | A score of 7 that lands with an underwriter |
| Both workers: positions, parking, connecting again | Applications that stop moving |
| Reading old events with changed classes | Old events that can no longer be read |
| The HTTP endpoints | A wrong status code |
| The version check against a real KurrentDB | Two decisions for one application |
| The JavaScript of both pages | An empty page or an error in the browser's console |
| The AppHost | A program that does not start or cannot find KurrentDB |

This is a sample, and you see most of these mistakes at once when you try it out. For a real loan desk, the first three
rows would need tests before anything else.

So after a change, also [start the sample](/run/aspire) and [send an application through](/run/try-it): one that is
decided automatically, and one that you decide yourself. If you changed a worker or an event, also restart the web app
and check that the old applications are still there. That proves that the old events can still be read.

::: details Deeper: how the untested parts could be tested
**The score bands** sit inside `DecideOnCreditScore`, between reading the event and the database call. If you move the three
`if` branches into a function of their own that takes a `CreditChecked` and returns an event, you can test the scores 4,
5, 6 and 7 the same way as the manual decision.

**Old events** need no database either. `EventStoreExtensionsTests` writes and reads with the same class, so it still
passes after someone renames a field. Another test could hold the JSON of an old event as text and check that the current
classes still read it. [Changing events](/beyond/changing-events) explains why that matters.

**The workers and the version check** need a real KurrentDB. [Testcontainers](https://dotnet.testcontainers.org/) starts
one in a container for the time of a test. Those tests are slower and need Docker, so there are usually only a few.

**The endpoints** can be called without a network, using
[`WebApplicationFactory`](https://learn.microsoft.com/aspnet/core/test/integration-tests).
:::

## What GitHub checks

A **workflow** is a list of commands that GitHub runs by itself, for example for each pull request. The repository has
two, and both are about the documentation:

- [`docs.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.github/workflows/docs.yml) builds this site when something in `docs/` changes, and publishes it from
  the `main` branch.
- [`book.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.github/workflows/book.yml) builds the PDF books.

**No workflow builds or tests the .NET code.** A pull request that breaks the build gets no red mark. Until that
changes, the check on your own machine is the only one. A workflow for it would need three steps: check out the code,
install .NET 11, run `dotnet test`.

## Check the documentation

The pages you are reading are Markdown files in `docs/`. If you changed one, run this in that folder:

```sh
npm ci
npm run build
```

`npm ci` installs the tools, and you need it only the first time or when they changed. The build stops with an error when
a link leads to a page that does not exist, and when a page or a section is missing in one of the languages.

The build does not notice when a page is **wrong**. If you change an event, an endpoint or a setting, look at
[Events and streams](/reference/events), [HTTP API and hub](/reference/http-api) and [Configuration](/reference/configuration)
too, in both languages.

[Edit this site](/contributing/docs) explains the rest, including the books.

<div class="deeper">

**Go deeper:** [Add a new event](/contributing/add-an-event) is an exercise that starts with a failing test.
[Rules as plain functions](/concepts/business-rules) shows why these tests can be so short.

</div>
