# The big picture

::: tip In short
The sample is four programs and one database. The programs never call each other. Each one adds events to KurrentDB, and
KurrentDB tells the others about them. Read this page to know who writes which event, who reads it, and what each piece
is for.
:::

## The pieces

```mermaid
flowchart TB
  A["Automated Applicants"]
  K[("KurrentDB<br/>one stream per application")]
  C["Credit Check"]
  D["Decision Engine"]
  U["Underwriting<br/>the web app"]
  B["Your browser"]

  A -- "writes applications" --> K
  K <-- "reads applications,<br/>writes scores" --> C
  K <-- "reads scores,<br/>writes decisions<br/>and referrals" --> D
  K <-- "reads every event,<br/>writes the underwriter's<br/>decision" --> U
  U <-- "pages and live updates" --> B
```

No arrow goes from one of the four programs straight to another. Each of them talks only to KurrentDB.

| Piece | What it is | What it does |
|---|---|---|
| [Automated Applicants](/services/automated-applicants) | A program that runs once and stops | Submits four fictional applications, one per second |
| [Credit Check](/services/credit-check) | A [worker](https://learn.microsoft.com/dotnet/core/extensions/workers), a program that runs in the background with no screen | Gives every new application a score |
| [Decision Engine](/services/decision-engine) | Another worker | Turns a score into a decision, or refers the application to a person |
| [Underwriting](/services/underwriting/) | A web app | Lists every application, takes the underwriter's decision, and can submit an application for you |
| [KurrentDB](https://www.kurrent.io/) | An event store, a database made for events | Keeps every event and passes new ones on |

A fifth program, the [AppHost](/services/apphost), starts all of this on your machine with one command. It is a
tool for development and plays no part in handling applications.

## Who writes what

Five kinds of event tell the whole story. Their names are in the past tense, because an event is something that already
happened.

| Event | What it says | Added by | Acted on by |
|---|---|---|---|
| `LoanRequested` | Someone asked for a loan | Automated Applicants, or the web app when you simulate one | Credit Check |
| `CreditChecked` | The score is known | Credit Check | Decision Engine |
| `ManualApprovalRequired` | A person has to decide | Decision Engine | An underwriter, in the web app |
| `LoanApproved` | The answer is yes | Decision Engine, or the web app for a person's decision | Nobody. The story is over. |
| `LoanDenied` | The answer is no | Decision Engine, or the web app for a person's decision | Nobody. The story is over. |

The web app also reads all five, because it shows every application at every step.

## The programs never call each other

You might expect Credit Check to call Decision Engine when it has a score. It doesn't. Credit Check does not know that
Decision Engine exists. It adds `CreditChecked` to the application's stream and moves on to the next application.

Think of the paper folder again. The credit desk does not walk over to the decision desk and wait there for an answer.
It puts its sheet in the folder, and the folder goes to whoever deals with scores.

This has three effects you can see for yourself:

- **A program can be stopped.** While Credit Check is stopped, new applications still come in. They wait in KurrentDB.
  When it starts again, it works through them.
- **A new reader needs no change to the others.** You could add a fifth program that reads `LoanDenied` and writes a
  letter to the applicant. The other four would never know.
- **Nothing waits for the end of the story.** Submitting an application answers at once. The score and the decision
  arrive afterwards, and the page changes when they do.

It also has a cost. No single place in the code describes the whole route. To know what follows a `CreditChecked`, you
have to know who reads it, which is why the table above matters.

<div class="deeper">

**Go deeper:** [Services that react to events](/concepts/event-driven-services) compares this design with direct calls
and with a program that directs all the others.

</div>

## Two ways to read events

The programs read from KurrentDB in two different ways, and the difference explains a lot of what you will see.

**Credit Check and Decision Engine work through a to-do list.** KurrentDB hands them one event after another and
remembers which ones are done. A worker says "done" after each event. If it stops, the list waits where it was. This is
a [persistent subscription](/concepts/persistent-subscriptions).

**The web app reads the whole archive.** Each time it starts, it reads every application's events from the first one,
builds its list in memory, and then keeps listening for new events. Nothing about its place in the archive is stored
anywhere. This is a [catch-up subscription](/concepts/catch-up-subscriptions).

A to-do list suits work that must be done once. Reading the archive suits a list that anybody can build again.

## Where each piece lives in the code

| Folder | Contents |
|---|---|
| `src/LoanApplication.EventSourcing.AutomatedApplicants` | Automated Applicants |
| `src/LoanApplication.EventSourcing.CreditCheck` | Credit Check |
| `src/LoanApplication.EventSourcing.DecisionEngine` | Decision Engine |
| `src/LoanApplication.EventSourcing.Underwriting.WebApp` | The web app: its API, its pages and their JavaScript |
| `src/LoanApplication.EventSourcing.Shared` | The five events, and the code that turns them into stored data and back |
| `src/LoanApplication.EventSourcing.AppHost` | The program that starts everything on your machine |
| `src/LoanApplication.EventSourcing.ServiceDefaults` | Logging, health checks and other settings every program shares |

All four programs use the `Shared` project, so they agree on what each event looks like. The
[project map](/reference/project-map) lists every folder.

## Where to go next

- [Follow one application](/guide/follow-an-application) shows these pieces working together, step by step.
- [The ideas in plain words](/guide/key-ideas) explains every idea on this page in a paragraph each.
