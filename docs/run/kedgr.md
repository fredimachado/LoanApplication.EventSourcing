# Deploy to a server

::: tip In short
[Kedgr](https://kedgr.com/) puts the sample on a Linux server of your own and gives it a public address. KurrentDB and
Automated Applicants run as Docker Compose apps, the two workers and the web app as Docker Swarm services. The files that
describe this are in the repository's `.kedgr/` folder. This page shows what they say, then how to prepare a server, push
the images, deploy, and remove everything again.
:::

You don't need this page to learn from the sample. [Run with Aspire](/run/aspire) is enough for that. Read on if you want
to see what it takes to run the same programs somewhere else than your own machine.

## What Kedgr is

On your machine, Aspire starts everything for you. On a server, someone has to start each program in the right order,
with the right settings, start it again after a crash, and replace it when there is a new version.

[Kedgr](https://github.com/fredimachado/kedgr) does that work. It is one program with two halves. On the server it runs
as the **agent**, next to Docker. On your machine it is the **CLI**, which talks to the agent over a private network. You
describe what should run in a **manifest**, a YAML file in the repository, and Kedgr makes the server match it.

Three words come back in every command:

- The **project** is `loan-application`, as the manifest says.
- An **environment** is one place where the project runs. The manifests describe two, `dev` and `prod`, and each command
  names one, such as `-e dev`.
- An **app** is one thing Kedgr runs. An **image app** runs an image as a
  [Docker Swarm service](https://docs.docker.com/engine/swarm/how-swarm-mode-works/services/). A **Compose app** runs a
  Docker Compose file.

## The files in `.kedgr/`

| File | What it holds |
|---|---|
| [`kedgr.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/kedgr.yml) | The base manifest: the five apps, their settings, health checks and order |
| [`kedgr.dev.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/kedgr.dev.yml) | The `dev` environment: more detailed logs, the public address and the Cloudflare account |
| [`kedgr.prod.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/kedgr.prod.yml) | An example `prod` environment. It says only `protected: true`, and has no public address. |
| [`compose/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/.kedgr/compose) | One Compose file for KurrentDB and one for Automated Applicants |

Kedgr reads `kedgr.yml` first and lays the file of the chosen environment over it.

| App | Kind | What it runs | Starts after |
|---|---|---|---|
| `kurrentdb` | Compose | KurrentDB, with its events in a volume | |
| `credit-check` | Image | The Credit Check worker | `kurrentdb` |
| `decision-engine` | Image | The Decision Engine worker | `kurrentdb` |
| `underwriting-webapp` | Image | The web app. Public. | `kurrentdb` |
| `automated-applicants` | Compose | Submits four applications, then ends | The three above |

```mermaid
flowchart LR
  B["Browser"] --> CF["Cloudflare"]
  CF -- "tunnel" --> W["underwriting-webapp"]
  W --> K[("kurrentdb")]
  C["credit-check"] --> K
  D["decision-engine"] --> K
  A["automated-applicants<br/>once"] --> K
```

No port of the server is open to the internet. Kedgr runs the connector of a
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) on it. The
connector calls Cloudflare from the inside, and visitors' requests come back over that connection.

::: details Deeper: how this differs from Aspire
- **Order.** Aspire starts the four programs together, as soon as KurrentDB is healthy. Here `depends_on` makes Automated
  Applicants wait until both workers are up, so the first application is scored at once. Nothing would be lost without
  it: a worker's new subscription group begins at the first event of its stream, as
  [Persistent subscriptions](/concepts/persistent-subscriptions) explains.
- **Data.** `kurrentdb` is marked `stateful: true` and keeps its events in a named volume. Kedgr never replaces its
  container on its own. Under Aspire, a new container starts empty.
- **Connection string.** Each program gets `ConnectionStrings__eventstore` from the manifest, with the value
  `kurrentdb://eventstore:2113?tls=false`. Under Aspire, `WithReference` sets it.
- **Health.** Each image app is asked for `/health` every ten seconds. As on your machine, a healthy answer only means
  that KurrentDB can be reached. It says nothing about [parked events](/operations/parked-events).
- **Traces.** The manifest sets no address for telemetry, so logs go to Docker and traces go nowhere.
  [What to watch in production](/beyond/monitoring) says what to add.
:::

::: warning Anyone with the address can decide
The sample has no login. On a public address, every visitor can approve and deny applications. The people in it are made
up, so nothing is lost, but never put real data in it. [Security in a real system](/beyond/security) goes through what
is missing.
:::

## Before you start

You need:

- **A Linux server** with systemd that you can log in to with an SSH key, and a private address on it that your machine
  reaches, for example over [WireGuard](https://www.wireguard.com/) or [Tailscale](https://tailscale.com/).
- **The Kedgr CLI**, version 3.3.0 or later. [Kedgr's website](https://kedgr.com/) shows how to install it. Check it with
  `kedgr version`.
- **Docker** on your machine, to build the images.
- **A place for the images.** The manifest uses GitHub's
  [container registry](https://docs.github.com/packages/working-with-a-github-packages-registry/working-with-the-container-registry),
  `ghcr.io`.
- **A domain on Cloudflare**, for the public address.

### Make the manifests yours

The manifests deploy my copy. Change these before you use them:

| What | Where |
|---|---|
| The images, `ghcr.io/fredimachado/…` | `kedgr.yml`, three times, and `compose/automated-applicants.yml` |
| The registry's user name, `fredimachado` | `registries` in `kedgr.yml` |
| The public address, `loan-dev.skynet.homes` | `hostnames` in `kedgr.dev.yml` |
| The Cloudflare account, `account_id` | `ingress` in `kedgr.dev.yml` |

Then check them, from the repository's root folder. This reads the files on your machine and changes nothing:

```sh
kedgr config validate -e dev
```

## Step 1: push the images

Nothing in the repository builds images by itself, so build the four and push them. You need a GitHub token that may
write packages. Put your own name in place of `fredimachado`:

::: code-group
```sh [Bash]
docker login ghcr.io --username fredimachado
push() {
  docker buildx build --platform linux/amd64 --push \
    -f "src/LoanApplication.EventSourcing.$2/Dockerfile" \
    -t "ghcr.io/fredimachado/loan-application-$1:v0.1.0" .
}
push automated-applicants AutomatedApplicants
push credit-check CreditCheck
push decision-engine DecisionEngine
push underwriting-webapp Underwriting.WebApp
```
```powershell [PowerShell]
docker login ghcr.io --username fredimachado
$images = [ordered]@{
  'automated-applicants' = 'AutomatedApplicants'
  'credit-check'         = 'CreditCheck'
  'decision-engine'      = 'DecisionEngine'
  'underwriting-webapp'  = 'Underwriting.WebApp'
}
foreach ($app in $images.Keys) {
  $project = "LoanApplication.EventSourcing.$($images[$app])"
  docker buildx build --platform linux/amd64 --push `
    -f "src/$project/Dockerfile" `
    -t "ghcr.io/fredimachado/loan-application-${app}:v0.1.0" .
}
```
:::

Run this, and every command below, from the repository's root folder. For a server with an ARM processor, use
`linux/arm64`.

## Step 2: set up the server

`kedgr setup` installs Docker if it is missing, installs the agent and creates the environment. It deploys nothing. Look
at what it would do first, with your own login and address:

```sh
kedgr setup -e dev --host ops@10.0.0.5 --listen 10.0.0.5:7710 --dry-run
kedgr setup -e dev --host ops@10.0.0.5 --listen 10.0.0.5:7710
```

Setup saves a copy of the agent's encryption key in `~/.kedgr/keys`. Keep another copy in a password manager.

## Step 3: set the secrets

The manifest names two secrets. The agent stores them encrypted, and they are never in the repository.

| Secret | What it is |
|---|---|
| `GHCR_TOKEN` | A GitHub token that may read your packages, so the server can pull the images |
| `CLOUDFLARE_API_TOKEN` | A token for the tunnel and the DNS record. Kedgr makes it for you when you sign in. |

```sh
kedgr secret set GHCR_TOKEN --registry ghcr.io -e dev
kedgr cloudflare login
kedgr cloudflare connect -e dev
```

`secret set` asks for the value at a hidden prompt, so it doesn't end up in your shell's history. `cloudflare login` opens
your browser.

## Step 4: deploy

::: code-group
```sh [Bash]
kedgr ingress apply -e dev
kedgr deploy -e dev --version credit-check=v0.1.0 \
  --version decision-engine=v0.1.0 \
  --version underwriting-webapp=v0.1.0
```
```powershell [PowerShell]
kedgr ingress apply -e dev
kedgr deploy -e dev --version credit-check=v0.1.0 `
  --version decision-engine=v0.1.0 `
  --version underwriting-webapp=v0.1.0
```
:::

`ingress apply` creates the tunnel. `deploy` starts the five apps in order. It waits until KurrentDB, the workers and the
web app are healthy, but it can end while Automated Applicants is still submitting. That one has no `--version`, because
its Compose file names the image.

Look at the result:

```sh
kedgr ps -e dev
kedgr ingress status -e dev
kedgr logs automated-applicants -e dev
```

The last one should end with "All loan requests have been appended to the stream." If it does not yet, wait a few seconds
and run it again. Then open the address of the web app and follow [Try it out](/run/try-it) there.

## Everyday tasks

**Deploy a new version.** Push an image with a new tag, then deploy that one app. The others stay as they are:

```sh
kedgr deploy credit-check -e dev --version v0.1.1
```

**Submit four more applications.** Automated Applicants ends when it is done. Restart it to run it once more:

```sh
kedgr restart automated-applicants -e dev
```

**Read the logs.** `--follow` keeps printing new lines until you press Ctrl+C:

```sh
kedgr logs decision-engine -e dev --follow
```

**After KurrentDB restarted,** you don't have to do anything. The workers and the web app subscribe again by themselves.
The log of a worker shows it, with "dropped; resubscribing" while KurrentDB was away and "Subscribed to" afterwards:

```sh
kedgr logs credit-check -e dev
```

**Remove everything.** This deletes the events as well. `--dry-run` shows the plan first:

```sh
kedgr destroy -e dev --confirm loan-application/dev --volumes --allow-recreate --tunnel --dry-run
kedgr destroy -e dev --confirm loan-application/dev --volumes --allow-recreate --tunnel
```

::: details Deeper: the `prod` environment
`kedgr.prod.yml` says `protected: true` and nothing more. The agent of a protected environment accepts an image only by
its digest, such as `sha256:4f2a…`. A tag can be moved to another image later, a digest cannot. If you type a tag, the
CLI looks up its digest, shows it to you and asks before it deploys. The file has no `hostnames` and no `ingress`, so as
it is, nobody outside the server can open the web app there. Copy those two parts from `kedgr.dev.yml` and give them an
address of their own.
:::

<div class="deeper">

**Go deeper:** [Kedgr's user guide](https://github.com/fredimachado/kedgr/blob/main/docs/user-guide.md) covers every
command. NCafe's [Deploy with Kedgr](https://fredimachado.github.io/NCafe/run/kedgr) shows a larger manifest, with
passwords, logins in front of the admin pages, and telemetry.

</div>
