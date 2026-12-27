# What to install

::: tip In short
You need two tools to run the sample: the .NET 11 SDK and Docker. Git downloads the code. The Aspire CLI gives you
shorter commands, and Node.js is only for changing this documentation. This page says what each one is for, how to get
it and how to check that it works.
:::

## The tools at a glance

| Tool | Version | Needed? | What the sample uses it for |
|---|---|---|---|
| [.NET SDK](#net-sdk) | 11 | Yes | Builds and runs the four programs and the AppHost |
| [Docker](#docker) | Any current version | Yes | Runs KurrentDB |
| [Git](#git) | Any current version | To get the code | Downloads the repository |
| [Aspire CLI](#aspire-cli) | 17 | Optional | Starts, stops and controls everything with short commands |
| [Node.js](#node-js) | 24 | Only for the docs | Builds this site and the PDF books |

You do not install KurrentDB. It runs in a container that is downloaded the first time you start the sample.

An editor is optional. Visual Studio, Visual Studio Code and JetBrains Rider can all open the solution file,
`LoanApplication.EventSourcing.slnx`.

## .NET SDK

The [.NET SDK](https://learn.microsoft.com/dotnet/core/sdk) is the set of tools that compiles and runs C# code. The
sample's projects target .NET 11, so an older SDK cannot build them. The repository has no `global.json` file, which
means it asks for no particular SDK version. Any .NET 11 SDK will do.

Install it from the [.NET 11 download page](https://dotnet.microsoft.com/download/dotnet/11.0). Then check it:

```sh
dotnet --list-sdks
```

You should see a line that starts with `11.0.`.

### Trust the development certificate

The web app and the Aspire dashboard use `https` addresses, even on your machine. .NET makes a certificate for that, and
your browser warns you about it until you trust it:

```sh
dotnet dev-certs https --trust
```

You do this once per machine. Microsoft's page on
[dotnet dev-certs](https://learn.microsoft.com/dotnet/core/tools/dotnet-dev-certs) has the details for each operating
system.

## Docker

A [container](https://docs.docker.com/get-started/docker-overview/) is a packaged program that runs apart from the rest
of your machine, with everything it needs inside. [Docker](https://www.docker.com/) runs containers. The sample has one:
KurrentDB, the database that stores the events. The four programs run directly on your machine as normal .NET programs.

On Windows and macOS, install [Docker Desktop](https://docs.docker.com/desktop/). On Linux you can install
[Docker Engine](https://docs.docker.com/engine/install/) instead. Then check that Docker is installed and running:

```sh
docker --version
docker info
```

`docker info` prints details about the engine. If it prints an error, start Docker Desktop or the Docker service and try
again. Being installed is not enough. Docker has to be running before you start the sample.

::: info Podman instead of Docker
Aspire also works with [Podman](https://podman.io/). Set the environment variable `ASPIRE_CONTAINER_RUNTIME` to
`podman`. Aspire's documentation asks you to install only one container runtime. Where these pages use a `docker`
command, use the same command with `podman`.
:::

## Git

[Git](https://git-scm.com/) keeps the history of the code and downloads it from GitHub. Install it from the
[Git download page](https://git-scm.com/downloads). On Windows it brings Git Bash, a terminal that runs the Bash
commands on this site.

Check it, then download the sample:

```sh
git --version
git clone https://github.com/fredimachado/LoanApplication.EventSourcing.git
cd LoanApplication.EventSourcing
```

Run every command on the next pages from this folder, the root of the repository, unless a page says otherwise.

## Aspire CLI

[Aspire](https://aspire.dev/) is a set of tools for running an application made of several programs on your own machine.
The parts the sample needs come as packages that `dotnet` downloads, so the sample runs without the Aspire CLI.

The CLI is still worth having. It starts the sample in the background, stops it again, and can stop or start one program
at a time, which [Break it yourself](/run/break-it) uses. Install it with the official script:

::: code-group
```powershell [PowerShell]
irm https://aspire.dev/install.ps1 | iex
```
```sh [Bash]
curl -sSL https://aspire.dev/install.sh | bash
```
:::

The [install page](https://aspire.dev/get-started/install-cli/) lists other ways. Then check it, in a new terminal if the
command is not found:

```sh
aspire --version
```

The sample uses Aspire 17, so the version should start with `17`.

## Node.js

You can skip this one unless you want to change this site. [Node.js](https://nodejs.org/) runs JavaScript outside a
browser, and the site and its PDF books are built with it. The repository's workflows on GitHub use Node.js 24. The web
app's own JavaScript needs no build step and no Node.js.

```sh
node --version
```

[Edit this site](/contributing/docs) says how to build the site once Node.js is there.

<div class="deeper">

**Go deeper:** [Run with Aspire](/run/aspire) starts everything with one command.
[Tech stack](/reference/tech-stack) lists every library and version the sample uses.

</div>

## Learn more

- Microsoft, [.NET SDK overview](https://learn.microsoft.com/dotnet/core/sdk)
- Docker, [Get Docker](https://docs.docker.com/get-started/get-docker/)
- Aspire, [Prerequisites](https://aspire.dev/get-started/prerequisites/)
