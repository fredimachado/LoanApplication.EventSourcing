# Ports and URLs

::: tip In short
Every address the sample uses on your machine, and the file that sets it. The three you need most are the web app at
`https://localhost:7061`, KurrentDB at `http://localhost:32113` and the Aspire dashboard at `https://localhost:17032`.
:::

A **port** is the number that picks one program on a machine, the `7061` in `https://localhost:7061`. `localhost` is the
machine you are sitting at.

## With Aspire

This is the normal way to [run the sample](/run/aspire). The numbers stay the same from one start to the next.

| What | Address | Set in |
|---|---|---|
| Web app | `https://localhost:7061` | [Launch settings of the web app](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Properties/launchSettings.json) |
| Web app, redirects to the one above | `http://localhost:5285` | The same file |
| Credit Check, health only | `http://localhost:5286` | [Launch settings of Credit Check](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/Properties/launchSettings.json) |
| Decision Engine, health only | `http://localhost:5287` | [Launch settings of Decision Engine](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/Properties/launchSettings.json) |
| Automated Applicants | None | It has no web server |
| KurrentDB, for programs and for its web page | `http://localhost:32113` | [`Program.cs` of the AppHost](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs) |

The two workers answer only at `/health` and `/alive`. Any other path gives `404`.

KurrentDB uses one port for everything. The programs connect with
`kurrentdb://localhost:32113?tls=false`, and you can open `http://localhost:32113` in a browser for its
[web page](/run/look-inside). Inside the container the port is `2113`.

::: details What still answers when the AppHost has stopped
The three programs stop with the AppHost, so their addresses stop answering. KurrentDB doesn't. Its container keeps
running and has port 32113 to itself, so you can go on reading the events at `http://localhost:32113`.
:::

## The Aspire dashboard

| What | With the profile `https` | With the profile `http` |
|---|---|---|
| Dashboard | `https://localhost:17032`, `http://localhost:15179` | `http://localhost:15179` |
| Receives logs, metrics and traces | `https://localhost:21220` | `http://localhost:19073` |
| Tells the dashboard about the resources | `https://localhost:22183` | `http://localhost:20298` |

All of them are in the [launch settings of the AppHost](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Properties/launchSettings.json). The profile `https` is the
default. You open only the first line of the table yourself. Aspire prints a link that also signs you in.

The `http` profile does not start as it is. Aspire refuses unencrypted addresses for its dashboard unless the environment
variable `ASPIRE_ALLOW_UNSECURED_TRANSPORT` is `true`, and the profile does not set it. Set the variable yourself before
you use that profile. The AppHost then starts the web app with its own `http` profile too, and the web app answers only at
`http://localhost:5285`, without a redirect.

## One program by itself

With `dotnet run --project src/...`, a program uses the first profile in its launch settings:

| Program | Address |
|---|---|
| Underwriting | `http://localhost:5285` |
| Underwriting, with `--launch-profile https` | `https://localhost:7061` and `http://localhost:5285` |
| Underwriting, with IIS Express from Visual Studio | `http://localhost:65272` and `https://localhost:44350` |
| Credit Check | `http://localhost:5286` |
| Decision Engine | `http://localhost:5287` |

The program also needs the address of a running KurrentDB. [Configuration](/reference/configuration) shows how to pass it.

## In containers

The Dockerfiles are for a [server](/run/kedgr). In a container, each program has its own network address, so they can all
use the same port:

| Container | Port inside | Set in |
|---|---|---|
| Underwriting | 8080 | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Dockerfile) |
| Credit Check | 8080 | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/Dockerfile) |
| Decision Engine | 8080 | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/Dockerfile) |
| Automated Applicants | None | [Dockerfile](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/Dockerfile) |

They speak plain HTTP. Whatever stands in front of them has to take care of HTTPS.

## Addresses of the web app

| Path | What it is |
|---|---|
| `/` | The **Applications** page |
| `/Flow` | The **How it works** page |
| `/api/applications` | The [HTTP API](/reference/http-api) |
| `/underwritingHub` | The SignalR hub |
| `/health` | Health of the program and its connection to KurrentDB |
| `/alive` | Whether the program runs, only in Development |

## When a port is taken

Stop the program that has it, or change the number in the file named in the tables. No program has another one's number in
its settings, since Aspire passes the addresses on. [Troubleshooting](/operations/troubleshooting) has more help.
