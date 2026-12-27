# Tech stack

::: tip In short
Every library and tool the sample uses, with its version, what it is and what it does here. The versions are the ones in
the project files. A short list at the end names common tools that you will not find.
:::

## Where versions are pinned

.NET packages have their version in each project's `.csproj` file. There is no central list, but two projects of the solution never
ask for different versions of the same package. The browser libraries are copied into the repository, so their version is the one of
the copied file. The versions of the documentation tools are in `docs/package.json`.

The repository has no `global.json`, the file that would fix the version of the .NET SDK. Any .NET 11 SDK will do.

## The platform

| Tool | Version | What it is | What the sample does with it |
|---|---|---|---|
| [.NET](https://learn.microsoft.com/dotnet/core/introduction) | 11 (`net11.0`) | Microsoft's platform for running programs | Runs all four programs and the AppHost |
| [C#](https://learn.microsoft.com/dotnet/csharp/) | The SDK's default | The programming language | All code outside the browser |
| [ASP.NET Core](https://learn.microsoft.com/aspnet/core/) | 11 | .NET's web framework | The web app, and the health addresses of the workers |
| [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction), server side | Part of ASP.NET Core | Messages from the server to the browser | Pushes each change to open pages |
| [Razor Pages](https://learn.microsoft.com/aspnet/core/razor-pages/) | Part of ASP.NET Core | HTML pages made on the server | The frames of the two pages |
| [System.Text.Json](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/overview) | Part of .NET | Turns objects into JSON and back | The events, the API and the hub |

## The event store

| Tool | Version | What it is | What the sample does with it |
|---|---|---|---|
| [KurrentDB](https://docs.kurrent.io/server/v26.1/) | 26.1.1 | A database for events, called EventStoreDB before | Stores every event and hands it to the services |
| `CommunityToolkit.Aspire.KurrentDB` | 17.0.0 | Connects a program to KurrentDB | In `Shared`, and through it in all four programs |
| `KurrentDB.Client` | 1.6.1 | The .NET client for KurrentDB | Appends, reads and subscribes |

On your machine, the package for the AppHost picks the version of KurrentDB. The AppHost does not name one. In the same
way, `KurrentDB.Client` comes along with the package above it. New versions of the two packages can therefore change both.
For a server, the [deployment manifests](/run/kedgr) name the version of KurrentDB themselves.

The two `CommunityToolkit` packages belong to the
[Aspire Community Toolkit](https://github.com/CommunityToolkit/Aspire), a collection of additions by the community.

## Running it on your machine

| Tool | Version | What it is | What the sample does with it |
|---|---|---|---|
| [Aspire](https://aspire.dev/) | 17.0.0 | Runs several programs and containers together | Starts KurrentDB and the programs, shows the dashboard |
| `Aspire.Hosting.AppHost` | 17.0.0 | The core of an AppHost | The AppHost project |
| `Aspire.Hosting.Dotnet` | 17.0.0 | Lets the AppHost start .NET projects | `AddDotnetProject` |
| `CommunityToolkit.Aspire.Hosting.KurrentDB` | 17.0.0 | Lets the AppHost start KurrentDB | `AddKurrentDB` |
| `YamlDotNet` | 18.1.2 | Reads and writes YAML files. Aspire needs it. | Named in the AppHost only to replace the version Aspire brings, which has a [known vulnerability](https://github.com/advisories/GHSA-r5w3-c3gf-w53h) |
| [Docker](https://docs.docker.com/get-started/docker-overview/) | Not pinned | Runs containers | KurrentDB runs in one |

[What to install](/run/prerequisites) says what you need before the first start.

## In every program

These are packages of [`ServiceDefaults`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.ServiceDefaults/LoanApplication.EventSourcing.ServiceDefaults.csproj) and of the workers:

| Package | Version | What it is | What the sample does with it |
|---|---|---|---|
| `Microsoft.Extensions.Hosting` | 11.0.0 | Settings, logging and background services | In the job and the two workers |
| `OpenTelemetry.Extensions.Hosting` | 1.21.0 | Collects [telemetry](/concepts/observability) | Switches it on at the start |
| `OpenTelemetry.Exporter.OpenTelemetryProtocol` | 1.21.0 | Sends telemetry out | Sends it to the dashboard |
| `OpenTelemetry.Instrumentation.AspNetCore` | 1.21.0 | Measures incoming requests | Traces and metrics of the web app |
| `OpenTelemetry.Instrumentation.Http` | 1.21.0 | Measures outgoing HTTP calls | Little, since no program calls another |
| `OpenTelemetry.Instrumentation.Runtime` | 1.21.0 | Measures .NET itself | Memory and threads of each program |
| `Microsoft.Extensions.Http.Resilience` | 11.0.1 | Timeouts and retries for HTTP calls | Switched on, not used |
| `Microsoft.Extensions.ServiceDiscovery` | 11.0.1 | Finds programs by name | Switched on, not used |

The last two come from the template for Aspire projects. [AppHost and service defaults](/services/apphost) explains why they
have nothing to do here.

## In the browser

| Library | Version | What it is | What the sample does with it |
|---|---|---|---|
| [SignalR client](https://learn.microsoft.com/aspnet/core/signalr/javascript-client) | 8.0.7 | The browser's side of SignalR | Receives the live messages |
| [three.js](https://threejs.org/) | 0.187.0 | 3D graphics in the browser | The 3D view of **How it works** |

Everything else in the browser is plain JavaScript, HTML and CSS. There is no framework and no build step.

[LibMan](https://learn.microsoft.com/aspnet/core/client-side/libman/), a small tool from Microsoft, fetched the two copies.
Its file [`libman.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/libman.json) names an exact version of each, `@microsoft/signalr@8.0.7` and
`three@0.187.0`. If you restore the files with LibMan, you get the same versions again.

## Tests

| Package | Version | What it is | What the sample does with it |
|---|---|---|---|
| [`xunit`](https://xunit.net/) | 2.9.3 | A test framework | All tests |
| `xunit.runner.visualstudio` | 3.1.5 | Connects xUnit to `dotnet test` and Visual Studio | Finds and runs the tests |
| `Microsoft.NET.Test.Sdk` | 17.14.1 | Makes a project a test project | Needed by `dotnet test` |
| `coverlet.collector` | 6.0.4 | Measures how much code the tests reach | Available, used only on request |

## Container images

| Image | Version | What it is | What the sample does with it |
|---|---|---|---|
| `mcr.microsoft.com/dotnet/sdk` | 11.0 | .NET with its build tools | Builds each program |
| `mcr.microsoft.com/dotnet/aspnet` | 11.0 | .NET for running web programs | Runs each program, the job included |
| `docker.kurrent.io/kurrent-latest/kurrentdb` | 26.1.1 | KurrentDB | The database, on your machine and on a server |

The Dockerfiles use the first two. They matter only when you [deploy the sample to a server](/run/kedgr), where a tool
called [Kedgr](https://kedgr.com/) runs the images. `11.0` means the newest 11.0 at the time of the build.

## This site and the book

| Tool | Version | What it is | What it does here |
|---|---|---|---|
| [Node.js](https://nodejs.org/) | 24 on GitHub | Runs JavaScript outside the browser | Builds the site and the book |
| [VitePress](https://vitepress.dev/) | 1.6.4 | Turns Markdown into a website | This site |
| [Mermaid](https://mermaid.js.org/) | 11.17.2 | Draws diagrams from text | All diagrams |
| `vitepress-plugin-mermaid` | 2.0.17 | Connects the two | Diagrams on the site |
| [Paged.js](https://pagedjs.org/) | 0.4.3 | Lays out web pages as book pages | The book |
| [Playwright](https://playwright.dev/) | 1.65.2 | Controls a browser from a program | Prints the book to PDF |
| `pdf-lib` | 1.17.1 | Changes PDF files | Adds page labels and details such as the title |
| Source Serif 4, Source Sans 3, Source Code Pro | 5.3.1 of their packages | Fonts | The book |

None of these are needed to run the sample. [Edit this site](/contributing/docs) explains how to use them.

## What you will not find

- **A relational database.** The events are the only stored data. The web app keeps its list in memory.
- **A message broker** such as RabbitMQ. The services learn about events from KurrentDB itself.
  [When to add a message broker](/beyond/message-brokers) says when that stops being enough.
- **A library for event sourcing.** The few lines that write and read events are in the repository, where you can read them.
- **Sign-in.** Anyone who reaches the web app can use it. [Security in a real system](/beyond/security) covers that.
