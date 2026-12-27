# When to add a message broker

::: tip In short
The four programs of this sample talk through one shared event store. That is a good choice for a small system that one
team owns. It stops being one when another team or another system wants to know what happened. Then you publish separate
messages through a message broker and keep your own events private. This page shows where the line is and how to cross it.
:::

## The filing room and the post

Inside the loan department, everyone may walk into the filing room and read any folder. They know the forms, because they
designed them together.

One day the payout department needs to know which loans were approved. You could give them a key to the filing room. Then
they would read every folder, see every national ID, and complain whenever you changed a form. Or you could send them a
letter for each approved loan, with only what they need: reference, amount, date. The letter goes out by post, and you
can reorganize your folders as you like.

The filing room is the event store. The post is a **message broker**, a program that takes messages from one side and
keeps them until the other side has received them. [RabbitMQ](https://www.rabbitmq.com/) is a well-known one.

## What the sample does

All four programs connect to the same KurrentDB and use the same classes from
[`LoanApplication.EventSourcing.Shared`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared).
Credit Check reads `LoanRequested` straight from the store and appends `CreditChecked` to the stream of the same
application.

This has real advantages:

- There is one place to run, back up and look into.
- The whole story of an application is in one stream, in order.
- A step and its record are a single write. Nothing can be stored but not announced.
- KurrentDB keeps a position for each worker, so waiting, retrying and parking come with it.

The price is that the programs are tied together. A change to `CreditChecked` touches the Decision Engine and the web app
at the same moment. The four are separate programs, but in this respect they are **one system**. As long as one team
changes and deploys them together, that is fine.

## Signs that you have outgrown it

- Another team wants to read your events. From then on, you cannot change them without asking.
- A system needs to know that something happened, but must not see all the data. Your events contain names, addresses and
  national IDs.
- The other side is not written in .NET, or cannot connect to KurrentDB.
- You no longer dare to change an event, because you do not know who reads it.

High volume alone is not on this list. [More load](/beyond/scaling) has simpler answers for that.

## Your events and their messages

What you send out is not a copy of what you store. The two have different jobs:

| | Stored event | Message to others |
|---|---|---|
| Example | `LoanApproved` | `LoanApprovedMessage` |
| Written for | Your own programs | Other teams |
| Contains | Everything you need to know later | Only what they need |
| Changes | When your code needs it | Rarely, and announced in advance |
| Lifetime | For ever | Until it has been handled |

A message for others is often called an **integration event**. The event as stored can have a `Reason` such as "Score of 8
is high enough." The payout department has no business with the score, so the message leaves it out.

## Publish without losing anything

The obvious code appends `LoanApproved` and then publishes the message. If the program stops between the two, the loan is
approved and nobody pays it out. Turn the order around, and money may go out for an approval that was never stored. This
is called the **dual-write problem**.

The solution is the [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html). You store
only once, and a second program reads what was stored and publishes it. With an event store you already have the first
half, because the stored events are the list of things to announce.

```mermaid
flowchart TB
  A["Decision Engine or Underwriting"] -- "append LoanApproved" --> K[("KurrentDB")]
  K -- "$et-LoanApproved" --> P["Publisher<br/>a new worker"]
  P -- "LoanApprovedMessage" --> B["Message broker"]
  B --> Q1["Queue of Payouts"]
  B --> Q2["Queue of Letters"]
```

::: warning Not built
The publisher, the broker, Payouts and Letters are examples. None of them is in the repository.
:::

The publisher would look much like Credit Check: a persistent subscription, one handler, one ack. The order inside the
handler is what matters. Publish first, wait until the broker confirms, then ack. If the program stops in between,
KurrentDB delivers the event again and the message goes out twice.

So every receiver must cope with a duplicate. The payout department has to check "did I already pay loan 4711?" before
it pays. A delivery that happens **at least once** is the usual promise, both here and with brokers.

::: details Deeper: what a broker gives you that KurrentDB does not
KurrentDB has subscriptions, retries and parking, so why a second product? The difference is who is in charge. With a
broker, each receiver owns its queue. It can be slow, stopped or badly written, and the sender does not notice. The
receiver has rights to its own queue and to nothing else. It needs no connection to your database, and there are clients
for almost every language.

What a broker usually lacks is the memory. A queue forgets a message once it has been handled, so a new receiver starts
with an empty queue. A subscription to an event store can start from the first event ever stored.
:::

## What it costs

A broker is one more thing to install, watch, update and secure. There are now two places where work can get stuck: a
parked event in KurrentDB and a message in the broker's **dead-letter queue**, the tray for messages nobody could
handle. A delay between storing and receiving becomes normal. And a message that others read is a promise you have to
keep.

Pay that price when there is a real second party. Four programs by one team are not a reason.

## A project that does this

[NCafe](https://fredimachado.github.io/NCafe/) is a sample by the same author about a café with three services. Each has
its own events, they exchange messages through RabbitMQ, and a relay publishes from the event store in the way described
above. These pages show the code:

- [Messaging with RabbitMQ](https://fredimachado.github.io/NCafe/concepts/messaging)
- [The outbox](https://fredimachado.github.io/NCafe/concepts/outbox)

## What this project would add first

Nothing, as long as it stays one loan desk. If a payout service came along, the first step would be to write down
`LoanApprovedMessage`, with the application's id, the amount and the time. The publisher and the broker come after that.
The message is the part that is hard to change later.

## Learn more

- Microservices.io, [Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- Microsoft, [Asynchronous messaging options](https://learn.microsoft.com/azure/architecture/guide/technology-choices/messaging)
- RabbitMQ, [Reliability guide](https://www.rabbitmq.com/docs/reliability)
