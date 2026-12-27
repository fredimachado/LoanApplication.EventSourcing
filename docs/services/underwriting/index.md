# Underwriting web app

::: tip In short
Underwriting is the only program with a screen. It reads every application's events from KurrentDB, keeps a list of all
applications in memory, shows that list in the browser and pushes each change to open pages. It also takes the
underwriter's decision and appends it as an event. This page is the map of the program. The four pages after it go
through the parts.
:::

## The board on the wall

The filing cabinet at the bank holds the truth, but nobody wants to open a hundred folders to find out who is waiting.
So there is a board on the wall. One person reads every new sheet that goes into the cabinet and updates the board: name,
amount, score, status. Everyone else looks at the board.

The board can be wrong for a moment, when a sheet is in the cabinet and the person has not read it yet. It can also be
wiped by accident, and that is not a disaster. The person goes through the cabinet from the first sheet and writes the
board again.

An underwriter who decides about an application does not write on the board. They put a new sheet in the folder, and the
board follows.

## The parts

```mermaid
flowchart TB
  DB[("KurrentDB<br/>all events")]
  Service["UnderwritingService<br/>reads every event"]
  Store["LoanApplicationStore<br/>the list, in memory"]
  Hub["UnderwritingHub<br/>pushes changes"]
  API["/api/applications<br/>list, decide, simulate"]
  Browser["Browser<br/>Applications and How it works"]
  DB --> Service
  Service --> Store
  Service --> Hub
  Store --> API
  Hub --> Browser
  API <--> Browser
  API -->|"appends events"| DB
```

| Part | What it does | Explained in |
|---|---|---|
| `UnderwritingService` | A background service that reads the events of every application | [The list behind the page](/services/underwriting/read-model) |
| `LoanApplicationStore` | The [read model](/concepts/read-models): one entry per application, in memory | [The list behind the page](/services/underwriting/read-model) |
| `ApplicationEndpoints` | The [HTTP API](/reference/http-api): list, one application, decide, simulate | [Manual decisions](/services/underwriting/manual-decision) |
| `UnderwritingHub` | The [SignalR](/concepts/real-time) hub that open pages are connected to | [The Applications page](/services/underwriting/applications-page) |
| Two Razor pages | The HTML of **Applications** and **How it works** | [The How it works page](/services/underwriting/flow-page) |

Reads and writes take different roads. A read never touches KurrentDB: the API answers from memory. A write never touches
the list: it appends an event, and the list changes when that event comes back through `UnderwritingService`. That makes
the program easy to reason about, because only one place changes the list. The cost is a short delay between "decided"
and "visible", which [Eventual consistency](/concepts/consistency) explains.

## How it starts

The first half of [`Program.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Program.cs) registers the parts:

```csharp
builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");

builder.Services.AddHostedService<UnderwritingService>();
builder.Services.AddSingleton<LoanApplicationStore>();

builder.Services.AddRazorPages();
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSignalR().AddJsonProtocol(o =>
    o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
```

- **The service defaults and the KurrentDB client** are the same as in the other programs.
- **`AddSingleton`** means that there is one `LoanApplicationStore` for the whole program. The background service that
  fills it and the endpoints that read it get the same object.
- **`JsonStringEnumConverter`** makes an [enum](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/enum)
  appear by name in JSON, so the browser gets `"status": "Approved"` and not `"status": 3`. It is added twice, because
  the API and SignalR each have their own JSON settings. The events in KurrentDB use neither, and there an enum is
  stored as a number. [Events and streams](/reference/events) shows both forms next to each other.

The web server starts to answer at once. It does not wait until `UnderwritingService` has read all events. In that short
time, the page opens and the API holds back its answer until the list is complete, for up to 10 seconds.

## What a request passes through

The second half of `Program.cs` builds the
[request pipeline](https://learn.microsoft.com/aspnet/core/fundamentals/middleware/), the chain of steps that every HTTP
request goes through, in this order:

```csharp
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
    // ...
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();

app.UseRouting();

app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapRazorPages();
app.MapHub<UnderwritingHub>("/underwritingHub");
app.MapApplicationEndpoints();
```

1. **Error page.** Outside Development, an exception that nothing caught ends as the page `/Error`, which shows a request
   id and no details. In Development, ASP.NET Core shows its own page with the exception instead.
2. **HSTS and the HTTPS redirect.** Outside Development,
   [HSTS](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) tells browsers to use
   HTTPS from now on. In every environment, the redirect answers a plain HTTP request with `307` and the HTTPS address.
   If the program does not know an HTTPS port, as in its container, it logs a warning once and lets the request through.
3. **Static files.** Scripts, the style sheet and the icon are served from
   [`wwwroot`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot) and go no further.
4. **Routing and authorization.** `UseAuthorization` is there, but no page or endpoint asks for a signed-in user. Everyone
   who can reach the address can see all applications and decide about them.
   [Security in a real system](/beyond/security) starts from that.
5. **The endpoints.** Health checks, the two pages, the hub and the API.

## Two pages with almost nothing in them

The pages are [Razor Pages](https://learn.microsoft.com/aspnet/core/razor-pages/), HTML files that the server can fill in.
Here the server fills in very little. `Index.cshtml` and `Flow.cshtml` are empty frames with headings, buttons and places
for data. Scripts in the browser fetch the data and draw it. There is no build step for the front end, no npm and no
framework. The scripts are [JavaScript modules](https://developer.mozilla.org/docs/Web/JavaScript/Guide/Modules) that the
browser loads as they are.

[`_Layout.cshtml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Pages/Shared/_Layout.cshtml) is the frame around both. It holds the name, the two links, the
connection indicator at the top right, and the script `hub.js`, which opens the live connection.

::: details Why one script has no version in its address
The layout adds a version to the address of the style sheet, such as `site.css?v=...`. When the file changes, so does the
address, and the browser cannot use an old copy. The page scripts get one too.

`hub.js` deliberately gets none. The page scripts import it as `./hub.js`. For a browser, `hub.js` and `hub.js?v=abc` are
two different modules. It would load the file twice, and each copy would open its own connection to the hub.
:::

## What happens at the edges

**The program restarts.** The list is gone, and the program reads all events again from the first one. No data is lost,
because the list never held anything that is not in KurrentDB. Open browser tabs reconnect by themselves and fetch the
list again.

**KurrentDB stops.** The list stays in memory, so the page keeps showing it. New decisions and **Simulate application**
fail, because they have to append an event. `UnderwritingService` keeps trying to connect, with two seconds between attempts,
and continues where it was.

**You run two copies.** Each copy has its own list and its own connections to browsers. Each reads every event for itself,
so both lists end up the same, but they can differ for a moment. SignalR's
[usual advice for several servers](https://learn.microsoft.com/aspnet/core/signalr/scale) also applies.
[More load](/beyond/scaling) goes into it.

**The list gets long.** Every application the bank ever had stays in memory, and the page fetches all of them. There is
no paging and no archive. A sample can live with that. A bank with years of applications cannot, and then a
[stored read model](/concepts/read-models) is the next step.

<div class="deeper">

**Go deeper:** [The list behind the page](/services/underwriting/read-model) starts at the event store and follows an
event until it is in the list.

</div>
