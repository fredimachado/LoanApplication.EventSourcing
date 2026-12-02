# Loans Application - Event Sourcing Sample

This .NET sample demonstrates event sourcing with KurrentDB by simulating how loan applications move from submission through a credit check to an automatic decision or a referral for manual review. It uses fictional applicants and simulated credit scores.

Inspired by the [Kurrent loan application sample in Python](https://github.com/kurrent-io/samples/tree/main/LoanApplication/Python).

## How a loan application moves through the system

1. **Automated Applicants** submits four predefined sample applications each time it runs, assigns each a fresh ID, and exits. Each application starts with a `LoanRequested` event.
2. **Credit Check** listens for `LoanRequested` events, generates a random score from 1 to 9, and records it as a `CreditChecked` event.
3. **Decision Engine** listens for `CreditChecked` events and records an outcome based on the score.

   | Credit score | Outcome | Event |
   | --- | --- | --- |
   | 1–4 | Automatically denied | `LoanDenied` |
   | 5–6 | Referred for manual review | `ManualApprovalRequired` |
   | 7–9 | Automatically approved | `LoanApproved` |

4. **Underwriting Web App** keeps a view of every application and its events. SignalR pushes each change to open browser tabs as an `ApplicationChanged` message. For an application referred for manual review, an underwriter approves or denies it through `POST /api/applications/{id}/decision` with a decision (`Approve` or `Deny`), their name and a reason. The web app records the decision as a `LoanApproved` or `LoanDenied` event with `DecisionType.Manual` and the underwriter's name as `Responsible`. `POST /api/applications/simulate` submits a `LoanRequested` for a random sample applicant, so you can watch an application go through the flow without restarting Automated Applicants.

## How event sourcing works here

KurrentDB stores one event stream per application, named `loanRequest-<id>` using the application ID without hyphens. Each step appends an event to the same stream, so you can read the application’s history in order. For example, a score of 8 produces `LoanRequested` → `CreditChecked` → `LoanApproved`.

The workers hand off work asynchronously through KurrentDB. Credit Check and Decision Engine each use a persistent subscription to the event type they handle.

The Underwriting Web App builds its view with a catch-up subscription instead. It reads every `loanRequest-*` stream from the start of the log each time it starts, so the view is rebuilt from KurrentDB after a restart, then keeps following new events. Its API answers once that replay has finished, or returns 503 while it is still loading. It no longer uses the `underwriting` persistent subscription group on `$et-ManualApprovalRequired` that earlier versions created; that group can stay on the server or be deleted.

A manual decision is appended only if the application's stream is still at the revision the web app last saw. If two underwriters decide at the same time, KurrentDB accepts the first and rejects the second, and the API returns 409.

## Try the sample locally

Install the .NET 11 SDK and start Docker. From the repository root, run the Aspire AppHost to start KurrentDB and the four services.

```sh
dotnet run --project src/LoanApplication.EventSourcing.AppHost/LoanApplication.EventSourcing.AppHost.csproj
```

Open the `underwriting-webapp` endpoint from the Aspire dashboard. The Applications page lists every application, including the ones the Decision Engine approved or denied automatically, and updates live. Click **Simulate application** to submit a new one and watch its status change. Click an application to see its event stream; for one that needs review, enter your name and a reason, then approve or deny it.

![The Applications page, with summary tiles, status filters and the list of applications with their credit scores and decisions](docs/images/applications.png)

Open **How it works** to watch applications travel through the system live. Each event is a coloured dot that moves from the service that appended it, through the application's `loanRequest-<id>` stream in KurrentDB, to the next reader: the `credit-check` or `decision-engine` persistent subscription group (reading `$et-LoanRequested` or `$et-CreditChecked`), or this web app's catch-up subscription. It ends at Approved or Denied. A caption and an event log explain each step. Switch between the 2D view (SVG) and the 3D view (three.js, vendored under `wwwroot/lib/three` so the page works offline).

![The How it works page in 2D while Automated Applicants submits its four applications: each event travels through KurrentDB to Credit Check and the Decision Engine, ending at Approved, Denied or the underwriter](docs/images/how-it-works.gif)

## Deploy with Berthy

[Berthy](https://berthy.pages.dev/) deploys the sample to a server using the `berthy*.yml` manifests in the repository root.

If `dev` needs an agent, run the setup command from the repository root with your SSH user and the server’s private IP address.

```powershell
berthy setup -e dev --host ops@10.0.0.5 --listen 10.0.0.5:7710
```

Publish the four images to GHCR using credentials with permission to push to the packages. This PowerShell example targets an x64 Linux server.

```powershell
docker login ghcr.io --username fredimachado
$images = [ordered]@{
    'automated-applicants' = 'AutomatedApplicants'
    'credit-check' = 'CreditCheck'
    'decision-engine' = 'DecisionEngine'
    'underwriting-webapp' = 'Underwriting.WebApp'
}
foreach ($app in $images.Keys) {
    $dockerfile = "src/LoanApplication.EventSourcing.$($images[$app])/Dockerfile"
    docker buildx build --platform linux/amd64 --push -f $dockerfile -t "ghcr.io/fredimachado/loan-application-${app}:v0.1.0" .
    if ($LASTEXITCODE -ne 0) { throw "Build or push failed for $app" }
}
```

Store a GHCR token that can pull all four images. The dev overlay publishes Underwriting at [loan-dev.skynet.homes](https://loan-dev.skynet.homes) through a Berthy-managed Cloudflare Tunnel. If the `loan-application/dev` context does not already have your Cloudflare token, store the existing token with `berthy secret set CLOUDFLARE_API_TOKEN -e dev`. It needs permission to edit the account’s tunnels and DNS for `skynet.homes`.

```powershell
berthy secret set GHCR_TOKEN --registry ghcr.io -e dev
berthy config validate -e dev
berthy ingress apply -e dev
berthy deploy -e dev --version credit-check=v0.1.0 --version decision-engine=v0.1.0 --version underwriting-webapp=v0.1.0
berthy ingress status -e dev
berthy logs automated-applicants -e dev
```

A full deploy starts KurrentDB first, then the workers and web app, then AutomatedApplicants. Berthy may finish the deploy while the seed is still running. For later releases, update the seed image reference in `deploy/automated-applicants.yml` when it changes. Deploy individual image apps for updates that should leave the seed job alone.

KurrentDB stores events in a named volume on the private environment network. The published dev web UI has no application sign-in and is intended for sample data.

The `prod` overlay is for a protected Berthy environment. Use image digests in place of tags for the three `--version` flags and store the registry token in `prod` as well.

### Generate more sample applications

After the first deploy to `dev`, restart AutomatedApplicants to submit four more sample loan applications with fresh IDs. The one-shot job exits after each batch.

```powershell
berthy restart automated-applicants -e dev
berthy logs automated-applicants -e dev
```

Look for `All loan requests have been appended to the stream.` in the latest logs to confirm the batch completed.
