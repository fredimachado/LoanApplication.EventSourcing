# Follow one application

::: tip In short
Mia Tanaka asks for a loan of $15,000. This page follows that application from the click that submits it to the
decision, one stored event at a time. Then it shows the other two ways the story can end, and what happens when a
program stops in the middle.
:::

## Watch it move

The web app has a page called **How it works** that draws this journey live. In the recording below, Automated Applicants
submits its four applications. Each dot is one event of one application, moving from the program that wrote it, into
KurrentDB, and on to whoever acts on it next.

![The How it works page: events travel as colored dots from the applicants into KurrentDB, on to Credit Check and Decision Engine, and end at Approved, Denied or the underwriter, while an event log on the right explains each step](/images/how-it-works.gif)

## From request to decision

Mia is one of the fictional people the web app uses when you click **Simulate application**. Here is what one click sets
off.

### The request

1. **The web app stores the first event.** It gives the application a new id and adds a `LoanRequested` event with Mia's
   name, address, national ID and the amount. The event is the first in a new stream, the list that belongs to this one
   application.
2. **The web app answers at once.** It says "accepted", which means "I have stored your request". It does not wait for a
   score or a decision.
3. **The page shows a new row.** The web app also reads every event that KurrentDB stores. It sees the `LoanRequested`
   it wrote itself a moment ago, adds the application to its list, and tells every open browser. The row says
   **Submitted**.

### The score

4. **KurrentDB hands the event to Credit Check.** Credit Check has asked for every `LoanRequested`. It does not know or
   care who wrote it.
5. **Credit Check adds the score.** It picks a random number from 1 to 9. Say it picks 8. It adds a `CreditChecked` event
   to Mia's stream, on the condition that nothing else has been added since the request.
6. **Credit Check says "done".** KurrentDB ticks the request off Credit Check's list. Meanwhile the web app has read
   `CreditChecked` too, so the row now says **Credit checked** and shows the score.

### The decision

7. **KurrentDB hands the score to Decision Engine.** Decision Engine has asked for every `CreditChecked`.
8. **Decision Engine applies its rule.** A score of 7 or more is approved. It adds a `LoanApproved` event that says the
   decision was automatic, that `DECISION_ENGINE` made it, and why: "Score of 8 is high enough."
9. **The row turns to Approved.** No program acts on `LoanApproved`, so the story ends here.

Mia's stream now holds three events, numbered from zero:

| Number | Event | Written by |
|---|---|---|
| 0 | `LoanRequested` | Underwriting, the web app |
| 1 | `CreditChecked`, score 8 | Credit Check |
| 2 | `LoanApproved`, automatic | Decision Engine |

The number is the event's place in the stream, called its **revision**. You see these numbers in the web app when you
open an application.

## The same story as a sequence

Solid arrows add an event to KurrentDB. Dashed arrows are KurrentDB passing an event on.

```mermaid
sequenceDiagram
  actor B as Your browser
  participant U as Underwriting
  participant K as KurrentDB
  participant C as Credit Check
  participant D as Decision Engine

  B->>U: Simulate application
  U->>K: LoanRequested
  U-->>B: accepted
  K-->>U: LoanRequested
  U-->>B: Submitted
  K-->>C: LoanRequested
  C->>K: CreditChecked, 8
  K-->>U: CreditChecked
  U-->>B: Credit checked
  K-->>D: CreditChecked
  D->>K: LoanApproved
  K-->>U: LoanApproved
  U-->>B: Approved
```

Credit Check and Decision Engine have no arrow between them. Each one only knows KurrentDB.

## The three endings

The score picks the ending. Since the scores are random and evenly spread, you can expect to see all three soon.

```mermaid
flowchart TB
  R["LoanRequested"] --> S["CreditChecked"]
  S -- "score 7 to 9" --> A["LoanApproved<br/>automatic"]
  S -- "score 1 to 4" --> N["LoanDenied<br/>automatic"]
  S -- "score 5 or 6" --> M["ManualApprovalRequired"]
  M -- "underwriter approves" --> MA["LoanApproved<br/>manual"]
  M -- "underwriter denies" --> MN["LoanDenied<br/>manual"]
```

**Approved by the software.** Scores of 7, 8 and 9. This is Mia's story above.

**Denied by the software.** Scores from 1 to 4. The steps are the same, and the last event is `LoanDenied`, with a
reason such as "Score of 3 is too low."

**Referred to a person.** Scores of 5 and 6. Decision Engine adds `ManualApprovalRequired`, and the row says **Needs
review**. The software is finished, and the application waits. Nothing reminds anyone and nothing runs out, so it can
wait forever.

An underwriter opens the application, reads its events, types their name and a reason, and clicks **Approve** or
**Deny**. The web app checks that the application is still waiting for a decision, then adds `LoanApproved` or
`LoanDenied`, marked as manual, with the underwriter's name and reason. That stream ends with four events instead of
three.

<div class="deeper">

**Go deeper:** [Decision Engine](/services/decision-engine) shows the score rules in the code.
[Manual decisions](/services/underwriting/manual-decision) follows an underwriter's click from the form to the stored
event.

</div>

## When something goes wrong

**Credit Check is stopped.** Mia's request is stored and the row says Submitted. It stays that way, because nobody adds
a score. When Credit Check starts again, KurrentDB hands it the waiting request and the story goes on.

**Two underwriters decide at the same moment.** Both have the same referral open. Both click. Each decision is added on
the condition that the stream has not changed since it was read. The first one is stored. The second is refused, and that
underwriter is told that the application has changed. The stream never holds two decisions from two people.

**The web app restarts.** Its list lives only in memory, so the restart empties it. The web app reads every stored event
again from the first one and ends up with the same list as before.

<div class="deeper">

**Go deeper:** [Break it yourself](/run/break-it) lets you cause all three.
[What happens when a part fails](/operations/failures) goes through every part and says what heals by itself.

</div>
