# Project map

::: tip In short
Every folder of the repository and what it holds. The code is in `src`, one folder per project, and the tests are in
`tests`. If you want to change something and do not know where it lives, start with the table at the end.
:::

## How the repository is laid out

The code is divided into .NET [projects](https://learn.microsoft.com/dotnet/core/project-sdk/overview). A project is a
folder with a `.csproj` file, and building it gives one program or one library. The solution file
[`LoanApplication.EventSourcing.slnx`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/LoanApplication.EventSourcing.slnx) lists the projects, so that `dotnet build`
and `dotnet test` in the root folder find them all.

This is who uses whom. Every arrow is a reference from one project to another:

```mermaid
flowchart TB
  Host["AppHost"]
  AA["AutomatedApplicants"]
  CC["CreditCheck"]
  DE["DecisionEngine"]
  Web["Underwriting.WebApp"]
  Tests["Underwriting.WebApp.Tests"]
  Shared["Shared"]
  SD["ServiceDefaults"]
  Host --> AA
  Host --> CC
  Host --> DE
  Host --> Web
  Tests --> Web
  AA --> Shared
  CC --> Shared
  DE --> Shared
  Web --> Shared
  AA --> SD
  CC --> SD
  DE --> SD
  Web --> SD
```

None of the four programs refers to another. They share the event classes in `Shared` and meet only in KurrentDB.
[Services that react to events](/concepts/event-driven-services) explains why that is the point.

## The root folder

| File or folder | What it is |
|---|---|
| [`src`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src) | The code |
| [`tests`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/tests) | The tests |
| `docs` | This site and the book |
| `.github/workflows` | Two [GitHub Actions](https://docs.github.com/actions) workflows, one publishes the site and the other the book |
| [`LoanApplication.EventSourcing.slnx`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/LoanApplication.EventSourcing.slnx) | The solution, a list of the projects |
| [`aspire.config.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/aspire.config.json) | Tells the Aspire command-line tool where the AppHost is |
| [`.kedgr`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/.kedgr) | The deployment manifests, which describe how the sample runs on a server. [Deploy to a server](/run/kedgr) covers them. |
| [`.dockerignore`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.dockerignore) | Keeps everything but `src` out of container builds |
| [`README.md`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/README.md) | The front page on GitHub |

## The projects in src

All names begin with `LoanApplication.EventSourcing.`, left out here:

| Folder | What it is | Page |
|---|---|---|
| [`Shared`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared) | The events, the code that turns them into JSON and back, and the loop that both workers run | [How an event is stored](/concepts/storing-events) |
| [`AutomatedApplicants`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.AutomatedApplicants) | The job that submits four applications | [Automated Applicants](/services/automated-applicants) |
| [`CreditCheck`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.CreditCheck) | The worker that scores | [Credit Check](/services/credit-check) |
| [`DecisionEngine`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.DecisionEngine) | The worker that decides | [Decision Engine](/services/decision-engine) |
| [`Underwriting.WebApp`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp) | The web app | [Underwriting web app](/services/underwriting/) |
| [`AppHost`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.AppHost) | Starts everything on your machine | [AppHost and service defaults](/services/apphost) |
| [`ServiceDefaults`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.ServiceDefaults) | Logs, metrics, traces and health checks for all programs | [AppHost and service defaults](/services/apphost) |

Each program's folder has the same few files: `Program.cs`, which starts it, the `appsettings` files, a `Dockerfile` and
`Properties/launchSettings.json`. Each worker has one more file, with the actual work. The job has two:
`AutomatedLoanRequests.cs` does the work, and `LoanRequest.cs` is the shape of an entry in its list.

### Shared

| File | What it holds |
|---|---|
| [`Events/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared/Events) | One file per event, plus `IEvent.cs` and `DecisionType.cs` |
| [`EventStoreExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs) | `Serialize` and `Deserialize` |
| [`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs) | `ConsumeAsync`, the loop in which both workers get their events, confirm or park them, and connect again |

### Underwriting.WebApp

| File or folder | What it holds |
|---|---|
| [`UnderwritingService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs) | Reads all events and keeps the list up to date |
| [`UnderwritingHub.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingHub.cs) | The SignalR hub |
| [`Applications/ApplicationEndpoints.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs) | The HTTP API |
| [`Applications/LoanApplicationProjection.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationProjection.cs) | What each event does to an application's entry |
| [`Applications/LoanApplicationStore.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationStore.cs) | The list in memory |
| [`Applications/LoanApplicationView.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationView.cs) | The shape of an entry, and the statuses |
| [`Applications/ManualDecision.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs) | The rules for an underwriter's decision |
| [`Applications/SampleApplicants.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/SampleApplicants.cs) | The eight people behind **Simulate application** |
| [`Pages/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Pages) | The HTML of the pages and their common frame |
| [`wwwroot/js/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js) | The scripts: `hub.js`, `applications.js` and the `flow` folder |
| [`wwwroot/css/site.css`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/css/site.css) | The style sheet |
| [`wwwroot/lib/three/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/lib/three), [`wwwroot/js/signalr/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/signalr) | Copies of two libraries by other people |
| [`libman.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/libman.json) | Says where those copies come from |

### Two folders you can ignore

[`CommunityToolkit.Aspire.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.EventStore) and
[`CommunityToolkit.Aspire.Hosting.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.Hosting.EventStore) are not in the
solution, and nothing uses them. They are early copies of code that the sample now gets as packages.
[AppHost and service defaults](/services/apphost) tells their story.

## The tests

There is one test project,
[`LoanApplication.EventSourcing.Underwriting.WebApp.Tests`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests), with four files:

| File | What it checks |
|---|---|
| [`LoanApplicationProjectionTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/LoanApplicationProjectionTests.cs) | What events do to an application's entry |
| [`LoanApplicationStoreTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/LoanApplicationStoreTests.cs) | The list in memory |
| [`ManualDecisionTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs) | The rules for a decision by a person |
| [`EventStoreExtensionsTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/EventStoreExtensionsTests.cs) | Turning an event into JSON and back |

Nothing tests the two workers, the HTTP API or the scripts.
[Run the checks](/contributing/checks) shows how to run the tests and says more about these gaps.

## The documentation

| Folder in `docs` | What it holds |
|---|---|
| `guide`, `run`, `concepts` and so on | The pages in English, one folder per part |
| `pt-BR` | The same pages in Brazilian Portuguese |
| `images` | Pictures for both languages |
| `public`, `scripts` | The logo and other files the site serves as they are, and a script that copies `images` there |
| `.vitepress` | The settings and the look of the site |
| `book` | The program that turns the pages into a PDF |

## Where to look

| You want to change | Go to |
|---|---|
| The score at which a loan is approved | `DecisionEngineService.cs` in `DecisionEngine` |
| How a score is found | `CreditCheckService.cs` in `CreditCheck` |
| What an event contains | `Events` in `Shared`, after reading [Changing events](/beyond/changing-events) |
| What an underwriter must fill in | `ManualDecision.cs` in `Underwriting.WebApp` |
| A column of the table on the page | `Index.cshtml` and `applications.js` in `Underwriting.WebApp` |
| What the animated page shows for an event | `flow-model.js` in `Underwriting.WebApp` |
| The applicants at the start | `AutomatedLoanRequests.cs` in `AutomatedApplicants` |
| The port of KurrentDB | `Program.cs` in `AppHost` |

[Add a new event](/contributing/add-an-event) goes through a change that touches several of these.
