# Decision Engine

::: tip In short
Decision Engine reads each credit score and writes down one of three answers: approved, denied, or "a person has to look
at this". The rule is two comparisons in one method. The rest of the program is the same as Credit Check, so this page
spends its time on the rule, its boundaries and the few places where the two programs differ.
:::

## A rule the bank wrote down once

Some decisions at the bank need no discussion. A very good score is approved, a poor one is denied, and only the folders
in between go to an underwriter, the person who judges loan applications. The bank wrote that rule on a card. A clerk
with the card can handle most folders alone.

Decision Engine is the clerk with the card:

| Credit score | Event it appends | What it means |
|---|---|---|
| 7, 8 or 9 | `LoanApproved` | Approved, nobody has to look |
| 5 or 6 | `ManualApprovalRequired` | A referral: an underwriter decides |
| 1 to 4 | `LoanDenied` | Denied, nobody has to look |

The scores are drawn evenly from 1 to 9. In the long run that sends 3 of every 9 applications to approved, 2 to an
underwriter and 4 to denied.

```mermaid
flowchart TB
  Checked["$et-CreditChecked<br/>every CreditChecked event"]
  DE{"Decision Engine<br/>score?"}
  Approved["LoanApproved"]
  Manual["ManualApprovalRequired"]
  Denied["LoanDenied"]
  Checked -->|"group decision-engine"| DE
  DE -->|"7 or more"| Approved
  DE -->|"5 or 6"| Manual
  DE -->|"4 or less"| Denied
```

## The rule in code

This is the heart of [`DecisionEngineService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/DecisionEngineService.cs). The event's other arguments are
shortened here:

```csharp
IEvent? decisionEvent = null;

if (@event.Score >= 7)
{
    decisionEvent = new LoanApproved(@event.Id, ...);
}
else if (@event.Score >= 5)
{
    decisionEvent = new ManualApprovalRequired(@event.Id, ...);
}
else
{
    decisionEvent = new LoanDenied(@event.Id, ...);
}
```

The order of the tests does part of the work. The second test does not say "5 or 6". It says "5 or more", and it is only
reached when the score is below 7.

All three events have the same fields: the application's id, a `DecisionType`, who is responsible, a reason and the time.
Decision Engine always fills in `DecisionType.Automatic` and the name `DECISION_ENGINE`. The reason is a short sentence
with the score in it:

- `Score of 8 is high enough.`
- `Score of 6 requires manual approval.`
- `Score of 3 is too low.`

The reason is there for the people who read the folder later. An event that only said "denied" would leave them
guessing, and the rule may have changed by then. The event keeps the answer that was given on that day, and the reason for it.

::: details What the rule does not look at
**The amount.** An application for 5,000 and one for 50,000 with the same score get the same answer. The score event does
not even contain the amount. To use it, Decision Engine would have to read the application's stream first.

**Scores outside 1 to 9.** Nothing checks the range. A score of 0 would be denied and a score of 12 approved. Credit
Check cannot produce either, but a real credit bureau uses another scale, and then these two numbers would have to
change. [Calling a real credit bureau](/beyond/real-credit-checks) covers that.

**The limits as settings.** 7 and 5 are written in the code. To change them, you change the code and restart the program.
Applications that already have a decision keep it, because nothing goes back over old events.
:::

## How it differs from Credit Check

The two programs were built from the same pattern. `Program.cs` differs only in the service's name and namespace. Both
services pass one method to `ConsumeAsync` in the shared project. It creates the group if there is none, subscribes,
hands over one event at a time and acknowledges it. [Credit Check](/services/credit-check) goes through those steps
slowly. These are the differences:

| | Credit Check | Decision Engine |
|---|---|---|
| Reads | `$et-LoanRequested` | `$et-CreditChecked` |
| Subscription group | `credit-check` | `decision-engine` |
| Method it passes to `ConsumeAsync` | `CheckCreditScore` | `DecideOnCreditScore` |
| Appends | Always `CreditChecked` | One of three events |
| Same input again | A new random score | The same answer |
| Writes a log line for each result | Yes | No, only for errors |

The fifth row is worth a second look. A program that gives the same answer for the same input is easier to live with.
If Decision Engine handles one score twice, the second answer cannot contradict the first. Credit Check has no such
luck, because it draws a new number each time.

The last row has a practical side. When you follow an application through the [logs](/run/look-inside), Credit Check prints
`Credit checked for ... with score ...`, and Decision Engine stays silent when all goes well. Look at the application's
stream or at the web app to see what it decided.

## Adding the decision to the stream

```csharp
await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [decisionEvent.Serialize()],
    cancellationToken: cancellationToken);
```

This is the end of `DecideOnCreditScore`. When it returns, `ConsumeAsync` acknowledges the event.

The score is normally the second event in the application's stream, so its revision is 1. The append says "add this only
if the last event is still number 1". If anything else has been added since, KurrentDB refuses, and the application
cannot end up with two decisions. [Versions and conflicts](/concepts/concurrency) explains the check.

The program never looks at the application's history. It trusts two things: that the event it was handed is a score, and
that KurrentDB will refuse the append if the story has moved on. That keeps it small. It also means that the rule can use
only what the score event contains.

After a referral, Decision Engine is finished with the application. It does not wait for the underwriter, and it does not
hear about the answer. The underwriter's `LoanApproved` or `LoanDenied` comes from the
[web app](/services/underwriting/manual-decision), with `DecisionType.Manual` and the person's own name.

## What happens at the edges

**The event cannot be read, or the append fails.** The event is parked, exactly as in Credit Check. The log says
`Failed to handle event 1 in 'loanRequest-…'; parking it.` with the exception. The application stays at **Credit checked**, and the page counts it
as in progress. [Parked events](/operations/parked-events) shows how to find it and hand it over again.

**The same score is delivered twice.** This happens when the program stops between the append and the ack. The second
append is refused, because the stream already holds the decision. The worker writes `Event 1 in 'loanRequest-…' was
already handled.` to the log, acknowledges the event and goes on. The application is fine, and nobody has to do anything.

**The group is new and the stream is not.** Like Credit Check, Decision Engine lets a new group begin at the first event
of its stream, `$et-CreditChecked`. Scores that were stored before the program ran for the first time get their decision
too.

**The subscription drops.** The program logs an error and subscribes again every two seconds, until it works. In the
meantime scores pile up in `$et-CreditChecked`, and applications stop at **Credit checked**. The group keeps its position
in KurrentDB, so the program then works through what it missed. If KurrentDB itself was restarted, some events may be
delivered twice. [What happens when a part fails](/operations/failures) explains when.

**Two events arrive together.** The second waits for the two-second pause of the first. The pause is there to make the
sample easy to watch, as in Credit Check.

::: details Why this is a program of its own
Two comparisons would fit into Credit Check. The sample keeps them apart to show how
[services work together through events](/concepts/event-driven-services). You can stop Decision Engine, score some
applications, start it again, and see it catch up. Neither program has the other's address.

There is a price. Two programs have to run, two groups have to exist, and an application can stop halfway. For a rule
this small, a real team might well choose one program. [What happens when a part fails](/operations/failures) lets you
see that price for yourself.
:::

<div class="deeper">

**Go deeper:** [Business rules](/concepts/business-rules) looks at where a rule like this one should live and how to test
it. [Manual decisions](/services/underwriting/manual-decision) follows a referral to its end.

</div>
