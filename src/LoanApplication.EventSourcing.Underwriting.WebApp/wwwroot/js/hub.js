// The page's one SignalR connection. Every module that imports this file shares it (see _Layout.cshtml).
// Needs the classic signalr.min.js script loaded first (global `signalR`).

const connection = new signalR.HubConnectionBuilder()
    .withUrl('/underwritingHub')
    // Never give up: 0 s, 1 s, 2 s … then every 5 s, so a restarted web app is picked up again.
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: ({ previousRetryCount }) => Math.min(previousRetryCount * 1000, 5000) })
    .configureLogging(signalR.LogLevel.Warning)
    .build();

const labels = { connecting: 'Connecting…', live: 'Live', reconnecting: 'Reconnecting…', offline: 'Offline' };
const indicator = document.querySelector('[data-live-indicator]');
const connectedHandlers = [];

function setState(state) {
    if (!indicator) return;
    indicator.dataset.state = state;
    indicator.querySelector('[data-live-label]').textContent = labels[state];
}

function connected() {
    setState('live');
    for (const handler of connectedHandlers) handler();
}

async function start() {
    try {
        await connection.start();
        connected();
    } catch {
        setState('offline');
        setTimeout(start, 5000);
    }
}

connection.onreconnecting(() => setState('reconnecting'));
connection.onreconnected(connected);
// The retry policy never gives up, so this only runs when the connection is closed some other way.
connection.onclose(() => {
    setState('offline');
    setTimeout(start, 5000);
});

start();

export { connection };

// handler({ application, event }) for every event appended after the server caught up.
export function onApplicationChanged(handler) {
    connection.on('ApplicationChanged', handler);
}

// Runs on the first connect and on every reconnect. Messages sent while disconnected are lost,
// so a page refetches its snapshot here.
export function onConnected(handler) {
    connectedHandlers.push(handler);
}
