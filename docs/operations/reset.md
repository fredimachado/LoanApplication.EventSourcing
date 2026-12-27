# Reset the data

::: tip In short
Everything this sample remembers is in one place: the KurrentDB container on your machine. Remove that container and
start the sample again, and you have an empty bank with four new applications. The list in the web app, the scores and
the workers' positions all come from the events, so nothing else needs a reset.
:::

## Emptying the filing room

In the paper bank, every fact is on a dated sheet in a folder. The list on the wall was copied from the folders. The
credit clerk's bookmark, which says how far they got, hangs in the filing room too. Empty the filing room and you have
a new bank. The list on the wall is wiped every evening and copied again each morning anyway.

The sample stores its data the same way:

| What | Where it lives | Survives a restart of its program? |
|---|---|---|
| The events of every application | KurrentDB | Yes |
| The workers' positions and [parked events](/operations/parked-events) | KurrentDB | Yes |
| The list on the Applications page | Memory of the web app | No, it is rebuilt from the events |
| Your name in the decision form, and the 2D or 3D choice | Your browser | Yes, and it does not refer to any application |

Because the positions live next to the events, they cannot disagree. A system that keeps positions or lists in a second
store has to reset both together.

## Do it

### With the Aspire CLI

From the repository's root folder:

```sh
aspire stop --force
```

This stops the AppHost, the program that starts all the others, and removes its persistent containers. The command does
not ask first. Then start the sample again as [Run with Aspire](/run/aspire) shows.

### With Docker

1. Stop the AppHost, for example with Ctrl+C in its terminal.
2. Find the container. Aspire names it `eventstore-` plus a short code:

   ```sh
   docker ps -a --filter name=eventstore
   ```

3. Remove it, with the name from the list:

   ```sh
   docker rm -f -v eventstore-<code>
   ```

4. Start the sample again.

`-v` also removes the storage Docker made for this container. Without it, that storage stays on your disk, unused.

::: warning Look at the name before you remove it
Other Aspire projects can also have a resource called `eventstore`. If the list has more than one container, compare it
with **Container ID**, which the Aspire dashboard shows in the details of `eventstore` while the sample runs.
:::

## What you have afterwards

KurrentDB starts empty, the two workers create their subscription groups again, and Automated Applicants submits its
four applications. A page that was open during the reset still shows the old applications, because the browser only adds
and updates rows. Reload it.

One thing to know about an empty KurrentDB: the workers create their groups while the first application is already on
its way. If an application arrives before its group exists, it stays on **Submitted**.
[What happens when a part fails](/operations/failures) explains why. Click **Simulate application** to see a new one
go through.

::: warning Restart the web app too
KurrentDB can get a new container while the other programs keep running, for example when you replace it by hand or stop
and start `eventstore` in the dashboard. The web app then still holds the old list in memory and asks for events after a
position from the old database. The workers have lost their subscriptions. Restart all three. A full stop and start of
the AppHost does that for you.
:::

## You may lose the data without asking

The container is marked **persistent** in the AppHost:

```csharp
var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true");
```

[Source](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs)

Persistent describes the container, not the data. It means that Aspire leaves the container running when the AppHost
stops, and uses it again next time. That is why yesterday's applications are still there today.

The data itself is inside storage that belongs to that one container. When the container goes, so do the events. This
happens when you remove it, and also when Aspire **replaces** it. Aspire removes the old container and creates a new,
empty one in two cases:

- **Its settings no longer match the code.** An update of the Aspire packages can bring a newer KurrentDB image, or you
  change an environment variable in the lines above.
- **It is stopped.** After you restart your computer or Docker, nothing starts the container again, so the next start of
  the sample finds it stopped. The same happens when you stop and start `eventstore` in the dashboard.

Only a container that is running is used again. To keep the applications after a restart of the computer, start the old
container yourself before you start the sample:

```sh
docker start eventstore-<code>
```

[Run with Aspire](/run/aspire#what-stays-when-you-stop) says where this rule comes from.

::: details Deeper: keeping the data for longer
**Not in the repository.** One more call gives the container a named
[volume](https://docs.docker.com/engine/storage/volumes/), a folder that Docker manages and that outlives any container:

```csharp
var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithDataVolume()
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true");
```

A replaced container would then find the same events. A reset would need one more step, since removing the container no
longer removes the data. `aspire stop --force --volumes` removes both.

The sample leaves it out. Its data is made up, and each start of the AppHost adds four more applications, so starting
clean now and then is welcome.
:::

## Too many applications, but no wish to reset

Every start of the AppHost runs Automated Applicants, which submits four applications. After ten starts you have forty,
plus the ones you simulated. Nothing breaks. The web app reads a few more events at startup.

To start without them, stop `automated-applicants` in the dashboard as soon as it appears, or remove its lines from
the AppHost on your own copy. **Simulate application** still gives you new ones.

## On a server

A server set up with the files in [`.kedgr/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/.kedgr)
is different. There, KurrentDB keeps its data in the named volume `eventstore-data`, so a new deploy or a new container
keeps the events. [Deploy to a server](/run/kedgr) covers that setup, and
[Backups and high availability](/beyond/backup) says what the volume does not protect you from.

## Learn more

- Aspire, [Resource lifetimes](https://aspire.dev/app-host/resource-lifetimes/)
- Aspire, [Persist data with volumes](https://aspire.dev/fundamentals/persist-data-volumes/)
- Aspire, [The aspire stop command](https://aspire.dev/reference/cli/commands/aspire-stop/)
