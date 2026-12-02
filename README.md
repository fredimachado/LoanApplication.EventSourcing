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

4. **Underwriting Web App** listens for `ManualApprovalRequired` events and adds each referral to a table. SignalR pushes new entries to open browser tabs. The table is read-only, so a referral is the last step implemented for applications that need manual review.

## How event sourcing works here

KurrentDB stores one event stream per application, named `loanRequest-<id>` using the application ID without hyphens. Each step appends an event to the same stream, so you can read the application’s history in order. For example, a score of 8 produces `LoanRequested` → `CreditChecked` → `LoanApproved`.

The services hand off work asynchronously through KurrentDB. Each consumer uses a persistent subscription to the event type it handles. The underwriting table is an in-memory view of the referrals the web app has received. It starts empty when the web app restarts. The recorded referrals remain in KurrentDB.

## Try the sample locally

Install the .NET 11 SDK and start Docker. From the repository root, run the Aspire AppHost to start KurrentDB and the four services.

```sh
dotnet run --project src/LoanApplication.EventSourcing.AppHost/LoanApplication.EventSourcing.AppHost.csproj
```

Open the `underwriting-webapp` endpoint from the Aspire dashboard to see referrals. The table can be empty if none of the sample applications score 5 or 6. The `credit-check` logs in the dashboard show application IDs and scores. Use an ID to find the full event history in KurrentDB.

## Deploy with Berthy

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
