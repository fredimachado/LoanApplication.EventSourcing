# HTTP API and hub

::: tip In short
The web app has four API endpoints under `/api/applications`, one SignalR hub, two pages and two health addresses. This
page lists each with its request, every answer and the exact error text. [HTTP APIs](/concepts/http-apis) explains why the
status codes are what they are.
:::

## Addresses

Under [Aspire](/run/aspire), the web app answers at `https://localhost:7061` and `http://localhost:5285`. The second
redirects to the first, with status `307`. [Ports and URLs](/reference/ports) has the other ways to run it. The tables
below leave the address out.

To call the API with [curl](https://curl.se/) you can use the HTTPS address directly:

```sh
curl https://localhost:7061/api/applications
```

If curl does not trust the development certificate, add `-k`. It switches the certificate check off, which is acceptable
for your own machine and nowhere else.

No endpoint asks who you are. [Security in a real system](/beyond/security) covers what is missing.

## Endpoints

| Endpoint | What it does | Answers |
|---|---|---|
| `GET /api/applications` | All applications | 200, 503 |
| `GET /api/applications/{id}` | One application | 200, 404, 503 |
| `POST /api/applications/{id}/decision` | An underwriter's decision | 202, 400, 404, 409, 415, 503 |
| `POST /api/applications/simulate` | Submits a made-up application | 202 |

Property names are in camelCase, so they begin with a small letter. Enums are written by name. Errors that the API itself
reports have one form:

```json
{ "error": "Read model is still loading" }
```

Any endpoint can also answer `500`. For the two that write, that happens when KurrentDB cannot be reached.
[Errors without the error form](#errors-without-the-error-form) has the details.

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

## `GET /api/applications`

Returns every application, the most recently changed first. There is no paging and no filter.

**200** with an array of applications:

```json
[
  {
    "id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
    "applicantName": "Alice Spencer",
    "nationalId": "1234567890",
    "city": "Some City",
    "state": "Queensland",
    "loanAmount": 10000,
    "creditScore": 6,
    "status": "PendingManualReview",
    "decisionType": null,
    "decidedBy": null,
    "reason": "Score of 6 requires manual approval.",
    "submittedAt": "2026-12-27T05:48:09.1265029+00:00",
    "lastUpdatedAt": "2026-12-27T05:48:09.6035518+00:00",
    "streamRevision": 2,
    "history": [
      {
        "type": "LoanRequested",
        "revision": 0,
        "timestamp": "2026-12-27T05:48:09.1265029+00:00",
        "summary": "Alice Spencer requested $10,000"
      },
      {
        "type": "CreditChecked",
        "revision": 1,
        "timestamp": "2026-12-27T05:48:09.4410217+00:00",
        "summary": "Credit score 6"
      },
      {
        "type": "ManualApprovalRequired",
        "revision": 2,
        "timestamp": "2026-12-27T05:48:09.6035518+00:00",
        "summary": "Manual review required: Score of 6 requires manual approval."
      }
    ]
  }
]
```

If there are no applications, the array is empty.

**503** with `Read model is still loading`, when the web app has not finished reading the history within 10 seconds of the
request.

### Fields of an application

| Field | Type | Content |
|---|---|---|
| `id` | GUID | The application's id |
| `applicantName`, `nationalId`, `city`, `state` | text | From `LoanRequested`. The street is not included. |
| `loanAmount` | number | The amount asked for |
| `creditScore` | number or `null` | `null` until the score is known |
| `status` | text | See the next table |
| `decisionType` | `"Automatic"`, `"Manual"` or `null` | How it was decided. `null` until then, also during a referral. |
| `decidedBy` | text or `null` | `DECISION_ENGINE` or the underwriter's name |
| `reason` | text or `null` | The reason for the latest referral or decision |
| `submittedAt`, `lastUpdatedAt` | date and time | The times of the first and the latest event |
| `streamRevision` | number | The revision of the latest event |
| `history` | array | One entry per event, oldest first |

| `status` | After which event | Shown on the page as |
|---|---|---|
| `Submitted` | `LoanRequested` | Submitted |
| `CreditChecked` | `CreditChecked` | Credit checked |
| `PendingManualReview` | `ManualApprovalRequired` | Needs review |
| `Approved` | `LoanApproved` | Approved |
| `Denied` | `LoanDenied` | Denied |

## `GET /api/applications/{id}`

Returns one application. `{id}` is the GUID, with or without hyphens.

| Answer | When | Body |
|---|---|---|
| 200 | The application exists | One application, in the form above |
| 404 | No application has this id, or `{id}` is not a GUID | Empty |
| 503 | The history is not read yet, after 10 seconds | `Read model is still loading` |

An application that was submitted a moment ago can also give `404`, until its event has reached the web app's list.

## `POST /api/applications/{id}/decision`

Records an underwriter's decision about an application that is waiting for one.

```json
{
  "decision": "Approve",
  "underwriter": "Priya Shah",
  "reason": "Stable income for ten years."
}
```

| Field | Required | Content |
|---|---|---|
| `decision` | Yes | `"Approve"` or `"Deny"`, in upper or lower case. The numbers `0` and `1` mean the same. |
| `underwriter` | Yes | Any text that is not only spaces. Spaces around it are removed. |
| `reason` | Yes | The same |

The checks run in the order of this table, and the first that fails gives the answer:

| Answer | When | Body |
|---|---|---|
| 415 | The request is not sent as `application/json` | No error form |
| 400 | No body, broken JSON, or a `decision` that is no known word | No error form |
| 503 | The history is not read yet, after 10 seconds | `Read model is still loading` |
| 400 | `decision` is missing or `null` | `Choose Approve or Deny.` |
| 404 | No application has this id | Empty |
| 409 | The status is not `PendingManualReview` | `This application is no longer waiting for manual review.` |
| 400 | `underwriter` or `reason` is missing or blank | `Enter an underwriter name and a reason.` |
| 400 | `decision` is a number that stands for nothing, such as `7` | `Choose Approve or Deny.` |
| 409 | The stream has moved on since the list was updated | `This application changed while you were deciding. Refresh and try again.` |
| 202 | The event is stored | The application's id |

The body of the `202`:

```json
{ "id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90" }
```

`202` means that the event is in KurrentDB. The list follows a moment later, so a `GET` right after it can still show the
old status. [Manual decisions](/services/underwriting/manual-decision) follows the request through the code.

::: details Deeper: a number that is no decision
`"decision": 7` passes the JSON check, because .NET accepts any number for an enum. So the rule for manual decisions looks
again, after its other checks. That is why `7` for an application that nobody has gives `404`, and not `400`.
:::

## `POST /api/applications/simulate`

Submits an application for one of eight made-up people. The request has no body. The amount is random, from 5,000 to
50,000 in steps of 500.

**202** with the id of the new application:

```json
{ "id": "8a4b0e52-3c1f-4a86-b0d7-64e1f2a95d13" }
```

It does not wait for the history to be read, so it works while the others still answer `503`.

## Errors without the error form

Some errors come from ASP.NET Core, before or outside the API's own code. They do not have the `error` field:

| Error | In Development | In other environments |
|---|---|---|
| 400 for a body that cannot be read | ASP.NET Core's error page with details | Empty |
| 415 for another content type | ASP.NET Core's error page with details | Empty |
| 500 for an exception | ASP.NET Core's error page with details | The page `/Error` as HTML, with a request id |

The Applications page handles both kinds. If an answer has no `error` text, it shows `The server answered 500.` with the
number it got, or `This application was not found.` for a `404`.

## The hub

| | |
|---|---|
| Address | `/underwritingHub` |
| Technology | [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction) with its JSON format |
| Methods a browser can call | None |
| Messages it sends | `ApplicationChanged` |
| Who receives them | Every connected browser |

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingHub.cs)

### ApplicationChanged

Sent once for every event that changes an application, after the web app has read the history. The message has one
argument:

```json
{
  "application": {
    "id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
    "status": "CreditChecked",
    "streamRevision": 1
  },
  "event": {
    "type": "CreditChecked",
    "revision": 1,
    "timestamp": "2026-12-27T05:48:09.4410217+00:00",
    "summary": "Credit score 6"
  }
}
```

`application` is shortened here. It has all the fields of an application in the API, the history included. `event` is the
newest entry of that history.

Messages are not stored. A browser that was not connected does not get them later, and has to fetch the list again.
[Live updates](/concepts/real-time) explains it.

## Pages

| Address | Page |
|---|---|
| `/` | **Applications**, also at `/Index` |
| `/Flow` | **How it works** |
| `/Error` | The error page outside Development |

## Health

| Address | Answers | Where |
|---|---|---|
| `GET /health` | 200 with the text `Healthy`, or 503 with `Unhealthy` when KurrentDB cannot be read | Web app, Credit Check, Decision Engine |
| `GET /alive` | 200 with `Healthy` while the program runs | The same three, only in Development |

Automated Applicants has no web server and no health address.
[AppHost and service defaults](/services/apphost) says what these answers mean and what they leave out.
