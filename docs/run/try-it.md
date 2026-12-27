# Try it out

::: tip In short
This is a guided tour for when the sample is running. You look at the applications that are already there, submit one,
read its events, and decide one yourself as the underwriter. Then you watch it all move on the How it works page, and do
the same from a terminal.
:::

## Before you start

Start the sample as [Run with Aspire](/run/aspire) shows. Then open the web app from the `underwriting-webapp` row of the
Aspire dashboard, or go to `https://localhost:7061`.

The page is called **Applications**. In the top right corner, a small label says **Live** when the page is connected to
the web app. While it says that, you never need to reload.

You are now standing behind the counter of the bank. Each row is one folder.

## 1. Look at the first four applications

Automated Applicants submitted four applications when the sample started: Alice Spencer, Bob Johnson, Charlie Brown and
Diana Prince, asking for $10,000, $15,000, $20,000 and $25,000. By the time you look, most of them have their result.

- The four tiles at the top count them: **Total**, **Needs review**, **Approved** and **Denied**. Approved and Denied
  also say how many were decided by the software ("Automatic") and how many by a person ("Manual").
- The buttons under the tiles filter the list. **In progress** shows applications that have no decision and no referral
  yet.
- The most recently changed application is always first.

An application that still says **Submitted** is waiting for its turn. Give it a few seconds. It doesn't matter which of
the programs was up first, as [Run with Aspire](/run/aspire#what-starts-and-in-what-order) explains.

## 2. Submit an application

1. Click **Simulate application**. The web app makes up an application for one of eight fictional people, for an amount
   between $5,000 and $50,000.
2. Watch the new row. It says **Submitted**, then **Credit checked** with a score, then **Approved**, **Denied** or
   **Needs review**. When nothing else is waiting, the steps follow each other so fast that you may only see the last.
3. Click the button five or six times in a row. Now you can see the steps. Each worker takes one application at a time
   and rests two seconds after each, so the applications line up. Open **In progress** to watch the line get shorter.

The rest of two seconds is there on purpose, in the code of both workers. It makes the flow visible to a person.

## 3. Read the folder

Click any row. A panel opens on the right with the facts of the application: the amount, the score, the national ID, the
place, when it was submitted, and the decision with its reason.

Under **Event stream** you see the folder itself. The name next to the title, such as `loanRequest-` followed by a long
id, is the name of the stream in KurrentDB. Below it is one entry per event:

| Entry | What it tells you |
|---|---|
| `#0 LoanRequested` | Who asked, and for how much |
| `#1 CreditChecked` | The score |
| `#2 LoanApproved`, `LoanDenied` or `ManualApprovalRequired` | What Decision Engine did with the score |

The number is the event's place in the stream. Everything else in the panel is worked out from these entries. Close the
panel with the cross, the Escape key, or a click outside it.

## 4. Decide an application yourself

Scores of 5 and 6 need a person. That is 2 out of 9 applications on average, so simulate a few more if you have none.

1. Click **Needs review** above the list, then click an application.
2. The panel now has a form called **Your decision**. Type your name in **Underwriter** and something in **Reason**, for
   example `Stable income`. Both are required.
3. Click **Approve** or **Deny**. Pressing Enter in the name field does nothing, so you cannot decide by accident.
4. The form disappears, and the event stream gets a new entry, `#3`, with your reason. The **Decision** fact now says
   **Manual** and your name.

Between the click and the new entry, the panel may show for a moment that the decision is recorded and that it is
waiting for the event. The web app has stored your decision at that point, but the page only believes what it reads back
from KurrentDB. [Eventual consistency](/concepts/consistency) explains why.

The browser remembers your name for the next decision. Nothing checks it: you can decide as anyone.

**See it live.** Open the web app in two windows side by side, and open the same waiting application in both. Decide in
one. The form disappears in the other too, without a reload.

## 5. Watch How it works

1. Click **How it works** at the top.
2. Click **Simulate application**. A dot with the applicant's initials leaves the applicants and moves into KurrentDB,
   then on to Credit Check. Every later dot of the same application has the same color.
3. Read the line under the picture, which says what just happened. The **Event log** on the right keeps the last 50.
4. Click **3D** for a three-dimensional view, if your browser supports [WebGL](https://developer.mozilla.org/docs/Web/API/WebGL_API).

The page only draws events that arrive while it is open. A new visit starts with an empty picture and a counter of zero,
whatever KurrentDB holds. To see many dots at once, start Automated Applicants again, as
[Run with Aspire](/run/aspire#four-more-applications) shows.

## 6. Do the same from a terminal

The buttons call a small HTTP API, and you can call it too. These examples use
[curl](https://curl.se/) in Bash or `Invoke-RestMethod` in PowerShell 7. The options `-k` and `-SkipCertificateCheck`
accept the development certificate.

Submit an application:

::: code-group
```sh [Bash]
curl -k -X POST https://localhost:7061/api/applications/simulate
```
```powershell [PowerShell]
Invoke-RestMethod https://localhost:7061/api/applications/simulate `
  -Method Post -SkipCertificateCheck
```
:::

The answer is the new application's id. Its status code is
[`202 Accepted`](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/202), which means that the request is
stored and that more will happen later:

```json
{"id":"5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34"}
```

Read that application, with your own id in place of this one:

::: code-group
```sh [Bash]
ID=5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34
curl -k https://localhost:7061/api/applications/$ID
```
```powershell [PowerShell]
$id = '5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34'
Invoke-RestMethod "https://localhost:7061/api/applications/$id" -SkipCertificateCheck
```
:::

You get the same data that the page shows. This is what a referral looks like, with line breaks added and most of the
`history` left out:

```json
{
  "id": "5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34",
  "applicantName": "Mia Tanaka",
  "nationalId": "1618033988",
  "city": "Melbourne",
  "state": "Victoria",
  "loanAmount": 15000,
  "creditScore": 6,
  "status": "PendingManualReview",
  "decisionType": null,
  "decidedBy": null,
  "reason": "Score of 6 requires manual approval.",
  "submittedAt": "2026-03-02T09:15:02.1184523+00:00",
  "lastUpdatedAt": "2026-03-02T09:15:02.2630917+00:00",
  "streamRevision": 2,
  "history": [
    {
      "type": "LoanRequested",
      "revision": 0,
      "timestamp": "2026-03-02T09:15:02.1184523+00:00",
      "summary": "Mia Tanaka requested $15,000"
    }
  ]
}
```

If its `status` is `PendingManualReview`, decide it:

::: code-group
```sh [Bash]
curl -k -X POST https://localhost:7061/api/applications/$ID/decision \
  -H "Content-Type: application/json" \
  -d '{"decision":"Approve","underwriter":"Ana","reason":"Stable income"}'
```
```powershell [PowerShell]
$body = @{ decision = 'Approve'; underwriter = 'Ana'; reason = 'Stable income' } |
  ConvertTo-Json
Invoke-RestMethod "https://localhost:7061/api/applications/$id/decision" `
  -Method Post -ContentType 'application/json' -Body $body -SkipCertificateCheck
```
:::

The answer is `202 Accepted` with the id. Send the same command again and you get
[`409 Conflict`](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/409) with "This application is no longer
waiting for manual review." Leave the reason empty for an application that is still waiting, and you get
`400 Bad Request` with "Enter an underwriter name and a reason."

`GET https://localhost:7061/api/applications` returns the whole list.

<div class="deeper">

**Go deeper:** [Look inside](/run/look-inside) shows the same application in KurrentDB and in the dashboard's traces.
[HTTP API and hub](/reference/http-api) lists every endpoint, field and status code.
[The Applications page](/services/underwriting/applications-page) explains the code behind the screen.

</div>
