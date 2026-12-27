# Observability

::: tip In short
Observability means that a running program tells you enough to answer questions about it from outside. The services here
send logs, metrics and traces with OpenTelemetry, and all but Automated Applicants answer a health check. This page shows
what each of the four is good for, what the shared `ServiceDefaults` project sets up, and what you will not see: one
trace for a whole loan application, and how much work is waiting.
:::

## Notes, counts and a tracking slip

The manager of the bank can't stand behind every clerk. To know how the day is going, there are four simple tools:

- **Notes.** Each clerk writes down what they do: "14:02, checked credit for Olivia, score 6". This is a **log**.
- **Counts.** How many folders came in this hour, how long people wait on average. These are **metrics**.
- **A tracking slip** clipped to one folder. Every desk stamps the time in and the time out. Afterwards you see where the
  folder spent its day. This is a **trace**.
- **A quick question** through the door: "All fine in there?" This is a **health check**.

| Question | Look at |
|---|---|
| Is something wrong? | Metrics, health |
| Where is it slow, or where did it stop? | Traces |
| What exactly happened? | Logs |

## What every service gets

[OpenTelemetry](https://opentelemetry.io/docs/what-is-opentelemetry/) is an open standard for logs, metrics and traces.
Programs write them in one format, and any tool that knows the format can show them. The sample sets it up once, in the
`ServiceDefaults` project, and each service calls one method, `AddServiceDefaults()`:

```csharp
builder.Services.AddOpenTelemetry()
    .WithMetrics(metrics =>
    {
        metrics.AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddRuntimeInstrumentation();
    })
    .WithTracing(tracing =>
    {
        tracing.AddSource(builder.Environment.ApplicationName)
            .AddAspNetCoreInstrumentation()
            // ...
            .AddHttpClientInstrumentation();
    });
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.ServiceDefaults/Extensions.cs)

**Instrumentation** is code that measures something for you. These lines switch on what .NET and its libraries already
offer: incoming and outgoing HTTP requests, memory, garbage collection. The KurrentDB client adds its own traces, which
`AddKurrentDBClient` switches on in each service's `Program.cs`.

The data is sent somewhere only if the setting `OTEL_EXPORTER_OTLP_ENDPOINT` has an address. Aspire sets it when it starts
the services, so everything lands in the Aspire dashboard. In a deployment you set it yourself, or the services send
nothing.

## Logs with names in them

```csharp
_logger.LogInformation("Credit checked for '{EventId}' with score '{CreditScore}'.", creditChecked.Id, creditChecked.Score);
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

This is not text with values pasted in. The names in braces are stored next to the message, as fields, so a tool can find
all lines with `CreditScore` 5, or everything about one `EventId`. That is called **structured logging**. Here
`EventId` is the id of the application, not of the event. Not every step leaves such a line: Decision Engine writes
nothing when it decides.

::: details Three things to know about the log
- **A score in the log is a stored score.** Credit Check writes the line above after the append. If the append is
  [refused](/concepts/delivery), there is no such line. If the two ever disagree, for example because the program stopped
  right after the append, believe the stream.
- **Problems are logged with the stream, not the application.** The lines "Failed to handle event…" and "…was already
  handled." come from code that both workers share. It knows no applications, so it writes the event's number and the
  name of its stream. The name contains the application's id, but without the hyphens.
- **The log holds ids, not people.** Automated Applicants writes only the id of each `LoanRequested`, without the name,
  the address or the national ID. Logs are copied to many places and are hard to clean, so personal data stays out. See
  [Personal data in an event log](/beyond/personal-data).
:::

## Traces: one trip, and where it ends

A **trace** is the record of one piece of work across programs. It consists of **spans**, each with a start, an end and
usually a parent. To connect spans in two programs, the first must pass its trace id to the second.

Between web services, the id travels in an HTTP header. Here the services don't call each other, so the id travels with the
event. When a service appends, the KurrentDB client writes `$traceId` and `$spanId` into the event's
[metadata](/concepts/storing-events). When another service receives that event, the client reads them and adds a span to
the same trace.

For an application made with the "Simulate application" button, that gives:

```mermaid
flowchart TB
  subgraph T1["Trace 1"]
    direction LR
    A["POST simulate"] --> B["Append LoanRequested"]
    B --> C["Received by Credit Check"]
    B --> D["Received by Underwriting"]
  end
  subgraph T2["Trace 2"]
    direction LR
    E["Append CreditChecked"] --> F["Received by Decision Engine"]
    E --> G["Received by Underwriting"]
  end
  subgraph T3["Trace 3"]
    direction LR
    H["Append the decision"] --> I["Received by Underwriting"]
  end
  T1 ~~~ T2 ~~~ T3
```

One loan application is three traces and not one. If a person has to decide, their request makes a fourth. The "received"
span marks a moment. It is over before the worker's own code runs, so when Credit Check appends the score a little later,
no trace is active, and the client starts a new one.

You can still follow an application through all of it. Its id is in the log line of Credit Check, and in the stream name on
every "append" span. It is a search instead of a click. Mind the two spellings: the logs write the id with hyphens, the
stream name without.

::: details Making it one trace
A worker could start its own span around its work, with the trace id from the event as the parent. The append inside would
then join the same trace. `ServiceDefaults` already listens for spans from a source named after the program, so a few
lines at the top of the handler would do. The repository doesn't have them.

It isn't always wanted. An underwriter may decide three days later, and a trace that lasts three days is hard to read in
most tools. A common answer is a new trace with a [link](https://opentelemetry.io/docs/concepts/signals/traces/#span-links)
back to the old one.
:::

::: details Old traces can grow when the web app starts
Underwriting reads every event again at each start. The client adds a "received" span for each of them, to the trace that
the event came from. So a restart can add spans to traces from last week. If a trace seems to have a very late last step,
look whether it is only a replay.
:::

## Health checks

A [health check](https://learn.microsoft.com/aspnet/core/host-and-deploy/health-checks) is an address that answers "am I
all right?". There are two, because there are two questions:

| Address | Asks | Fails when |
|---|---|---|
| `/health` | Can this service do its work? | KurrentDB can't be reached |
| `/alive` | Does the program still answer? | It hangs or is gone |

`/health` runs all the checks, including one that `AddKurrentDBClient` registers and that reads from KurrentDB. `/alive`
runs only the trivial one and exists only in development.

The two are apart for a reason. If KurrentDB is down, restarting Credit Check won't help. A tool that restarts whatever
fails `/health` would restart healthy programs over and over. "Not ready" should stop traffic, and only "not alive" should
cause a restart.

Automated Applicants has neither address. It has no web server, and it ends by itself after four applications.

::: warning Healthy is not the same as working
A worker's health check asks only whether KurrentDB answers. If the worker can't read its events and
[parks](/operations/parked-events) one after the other, it still says "Healthy", while the applications stand still. The
only sign of the problem is an error in the log for each of them, "Failed to handle event".
:::

::: details What a better check would ask
It would ask about the work and not about the connection. A worker could remember in a field when it last handled an event
without an error, and report "Unhealthy" when several in a row have failed.

Better still is to look from outside at the result: how many events wait in the group, how many are parked, how old is the
oldest application without a decision? Those numbers show a problem whatever its cause. The sample has none of them.
[What to watch in production](/beyond/monitoring) shows where to get them.
:::

<div class="deeper">

**Go deeper:** [Look inside](/run/look-inside) shows where to find all this in the Aspire dashboard and in KurrentDB, and
[AppHost and service defaults](/services/apphost) goes through the setup.

</div>

## Learn more

- OpenTelemetry, [What is OpenTelemetry?](https://opentelemetry.io/docs/what-is-opentelemetry/)
- Microsoft, [Distributed tracing in .NET](https://learn.microsoft.com/dotnet/core/diagnostics/distributed-tracing)
- KurrentDB, [Observability in the .NET client](https://docs.kurrent.io/clients/dotnet/v1.4/observability.html)
