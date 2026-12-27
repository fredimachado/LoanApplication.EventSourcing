# AppHost and service defaults

::: tip In short
Two projects in the repository do no work of the bank. The AppHost starts KurrentDB and the four programs with one command
and tells each program where the database is. The service defaults are the settings that every program shares: logs,
metrics, traces and health checks. This page goes through both, and says what the two leftover folders next to them are.
:::

## Opening the bank in the morning

Somebody has to unlock the door, switch on the lights and check that the filing cabinet is open before the clerks sit
down. That person approves no loans, but without them nobody could start.

The AppHost is that person. It is needed on a developer's machine. On a server, a
[deployment tool](/run/kedgr) takes over the role.

## The AppHost

[Aspire](https://aspire.dev/) is a tool from Microsoft for running software that consists of several programs and
containers. You describe the parts in a small C# program, the **AppHost**. The sample's is one file,
[`Program.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs). It begins with the database:

```csharp
var builder = DistributedApplication.CreateBuilder(args);

var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true"); // ...
```

- **`AddKurrentDB("eventstore", 32113)`** runs KurrentDB in a [container](https://www.docker.com/resources/what-container/)
  and makes it reachable on port 32113 of your machine. The method comes from a community package,
  `CommunityToolkit.Aspire.Hosting.KurrentDB`. It also switches on the system projections that fill the
  [`$et-` streams](/concepts/streams), without which the two workers would have nothing to read.
- **`ContainerLifetime.Persistent`** keeps the container running when the AppHost stops. As long as it runs, your
  applications are still there at the next start, and that start is faster.
- **`EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP`** switches on AtomPub, an older way of reading streams over HTTP. The commit that
  added the line says that KurrentDB's web page needs it for its stream browser. The name still begins with `EVENTSTORE`,
  because KurrentDB was called EventStoreDB before. KurrentDB accepts the old prefix.

Then come the four programs, each in the same three lines:

```csharp
builder.AddDotnetProject("credit-check", "../LoanApplication.EventSourcing.CreditCheck")
    .WithReference(eventstore)
    .WaitFor(eventstore);
```

**`WithReference`** passes the address of KurrentDB to the program, in an environment variable named
`ConnectionStrings__eventstore`. .NET reads that as the connection string `eventstore`, which is the name every
`Program.cs` asks for. No program has an address written in its own settings.

**`WaitFor`** holds the program back until KurrentDB answers its health check. A container that has started is not yet a
database that is ready. Automated Applicants would stop with an error if it came too early. The other three would log
errors and try again until the database answers.

```mermaid
flowchart TB
  Host["AppHost"]
  DB[("eventstore<br/>KurrentDB container")]
  AA["automated-applicants"]
  CC["credit-check"]
  DE["decision-engine"]
  UW["underwriting-webapp"]
  Host -->|"starts first"| DB
  DB -->|"healthy"| AA
  DB -->|"healthy"| CC
  DB -->|"healthy"| DE
  DB -->|"healthy"| UW
```

::: details What the order does not promise
The four programs wait for KurrentDB, and not for each other. They all start at about the same moment. On an empty
database, Automated Applicants may write its first application before Credit Check has created its subscription group.

That does no harm, because a new group begins at the first event of its stream.
[Persistent subscriptions](/concepts/persistent-subscriptions) explains the setting. So the applicants don't need a
`.WaitFor(creditCheck)`. The code of the workers makes the order unimportant.
:::

::: details Persistent, but not a volume
The events live inside the container. Stopping the AppHost keeps them, because the container goes on running. They are
gone when the container is removed, and also when Aspire replaces it with a new one. Aspire does that in two cases:

- The container's settings in the AppHost have changed.
- The container is not running at the next start, for example because you restarted the computer or Docker. The same
  happens when you stop and start `eventstore` in the dashboard.

The package has a method, `WithDataVolume`, that would keep the files outside the container. The sample does not call
it, which also makes [starting over](/operations/reset) easy.
:::

## The service defaults

[`LoanApplication.EventSourcing.ServiceDefaults`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.ServiceDefaults/Extensions.cs) is a small library that all four programs
reference. It is close to the template that Aspire creates for new projects. Each `Program.cs` calls its main method,
`AddServiceDefaults()`, which adds four things:

| What | What it does | Used in the sample? |
|---|---|---|
| [OpenTelemetry](https://opentelemetry.io/) | Collects logs, metrics and traces, and sends them out | Yes, the Aspire dashboard shows them |
| Health checks | A check named `self` that always answers "healthy" | Yes, behind `/health` and `/alive` |
| Service discovery | Lets a program call another by its name | No program calls another |
| Resilience for `HttpClient` | Timeouts and retries on outgoing HTTP calls | There are no such calls |

The last two do no harm and wait for the day somebody needs them, for example to
[call a real credit bureau](/beyond/real-credit-checks). The connection to KurrentDB does not go through these settings.

The telemetry is sent only when somebody listens:

```csharp
var useOtlpExporter = !string.IsNullOrWhiteSpace(
    builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]);

if (useOtlpExporter)
{
    builder.Services.AddOpenTelemetry().UseOtlpExporter();
}
```

The AppHost sets that variable for each program and points it at its dashboard. If you start a program by itself, the
variable is missing, and the program only writes logs to the console. [Observability](/concepts/observability) explains
what the three kinds of telemetry are for.

## Two health addresses

The second method, `MapDefaultEndpoints()`, adds two addresses to the programs that have a web server. Those are the web
app and the two workers.

| Address | Where | Healthy when |
|---|---|---|
| `/health` | In every environment | The program answers **and** KurrentDB can be read |
| `/alive` | Only in Development | The program answers |

The check for KurrentDB comes from the package that provides the client, not from the service defaults. It reads one
event from the global log.

`/health` tells you less than its name suggests. A worker that parks every event still answers **Healthy**, and so does
the web app while it is reading history. The answer means "I run and I can reach the database". It does not mean
"events are being handled". [What to watch in production](/beyond/monitoring) adds checks that do.

In this AppHost nothing asks these addresses. The dashboard shows a program as running because its process runs. They
matter on a server.

## Two folders outside the solution

Next to the projects are two more folders:

- [`src/CommunityToolkit.Aspire.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.EventStore), a client package
- [`src/CommunityToolkit.Aspire.Hosting.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.Hosting.EventStore), the part for
  the AppHost

Nothing uses them. They are not in the solution file, and no project refers to them. They are early copies of the
community's Aspire support for EventStoreDB, the old name of KurrentDB, and they are written for .NET 8 and
EventStoreDB 24.10. The sample needed them for a few days in November 2024, until the same code was published as NuGet
packages. Since October 2025 it uses the KurrentDB versions of those packages.

You can ignore both folders. If you search the code for `AddEventStore` and land there, you are in the wrong place. The
methods in use are `AddKurrentDB` in the AppHost and `AddKurrentDBClient` in the programs.

## What happens at the edges

**Port 32113 is taken.** The AppHost cannot offer KurrentDB there, and the four programs wait. Either stop the program
that has the port or change the number in the AppHost. The settings of the four programs do not contain it.

**The AppHost is stopped.** The four programs stop with it. The container goes on running, and KurrentDB still answers
on `localhost:32113`. You can read the events there while everything else is stopped.

**A program crashes.** The dashboard shows it as failed. The AppHost does not start it again by itself. You can do that
with a click in the dashboard.

<div class="deeper">

**Go deeper:** [Run with Aspire](/run/aspire) starts all of this on your machine. [Configuration](/reference/configuration)
lists every setting that the AppHost passes on.

</div>
