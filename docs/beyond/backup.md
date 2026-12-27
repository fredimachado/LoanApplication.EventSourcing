# Backups and high availability

::: tip In short
Everything this system knows is in KurrentDB. Lose it, and every application, score and decision is gone, with nothing
to rebuild them from. A **backup** is a copy you can go back to. **High availability** means that the system keeps
working when one machine fails. You need both for real applications, and neither replaces the other.
:::

## One filing room

If the list on the wall burns, someone copies it again from the folders. If the filing room burns, there is nothing to
copy from. So the bank keeps a second set of the folders in another building.

A bank that opens three branches, each with a full set of folders, can stay open when one branch floods. But if a clerk
puts the wrong sheet in a folder, all three branches get the wrong sheet within seconds. Only the set in the other
building, from last night, is still right.

## What is lost without it

| Part | If it is lost | Can it be rebuilt? |
|---|---|---|
| The events in KurrentDB | All applications are gone | **No** |
| The positions of the two workers | They would start in the wrong place | Not needed, they are in KurrentDB too |
| The web app's list | It is empty for a moment | Yes, from the events, at every start |
| The programs | They stop | Yes, from the repository |

This is a pleasant side of storing events in one place. There is one thing to back up. Nothing else can fall out of
step with it.

## What the sample does today

**On your machine**, the data is inside the KurrentDB container and goes away with it, as
[Reset the data](/operations/reset) describes. For sample data that is right.

**On a server**, [`.kedgr/compose/kurrentdb.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/compose/kurrentdb.yml) keeps it in a named volume:

```yaml
    volumes:
      - eventstore-data:/var/lib/kurrentdb
```

A volume is storage that Docker manages separately from the container. The data survives a new container, a new
version and a restart. It does not survive a broken disk, a deleted volume or a lost server. There is one KurrentDB, on
one machine, and no copy of it anywhere.

## Make a backup

KurrentDB keeps its data in ordinary files. Its documentation describes two ways to copy them:

- **A snapshot of the disk.** Cloud providers and many storage systems can freeze the state of a disk at one instant.
  This works while KurrentDB runs, and it is the recommended way.
- **A copy of the files.** Since version 25.1, KurrentDB must be **stopped** for this, because it keeps
  [secondary indexes](https://docs.kurrent.io/server/v26.1/features/indexes/secondary.html) that change in place. They
  are switched on by default. A copy made while it runs can be inconsistent.

For a small server without snapshots, the second way could look like this:

::: warning Not part of the repository
This is a sketch of the idea. Read KurrentDB's
[backup guide](https://docs.kurrent.io/server/v26.1/operations/backup.html) and practice on a copy before you rely on it.
Restoring needs an extra step that the guide describes.
:::

```sh
docker stop <kurrentdb container>
docker run --rm --volumes-from <kurrentdb container> -v "$PWD/backup:/backup" \
  alpine tar czf /backup/kurrentdb.tgz /var/lib/kurrentdb
docker start <kurrentdb container>
```

Applications cannot be submitted or decided during those minutes. And in this sample there is a second step: after
KurrentDB was stopped, [restart both workers](/operations/failures), because they do not subscribe again by themselves.

Then copy the file to another machine. A backup on the same disk helps against mistakes, not against a broken disk.

### Practice the way back

A backup that nobody has ever restored is a hope. Restore one on a spare machine, start the web app against it, and
look: are the applications there, and is the newest one as new as you expect? Write down how long it took.

Two questions decide how often you back up and how much you spend:

- **How much may we lose?** With one backup per night, up to a day of applications. The usual name is recovery point
  objective.
- **How long may we be closed?** The time to notice, restore and check. The usual name is recovery time objective.

## After a restore

The database is now older than the rest of the world. In this system most of that sorts itself out:

- The workers' positions are in the backup as well, so they match the events in it. Some events may be delivered a
  second time, and the version check refuses the repeated work.
- The web app must be restarted. It still has the newer applications in memory and would ask for events after a
  position that no longer exists.
- Browser tabs must be reloaded, for the same reason.
- **Decisions made after the backup are gone.** People were told "approved", and the system does not know it. No
  software can solve that. Someone has to find out what was lost, perhaps from e-mails or logs.

## Stay open when a machine fails

KurrentDB can run as a [cluster](https://docs.kurrent.io/server/v26.1/configuration/cluster.html), several servers that
each hold all the data. One of them is the leader and takes the writes. A write counts as done only when more than half
of the servers have it.

| Servers | More than half | May fail |
|---|---|---|
| 1 | 1 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |

Two servers would be no better than one, since both are needed for a majority. That is why clusters have an odd number.

A cluster keeps you open when one server fails. It does not protect you from a deleted stream, a bug that writes wrong
events or a stolen password. The cluster copies those to every server, faithfully and at once.

::: details Deeper: what a cluster would need from this code
The connection string would list all servers, and the KurrentDB client finds the leader. A cluster is normally run with
certificates, while this sample uses an unencrypted connection, so [security](/beyond/security) comes first.

There is one more point. Persistent subscriptions run only on the leader. When another server becomes the leader, the
workers' subscriptions end, and today the workers would stay idle after that. A cluster without workers that subscribe
again would turn a short interruption into a silent stop.
:::

The other programs are easier. The workers keep nothing themselves, so a second copy can take over at any time. The web
app can run in several copies as well; [More load](/beyond/scaling) says what to look out for.

## What this project would add first

1. A nightly backup of the volume on the server, copied to another machine.
2. One practiced restore, with the steps written down.
3. Workers that subscribe again after an interruption. Without that, a cluster brings little.
4. A cluster of three, only when a few minutes of downtime cost more than running it.

## Learn more

- KurrentDB, [Backup and restore](https://docs.kurrent.io/server/v26.1/operations/backup.html)
- KurrentDB, [Highly-available cluster](https://docs.kurrent.io/server/v26.1/configuration/cluster.html)
- Docker, [Volumes](https://docs.docker.com/engine/storage/volumes/)
