# Configuration

::: tip In short
The sample needs one setting, the address of KurrentDB, and Aspire fills it in. This page lists that setting, every other
one the programs react to, and the files they come from. It ends with the values that are fixed in the code.
:::

## How .NET reads settings

.NET [configuration](https://learn.microsoft.com/dotnet/core/extensions/configuration) is a list of keys and values. A
key can have parts, joined with a colon, such as `ConnectionStrings:eventstore`. A program collects the values from
several places. If two places set the same key, the later one wins:

1. `appsettings.json` in the project's folder
2. `appsettings.{Environment}.json`, for example `appsettings.Development.json`
3. Environment variables, with two underscores in place of the colon: `ConnectionStrings__eventstore`
4. Command-line arguments, such as `--ConnectionStrings:eventstore=...`

In Development, a project can also have [user secrets](https://learn.microsoft.com/aspnet/core/security/app-secrets),
values kept outside the repository. They come between the second and the third place. The sample needs none.

The **environment** is a name such as `Development` or `Production`. It comes from the variable `ASPNETCORE_ENVIRONMENT` or
`DOTNET_ENVIRONMENT`. Without either, it is `Production`. Automated Applicants has no web server and reads only the
second one.

## The connection string

| Key | Environment variable | Needed by |
|---|---|---|
| `ConnectionStrings:eventstore` | `ConnectionStrings__eventstore` | All four programs |

The value is a KurrentDB
[connection string](https://docs.kurrent.io/clients/dotnet/v1.4/getting-started.html). Aspire creates one of this form:

```text
kurrentdb://localhost:32113?tls=false
```

`tls=false` means an unencrypted connection. That is fine for a database on your own machine. On a server it needs a
second thought, and [Security in a real system](/beyond/security) has one.

No `appsettings.json` contains this key. Under [Aspire](/run/aspire) the AppHost sets the variable for each program. If you
start a program by itself, you have to set it. While the AppHost runs, this uses its database:

```powershell
$env:ConnectionStrings__eventstore = "kurrentdb://localhost:32113?tls=false"
dotnet run --project src/LoanApplication.EventSourcing.CreditCheck
```

Without the setting, Automated Applicants and the web app stop with this message:

```text
A KurrentDB client could not be configured. Ensure valid connection information was
provided in 'ConnectionStrings:eventstore' or either ConnectionString must be provided
in the 'Aspire:KurrentDB:Client' configuration section.
```

Credit Check and Decision Engine read the value a second time, for their subscription client, and stop with an error as
well.

## Settings of the KurrentDB client

The package `CommunityToolkit.Aspire.KurrentDB` has a few settings of its own. The sample sets none of them.

| Key | Default | What it does |
|---|---|---|
| `Aspire:KurrentDB:Client:ConnectionString` | None | Used if `ConnectionStrings:eventstore` is missing. The two workers need `ConnectionStrings:eventstore` all the same. |
| `Aspire:KurrentDB:Client:DisableHealthChecks` | `false` | `true` removes the KurrentDB check from `/health` |
| `Aspire:KurrentDB:Client:HealthCheckTimeout` | None | How long that check may take |
| `Aspire:KurrentDB:Client:DisableTracing` | `false` | `true` stops the client's [traces](/concepts/observability) |

## Environment variables

| Variable | Effect | Set by |
|---|---|---|
| `ConnectionStrings__eventstore` | The address of KurrentDB | AppHost, [deployment manifests](/run/kedgr), or you |
| `ASPNETCORE_ENVIRONMENT`, `DOTNET_ENVIRONMENT` | The environment's name | Launch profiles |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Where logs, metrics and traces are sent. Without it, they are not sent. | AppHost |
| `OTEL_SERVICE_NAME` | The program's name in that data | AppHost |
| `ASPNETCORE_URLS`, `ASPNETCORE_HTTP_PORTS` | Where the web server listens | Launch profiles, AppHost, Dockerfiles |
| `ASPIRE_ALLOW_UNSECURED_TRANSPORT` | `true` lets Aspire use addresses without encryption for its dashboard | The AppHost's `http` profile |

### What the environment changes

| | Development | Any other |
|---|---|---|
| `/alive` | Available | Missing |
| An uncaught exception in the web app | Page with details | Page `/Error` without details |
| [HSTS](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) header from the web app | Not sent | Sent with HTTPS answers, except for `localhost` |
| A request body the API cannot read | `400` with details | `400` with an empty body |

### Variables of the database container

The [AppHost](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs) sets the last one. The others come from the package
`CommunityToolkit.Aspire.Hosting.KurrentDB`:

| Variable | Value | Effect |
|---|---|---|
| `KURRENTDB_CLUSTER_SIZE` | `1` | A single server, no cluster |
| `KURRENTDB_NODE_PORT` | `2113` | The port inside the container |
| `KURRENTDB_INSECURE` | `true` | No encryption and no sign-in |
| `KURRENTDB_RUN_PROJECTIONS` | `All` | Switches projections on |
| `KURRENTDB_START_STANDARD_PROJECTIONS` | `true` | Starts the system projections, so that the [`$et-` streams](/concepts/streams) get filled |
| `EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP` | `true` | Switches on the older HTTP interface for reading streams |

If you change one of them in the AppHost, Aspire replaces the container, and the events in it are gone.
[Reset the data](/operations/reset) has more about that.

## Settings files

Every program has an `appsettings.json` and an `appsettings.Development.json` in its folder. They hold little more than
log levels:

| Program | Key | Value |
|---|---|---|
| All | `Logging:LogLevel:Default` | `Information` |
| Automated Applicants, Credit Check, Decision Engine | `Logging:LogLevel:Microsoft.Hosting.Lifetime` | `Information` |
| Underwriting, AppHost | `Logging:LogLevel:Microsoft.AspNetCore` | `Warning` |
| AppHost, not in the Development file | `Logging:LogLevel:Aspire.Hosting.Dcp` | `Warning` |
| Underwriting | `AllowedHosts` | `*`, any host name |
| Underwriting, only in the Development file | `DetailedErrors` | `true` |

A **log level** is the least important kind of message that still gets written.
[Microsoft's page on logging](https://learn.microsoft.com/dotnet/core/extensions/logging) lists them in order.

To see more, set a level in a variable, for example `Logging__LogLevel__Default=Debug`.

## Launch profiles

`dotnet run`, Visual Studio and Aspire read `Properties/launchSettings.json`. A profile in it says which addresses and
variables a program starts with. These files are used on developers' machines only and are not part of a published program.

| Project | Profile | Addresses |
|---|---|---|
| AppHost | `https` | `https://localhost:17032`, `http://localhost:15179` |
| AppHost | `http` | `http://localhost:15179` |
| Automated Applicants | `LoanApplication.EventSourcing.AutomatedApplicants` | None |
| Credit Check | `LoanApplication.EventSourcing.CreditCheck` | `http://localhost:5286` |
| Decision Engine | `LoanApplication.EventSourcing.DecisionEngine` | `http://localhost:5287` |
| Underwriting | `http` | `http://localhost:5285` |
| Underwriting | `https` | `https://localhost:7061`, `http://localhost:5285` |
| Underwriting | `IIS Express` | `http://localhost:65272`, `https://localhost:44350` |

All profiles set the environment to `Development`. `dotnet run` takes the first profile unless you name one with
`--launch-profile`. The AppHost gives each program the profile with the same name as its own, if there is one, and the first
otherwise. So a normal start uses `https` for the web app.

The AppHost's profiles also set two addresses for the dashboard, `DOTNET_DASHBOARD_OTLP_ENDPOINT_URL` and
`DOTNET_RESOURCE_SERVICE_ENDPOINT_URL`. [Ports and URLs](/reference/ports) lists them. In the `http` profile these
addresses have no encryption, so that profile also sets `ASPIRE_ALLOW_UNSECURED_TRANSPORT` to `true`.

## Values fixed in the code

These are not settings. To change one, you change the code:

| Value | What it is | Where |
|---|---|---|
| 7 and 5 | The limits of the credit rule | [`DecisionEngineService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/DecisionEngineService.cs) |
| 1 to 9 | The range of the random score | [`CreditCheckService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs) |
| 2 seconds | The pause of a worker after each event that it handled | [`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs) |
| 2 seconds | The wait before a worker subscribes again | The same file |
| 1 second | The pause between the four applications | [`AutomatedLoanRequests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs) |
| 10 seconds | How long the API waits for the list | [`ApplicationEndpoints.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs) |
| 2 seconds | The wait before the web app subscribes again | [`UnderwritingService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs) |
| 0 to 5 seconds | The wait before a browser reconnects | [`hub.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/hub.js) |
| `credit-check`, `decision-engine` | The names of the subscription groups | The two workers |
