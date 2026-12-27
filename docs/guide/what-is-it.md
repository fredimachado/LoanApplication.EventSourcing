# What is this sample?

::: tip In short
This sample is a pretend loan desk at a bank, written in .NET. Applications for a loan come in, get a credit score and
end up approved or denied, by the software or by a person. Everything that happens to an application is stored as a list
of events, and the list only ever grows. The sample exists to show what that way of storing data gives you and what it
costs.
:::

## A loan desk with paper folders

Imagine a small bank that works on paper. Each application for a loan has its own folder.

1. Someone asks for a loan and fills in a form with their name, address and the amount. The form is the first sheet in a
   new folder, with a date on it.
2. The folder goes to the **credit desk**. A clerk there works out a credit score, a number that says how likely this
   person is to pay the money back. The clerk writes the score on a new sheet, dates it and adds it to the folder.
3. The folder goes to the **decision desk**. A high score is approved. A low score is denied. A score in the middle
   needs a person's judgment. Whichever it is, the desk adds a dated sheet that says so.
4. A folder that needs judgment goes to an **underwriter**, the bank employee who weighs the risk of a loan. They read
   the folder, decide, and add the last sheet: approved or denied, who decided and why.

The bank has one firm rule. Staff only ever add a dated sheet. Nobody erases or replaces one.

That rule makes the folder worth more than its last page. If someone asks in six months why an application was
denied, the answer is in the folder: the score, the decision, the reason and the dates.

## The folder as software

Most software does not work like the folder. It keeps one row per application in a table, and each step overwrites the
row. The row says "Denied". It no longer says what it said before, unless someone thought of keeping that too.

This sample works like the folder. A sheet is an **event**, a stored record of something that happened. A folder is a
**stream**, the ordered list of events about one application. Storing events as the only record of the truth is called
[event sourcing](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing).

Each desk is a separate program:

| Program | Desk at the bank | What it adds to the folder |
|---|---|---|
| **Automated Applicants** | People asking for a loan | Four new applications each time it runs |
| **Credit Check** | The credit desk | A credit score from 1 to 9 |
| **Decision Engine** | The decision desk | Approved, denied, or "needs a person" |
| **Underwriting** | The underwriter's desk | The underwriter's own decision |

Underwriting is a web app, and it is the part you see. It lists every application, shows the events of each one, and
has the form where you play the underwriter.

The folders live in [KurrentDB](https://www.kurrent.io/), a database made for storing events. It was called
EventStoreDB before, and some names in the code still say so.

## Who it is for

You should be able to read a little C#. You do not need to know anything about events, streams or KurrentDB. Every page
starts with the idea in plain words and gets to the code after that, so you can stop when you have what you came for.

If you already know event sourcing, read on to the lower half of each page. That is where the exact settings, the races
and the trade-offs are.

## What you can learn from it

Each idea below has its own page under **Concepts**. You do not need to know any of them yet.

- [Event sourcing](/concepts/event-sourcing): keeping everything that happened instead of only the latest state.
- [Streams and event order](/concepts/streams): how the events of one application stay together and in order.
- [Services that react to events](/concepts/event-driven-services): programs that work together without calling each
  other.
- [Persistent subscriptions](/concepts/persistent-subscriptions) and
  [catch-up subscriptions](/concepts/catch-up-subscriptions): two ways to be told about new events.
- [Read models and projections](/concepts/read-models): turning a list of events into a page people can use.
- [Versions and conflicts](/concepts/concurrency): what happens when two underwriters decide at the same moment.
- [Duplicates, retries and parking](/concepts/delivery): what happens when a program stops halfway.
- [Live updates](/concepts/real-time): a page that changes by itself as events arrive.

## What it is not

This is sample code, written to be read and tried.

- **The people are fictional.** Their names, addresses and national IDs are made up.
- **The scores are random.** Credit Check picks a number from 1 to 9. It does not look at the person or the amount, so
  the same applicant can be approved today and denied tomorrow.
  [Calling a real credit bureau](/beyond/real-credit-checks) covers what a real check would need.
- **No money moves.** The story ends at the decision. Nothing pays out a loan or collects it back.
- **There is no sign-in.** Anyone who can open the web app can decide an application and type any name as the
  underwriter. [Security in a real system](/beyond/security) says what to add first.
- **The data is disposable.** On your machine, KurrentDB keeps its data inside a container with no separate storage, so
  the applications disappear when that container is replaced. [Reset the data](/operations/reset) explains when that
  happens.

The idea for the sample comes from
[Kurrent's loan application sample in Python](https://github.com/kurrent-io/samples/tree/main/LoanApplication/Python).

## Where to go next

- [The big picture](/guide/big-picture) shows the programs and how they connect.
- [Follow one application](/guide/follow-an-application) walks one application from request to decision.
- If you would rather try it first, go to [What to install](/run/prerequisites).
