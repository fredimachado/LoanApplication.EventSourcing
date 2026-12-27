# Automated Applicants

::: tip In short
Automated Applicants is the smallest program in the sample. It submits four fixed loan applications, one per second, and
then stops itself. Each application gets a new id and becomes the first event of a new stream in KurrentDB. Without this
program the bank would open with an empty counter.
:::

## Four people at the counter

Picture the bank on an ordinary morning. Four people walk up to the counter, one after the other. Each hands in a
filled-in form, and the clerk opens a new paper folder with that form as its first sheet. When the fourth person has
been served, nobody else comes.

That is the whole job of this program:

| Applicant | State | Amount asked for |
|---|---|---|
| Alice Spencer | Queensland | 10,000 |
| Bob Johnson | New South Wales | 15,000 |
| Charlie Brown | Victoria | 20,000 |
| Diana Prince | Tasmania | 25,000 |

The people are made up. Their names, addresses and national IDs are written in the code, in a list called
`_loanRequests` in [`AutomatedLoanRequests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs).

A program that does one piece of work and exits is often called a **one-shot job**. The other three programs in the
sample keep running and wait for work. This one does not wait for anything.

## How it starts

```csharp
var builder = Host.CreateApplicationBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");
builder.Services.AddHostedService<AutomatedLoanRequests>();

var host = builder.Build();
host.Run();
```

`Host.CreateApplicationBuilder` creates a [generic host](https://learn.microsoft.com/dotnet/core/extensions/generic-host),
the .NET object that reads the settings, sets up logging and runs background work. It has no web server, so this program
listens on no port and has no health endpoint. Then:

1. `AddServiceDefaults()` adds the logging, metrics and tracing that every program in the sample shares.
   [AppHost and service defaults](/services/apphost) lists what is in it.
2. `AddKurrentDBClient("eventstore")` registers a client for [KurrentDB](https://www.kurrent.io/), the database that
   stores the events. The address comes from the connection string named `eventstore`.
3. `AddHostedService` registers `AutomatedLoanRequests`, a
   [`BackgroundService`](https://learn.microsoft.com/dotnet/core/extensions/workers). The host calls its `ExecuteAsync`
   method once, when it starts.

## One application at a time

This is the middle of `ExecuteAsync`, with the log lines left out:

```csharp
foreach (var loanRequest in _loanRequests)
{
    // ...
    var eventToAppend = new LoanRequested(
        Guid.NewGuid(),
        loanRequest.CustomerInformation,
        loanRequest.LoanAmount,
        DateTimeOffset.UtcNow);

    await _kurrentDBClient.AppendToStreamAsync(
        $"loanRequest-{eventToAppend.Id:N}",
        StreamState.Any,
        [eventToAppend.Serialize()],
        cancellationToken: stoppingToken);

    await Task.Delay(1000, stoppingToken);
}
```

For each person the program does four things:

1. **Makes a new id.** `Guid.NewGuid()` returns a random 128-bit number. It identifies the application everywhere from
   now on.
2. **Builds the event.** `LoanRequested` holds the id, the customer's details, the amount and the current time in UTC.
   It says what happened, in the past tense.
3. **Appends it.** The [stream](/concepts/streams) is named `loanRequest-` plus the id. `:N` writes the id as 32
   hexadecimal digits without hyphens. The stream does not exist yet, and KurrentDB creates it with the first event.
4. **Waits a second.** The pause spreads the applications out, so you can watch them arrive one by one.

`Serialize()` is an extension method in the shared project. It turns the event into JSON and adds the name of its .NET
type, so that the readers can turn it back into an object.
[How an event is stored](/concepts/storing-events) follows it line by line.

After the append, this program knows nothing more about the application. It does not call Credit Check, and it never
learns what was decided. Credit Check finds the event by itself, because it
[subscribes](/concepts/persistent-subscriptions) to every `LoanRequested` in the store.

::: details What `StreamState.Any` means here
The second argument of `AppendToStreamAsync` is the state the writer expects the stream to be in. `StreamState.Any`
means "append whatever the state is". The writer gives up the check for conflicts.

That is safe here, because the id was made two lines earlier and nobody else can have a stream with it.
`StreamState.NoStream`, which means "the stream must not exist yet", would describe the situation more exactly. The
**Simulate application** button in the web app does the same job and uses `NoStream`.
[Versions and conflicts](/concepts/concurrency) compares the options.
:::

## Stopping by itself

After the fourth application, the service writes `All loan requests have been appended to the stream.` to the log and
calls `StopApplication()` on
[`IHostApplicationLifetime`](https://learn.microsoft.com/dotnet/api/microsoft.extensions.hosting.ihostapplicationlifetime),
the object that lets code inside a host ask the host to stop. `host.Run()` returns, `Program.cs` has no more lines, and
the process ends.

Without that call the program would sit there with nothing to do. A host keeps running until something stops it, even
when all its background services have finished.

In the Aspire dashboard the resource `automated-applicants` therefore ends up as finished while the others are running.
That is the expected result.

## Running it again

Start the program again and four more applications appear. The people and amounts are the same, but the ids are new, so
they are four new streams next to the old ones. Nothing in the sample knows that two applications come from the same
person. To the bank, a folder is identified by its number and by nothing else.

The web app has a second way in. **Simulate application** submits one application for one of eight other made-up people,
with a random amount from 5,000 to 50,000 in steps of 500. That code is in the
[web app](/services/underwriting/), not here.

## What happens at the edges

**KurrentDB cannot be reached.** The append throws an exception, nothing in `ExecuteAsync` catches it, and the host
stops. In .NET 11 `host.Run()` then throws the same exception, so the process ends with a failure
[exit code](https://en.wikipedia.org/wiki/Exit_status)
([Microsoft describes the change](https://learn.microsoft.com/dotnet/core/compatibility/extensions/11/ihost-runasync-stopasync-throw-backgroundservice-failure)).
Applications that were already appended stay in the store. There is no retry and no memory of how far the job got, so
the next run starts from Alice again. Under Aspire this is rare, because the AppHost starts the program only after
KurrentDB answers its health check.

**The program is told to stop in the middle.** The loop checks for that before each application, and the pause between
applications ends at once. The people still in the queue are not submitted.

::: details The first application can arrive before Credit Check is ready
On the very first run, all four programs start at about the same time. Credit Check has to create its
[subscription group](/concepts/persistent-subscriptions) before it receives anything, and Alice's application may be
stored before that. It is a race between two programs that are both starting.

The result is the same whoever wins. Credit Check creates its group with the first event of the stream as the starting
point, so it gets everything that was stored before. This program doesn't have to know whether anybody is listening.
:::

::: details What the log contains
For each application there is one line, `Appending event {EventId} to stream.`, with the application's id. The name, the
address and the national ID are not in it. The people here are made up, but in a real bank a log line with the whole
event would copy personal data to a place where nobody expects it. With the id you can find everything else in
KurrentDB. [Personal data in an event log](/beyond/personal-data) is about this kind of problem.

The constructor also takes an `IServiceScopeFactory` that the code never uses.
:::

<div class="deeper">

**Go deeper:** [Credit Check](/services/credit-check) picks up the event that this program leaves behind.
[Events and streams](/reference/events) lists every field of `LoanRequested`.

</div>
