# Run with Aspire

::: tip In short
One command, `aspire start`, starts KurrentDB and the four programs. Aspire waits until KurrentDB is ready before it
starts anything that needs it, and gives you a dashboard to watch every piece. KurrentDB keeps running after you stop
the rest, so your applications are still there next time.
:::

## What Aspire does

The sample is four programs and a database. Starting them by hand means running KurrentDB with the right settings,
waiting for it, and opening four terminals with the right address in each. [Aspire](https://aspire.dev/) does that for
you.

Think of whoever opens the bank in the morning. They unlock the archive room first, then let the staff in, and tell each
desk where the archive is. Aspire's **AppHost** is that person. It is a small C# program,
[`LoanApplication.EventSourcing.AppHost`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs),
that lists every piece and what each piece needs. Aspire calls each piece a **resource**.

```csharp
var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true");
// ...
builder.AddDotnetProject("credit-check", "../LoanApplication.EventSourcing.CreditCheck")
    .WithReference(eventstore)
    .WaitFor(eventstore);
```

`AddKurrentDB` runs KurrentDB in a container on port 32113. The resource is called `eventstore` because KurrentDB was
called EventStoreDB before. `WithReference` tells Credit Check where KurrentDB is, as a
[connection string](/reference/configuration). `WaitFor` holds Credit Check back until KurrentDB is running and
healthy. The other three programs have the same two lines.

## Start it

Make sure Docker is running. Then, from the root of the repository, run:

```sh
aspire start
```

It builds the code, starts everything in the background and prints a link to the dashboard. The first run takes longer,
because Docker downloads the KurrentDB image. Without the Aspire CLI, use `dotnet`:

```sh
dotnet run --project src/LoanApplication.EventSourcing.AppHost
```

| Command | Where it runs | How to stop it |
|---|---|---|
| `aspire start` | In the background. You get your terminal back. | `aspire stop` |
| `aspire run` | In your terminal | **Ctrl+C** |
| `dotnet run --project ...` | In your terminal | **Ctrl+C** |

All three run the same AppHost. The Aspire CLI finds it through
[`aspire.config.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/aspire.config.json) in the
root folder. In an IDE, set `LoanApplication.EventSourcing.AppHost` as the startup project and run it.

## What starts, and in what order

```mermaid
flowchart TB
  K["eventstore<br/>KurrentDB"]
  A["automated-applicants"]
  C["credit-check"]
  D["decision-engine"]
  U["underwriting-webapp"]
  K -- "healthy" --> A & C & D & U
```

1. Aspire starts the `eventstore` container, or finds it still running from last time.
2. It checks the database's health by reading the last event KurrentDB has stored. Until that works, the four programs
   show as waiting.
3. It starts the four programs together. Nothing orders them among themselves.
4. `automated-applicants` submits its four applications, one per second, and stops. Its row then says that it has
   finished, which is what it should say.

The programs do not need an order. An application submitted before Credit Check is up waits in KurrentDB. There is one
exception, on the very first start.

::: warning The very first start can leave an application behind
Credit Check and Decision Engine each create their own to-do list in KurrentDB, a
[persistent subscription](/concepts/persistent-subscriptions), the first time they start. A new one begins at the end
of its stream, so it only covers events stored after that moment. Automated Applicants starts at the same moment. If it
stores Alice Spencer's request before Credit Check has created its list, nobody ever scores that request, and it stays
at **Submitted**.

This can only happen while KurrentDB is empty. On later starts the lists already exist and miss nothing.
:::

## The dashboard

The dashboard is a web page where you watch the sample run. Open it with the link the command prints. The link carries a
login token, so it signs you in. The address comes from the AppHost's
[launch settings](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Properties/launchSettings.json):
`https://localhost:17032`.

Its first page lists every resource with its state and its addresses:

| Resource | Address | What answers there |
|---|---|---|
| `underwriting-webapp` | `https://localhost:7061` | The web app. Start here. |
| `eventstore` | `http://localhost:32113` | KurrentDB and its own web pages |
| `credit-check` | `http://localhost:5286` | Only health checks |
| `decision-engine` | `http://localhost:5287` | Only health checks |
| `automated-applicants` | None | Nothing. It has no web server. |

Click the `underwriting-webapp` address to open the web app, then follow [Try it out](/run/try-it).
[Look inside](/run/look-inside) covers the rest of the dashboard and KurrentDB's pages.

## Four more applications

Automated Applicants submits its four applications each time it runs. To get four more, start it again from its row on
the dashboard, or with the CLI:

```sh
aspire resource automated-applicants start
```

The people are the same four, but each application gets a new id and its own stream. The **Simulate application** button
in the web app adds one application at a time.

## What stays when you stop

Stopping the AppHost stops the four programs. It does not stop KurrentDB, because the AppHost gives that container a
[persistent lifetime](https://aspire.dev/app-host/resource-lifetimes/). The container keeps running, and the next start
finds it with all its events. The web app reads them again and shows the same list.

The events live inside that container. The AppHost gives it no
[volume](https://docs.docker.com/engine/storage/volumes/), which is storage that outlives a container. So the
applications last exactly as long as the container does, and it ends sooner than you may expect.

::: warning A stopped KurrentDB container is replaced, not restarted
When Aspire starts and finds the `eventstore` container stopped, it removes it and creates a new, empty one. Your
applications go with the old one. This happens after you restart your computer or Docker, because nothing starts the
container again by itself. It also happens if you stop and start `eventstore` from the dashboard.

A container that is still running is kept, unless its settings in the AppHost have changed.
:::

For a sample this is fine. A new start costs you nothing but fictional people.

::: details Where the replacement rule comes from
Aspire runs containers through a program called [DCP](https://github.com/microsoft/dcp). When a persistent container
already exists, DCP compares its settings with the ones it is asked for. It takes the container over only when the
settings match and the container is running. Otherwise it removes the container and creates a new one. You can read this
in `handleNewContainer` in
[`container_controller.go`](https://github.com/microsoft/dcp/blob/v0.27.3/controllers/container_controller.go).

To keep the events for good, the AppHost would add a volume with `WithDataVolume()`, which the KurrentDB package offers.
[Backups and high availability](/beyond/backup) looks at what else real data needs.
:::

To throw the data away on purpose, see [Reset the data](/operations/reset).

<div class="deeper">

**Go deeper:** [AppHost and service defaults](/services/apphost) goes through both projects line by line.
[Ports and URLs](/reference/ports) lists every address and where it is set.

</div>

## Learn more

- Aspire, [What is Aspire?](https://aspire.dev/get-started/what-is-aspire/)
- Aspire, [Resource lifetimes](https://aspire.dev/app-host/resource-lifetimes/)
- Aspire, [aspire start](https://aspire.dev/reference/cli/commands/aspire-start/)
