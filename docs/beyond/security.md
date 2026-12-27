# Security in a real system

::: tip In short
The sample has no sign-in. Whoever can open the web app can read every application, decide it, and type any name as the
underwriter. The database accepts everyone who can reach it. For made-up people on your own machine that is fine. This
page says what a real loan desk would need, and in which order.
:::

## A signature anyone can write

In the paper bank, the last sheet of a folder carries a signature. It is worth something because the bank knows who may
sit at that desk and checks the badge at the door.

This sample has the sheet and the signature line, but no door and no badge. If I write "Jane Smith" on the line, the
folder says that Jane Smith approved the loan. The history is complete and dated, nobody ever edited it, and
it is wrong.

## What is open today

| Who | Can do this |
|---|---|
| Anyone who can open the web app | Read every application, including national IDs |
| The same | Approve or deny any referral, under any name |
| The same | Submit applications without a limit |
| Anyone who can reach KurrentDB | Read, add and delete everything |

The name comes straight from the browser:

```csharp
public sealed record DecisionRequest(DecisionOutcome? Decision,
    string? Underwriter, string? Reason);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

The server checks that the name is not empty and writes it into the event as `Responsible`. `Program.cs` does call
`UseAuthorization()`, but no page, endpoint or hub asks for anything, so it lets everybody through.

Two things are done well already, and worth keeping. The page puts all data into the browser as plain text, so a reason
that contains HTML is shown and not executed. And the rules are checked on the server, so changing the page in your
browser does not let you decide an application that is already decided.

::: warning If you put it on a server
Keep it to sample data, as the README says. A public address without a sign-in is a public address, also when nobody has
been told about it. [Deploy to a server](/run/kedgr) describes that setup.
:::

## First: know who it is

**Authentication** answers "who are you?". Do not build it yourself. A company usually has an identity provider, a
service that knows its staff, and the web app sends people there to sign in. The common standard for that is
[OpenID Connect](https://openid.net/developers/how-connect-works/), and
[ASP.NET Core supports it](https://learn.microsoft.com/aspnet/core/security/authentication/).

**Authorization** answers "are you allowed to do this?". Reading applications and deciding them are different rights.

::: warning Not built
This sketch is not in the repository. It shows only the parts that change.
:::

```csharp
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("decide", policy => policy.RequireRole("underwriter"));

// ...

api.MapPost("/{id:guid}/decision", async (Guid id, DecisionRequest request,
    ClaimsPrincipal user, /* ... */) =>
{
    // The name comes from the sign-in. DecisionRequest has no Underwriter field any more.
    var result = ManualDecision.Decide(store.Get(id), outcome, user.Identity?.Name,
        request.Reason, DateTimeOffset.UtcNow);
    // ...
}).RequireAuthorization("decide");

app.MapHub<UnderwritingHub>("/underwritingHub").RequireAuthorization();
```

The most important change is the smallest: the name no longer comes from the request. A field that the browser sends is a
claim, not a fact. The rule in `ManualDecision` stays as it is, since it already takes the name as a parameter.

Do not forget the last line. The [live updates](/concepts/real-time) send whole applications, national ID included, to
every connected browser. Protecting the API and leaving the hub open would protect nothing. The two
`GET` endpoints need `RequireAuthorization()` too.

::: details Deeper: names change, ids do not
`Responsible` is a name. People marry and change it, and two people can share one. A real system stores the stable id
from the identity provider next to the name. That is a new field on `LoanApproved` and `LoanDenied`, and old events will
not have it. [Changing events](/beyond/changing-events) explains how to add one.

Sign-in with cookies also brings a new kind of attack, where another website makes your browser send a request with your
cookie. ASP.NET Core has
[protection against it](https://learn.microsoft.com/aspnet/core/security/anti-request-forgery). Today there is no cookie
to abuse.
:::

## Then: rules for the people inside

Many losses in banks are caused by people who are allowed to be there. Some rules are easy to add now that the system
knows who is who:

- Nobody decides their own application, or one they submitted for a customer.
- Above a certain amount, two different underwriters must agree.
- Each underwriter has a limit.

All three belong in `ManualDecision`, where they can be [tested without a server](/concepts/business-rules).

## The database

KurrentDB is secure by default. The sample switches that off with one setting, `KURRENTDB_INSECURE`, so that you do not
need certificates to try it. Then it neither encrypts the connection nor asks who is calling.

On a server, [`.kedgr/compose/kurrentdb.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/compose/kurrentdb.yml) uses the same setting but publishes no port. Only
containers on the same private network can reach the database. That is one wall. If someone gets into any container
behind it, everything is open.

What to do about it:

1. Remove the insecure setting, and give KurrentDB a certificate, so that connections are encrypted and need a password.
2. Change the default passwords of the `admin` and `ops` users.
3. Give each program its own user with only the rights it needs, through KurrentDB's
   [access control lists](https://docs.kurrent.io/server/v26.1/security/user-authorization.html).
4. Keep the passwords out of the repository and out of the settings files.

::: details Deeper: what access rights cannot do with a shared stream
Rights in KurrentDB apply to a stream, not to an event type. All programs append to the same `loanRequest-<id>` streams.
So Credit Check needs the right to write there, and with it, Credit Check could also write a `LoanApproved`. Nothing in
the database can say "this user may append only `CreditChecked`".

If that matters, give each service its own streams, or put a service in front of the store that checks each write. It is
one more reason why sharing an event store is a choice for programs that
[trust each other](/beyond/message-brokers).

Also, the workers read `$et-` streams. Names that start with `$` belong to the system, and by default only administrators
may read those. A user for a worker needs that right explicitly.
:::

## Smaller holes

- **No limit on text.** Name and reason can be as long as the server accepts. Add a maximum length to the rule.
- **No limit on requests.** **Simulate application** can be called in a loop, and every event stays for ever. A real
  system has no such button. For other endpoints, ASP.NET Core has
  [rate limiting](https://learn.microsoft.com/aspnet/core/performance/rate-limit).
- **Personal data in many places.** The national ID is in two events, in the web app's memory and in every open browser.
  [Personal data in an event log](/beyond/personal-data) has the full list.

## What the events give you

There is good news. A bank needs an **audit log**, a record of who did what and when, and here it is not an extra: the
events are the record. Each decision is stored with a name, a reason and a time, and later steps cannot overwrite it.
What is missing is only the proof that the name is true. That is why the sign-in comes first.

## What this project would add first

1. Sign-in for the web app and the hub, with the underwriter's name taken from it.
2. A separate right for deciding.
3. KurrentDB with encryption and one user per program.
4. The rule that nobody decides their own application.

## Learn more

- Microsoft, [ASP.NET Core security topics](https://learn.microsoft.com/aspnet/core/security/)
- Microsoft, [Authentication and authorization in SignalR](https://learn.microsoft.com/aspnet/core/signalr/authn-and-authz)
- KurrentDB, [Security options](https://docs.kurrent.io/server/v26.1/security/security-options.html)
- OWASP, [Top 10 web application risks](https://owasp.org/www-project-top-ten/)
