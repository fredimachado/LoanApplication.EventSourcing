import { onApplicationChanged } from '../hub.js';
import { routeFor } from './flow-model.js';
import { create2d } from './flow-2d.js';

// "How it works": animates every ApplicationChanged message on the active renderer (2D or 3D),
// one application's events strictly in revision order, different applications at the same time.

const viewKey = 'underwriting.flowView';
const maxLogEntries = 50;
const time = new Intl.DateTimeFormat('en-AU', { timeStyle: 'medium' });

const $ = (id) => document.getElementById(id);
const stage = $('flow-stage');
const notice = $('flow-notice');
const caption = $('flow-caption');
const log = $('flow-log');
const logEmpty = $('flow-log-empty');

let appended = 0; // events played this session; the KurrentDB counter shows it
let renderer = null; // null while the 3D module loads
let waiting = []; // steps waiting for a renderer
let showing = 0; // bumps on every switch, so a slow 3D load cannot replace a newer choice

// ---------- Renderer ----------

function currentRenderer() {
    return renderer ? Promise.resolve(renderer) : new Promise((resolve) => waiting.push(resolve));
}

function setRenderer(next) {
    renderer = next;
    for (const resolve of waiting.splice(0)) resolve(next);
}

function setPressed(view) {
    for (const button of document.querySelectorAll('[data-view]')) {
        button.setAttribute('aria-pressed', String(button.dataset.view === view));
    }
}

async function show(view) {
    const id = ++showing;
    setPressed(view);
    notice.hidden = true;
    renderer?.dispose();
    renderer = null;
    stage.dataset.view = view;

    let next;
    try {
        if (view === '3d') {
            const { create3d } = await import('./flow-3d.js');
            if (id !== showing) return;
            next = create3d(stage, { appended });
        } else {
            next = create2d(stage, { appended });
        }
    } catch (error) {
        if (id !== showing) return;
        console.warn('3D view unavailable', error);
        notice.textContent = 'The 3D view needs WebGL, which this browser could not start. Showing the 2D view instead.';
        notice.hidden = false;
        stage.dataset.view = '2d';
        setPressed('2d');
        next = create2d(stage, { appended });
    }
    setRenderer(next);
}

// ---------- Per-application queues ----------

const queues = new Map(); // application id → messages not played yet, in revision order

function hueFor(id) {
    let hash = 0;
    for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return hash % 360;
}

function initials(name) {
    const words = name.split(/\s+/).filter(Boolean);
    return words.length > 1 ? `${words[0][0]}${words.at(-1)[0]}`.toUpperCase() : (words[0] ?? '?').slice(0, 2).toUpperCase();
}

function enqueue(message) {
    const id = message.application.id;
    const queue = queues.get(id);
    if (queue) {
        queue.push(message);
        queue.sort((a, b) => a.event.revision - b.event.revision);
        return;
    }
    const fresh = [message];
    queues.set(id, fresh);
    drain(id, fresh);
}

async function drain(id, queue) {
    while (queue.length) {
        const { application, event } = queue.shift();
        try {
            await playStep(application, event);
        } catch (error) {
            console.error('Could not animate', event.type, error); // keep the queue moving
        }
    }
    queues.delete(id);
}

async function playStep(application, event) {
    const route = routeFor(event.type, application);
    if (!route) return;
    appended += 1;
    const token = { hue: hueFor(application.id), initials: initials(application.applicantName), appended };
    describe(application, event, route, token);
    // A view switch disposes the renderer mid-route; replay the same step (logged and counted once)
    // on the new renderer before this application's next event may start.
    while (!(await (await currentRenderer()).play(route, application, token))) { /* interrupted: replay */ }
}

// ---------- Caption and log ----------

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function describe(application, event, route, token) {
    const color = `hsl(${token.hue} 85% 66%)`;

    const who = el('span', 'flow-who');
    who.style.setProperty('--token', color);
    who.append(el('span', 'flow-dot'), application.applicantName);
    caption.replaceChildren(who, el('code', 'flow-type', event.type), el('span', 'flow-caption-text', route.caption));

    const item = el('li', 'flow-log-item');
    item.style.setProperty('--token', color);
    const head = el('div', 'flow-log-head');
    const stamp = el('time', 'flow-log-time', time.format(new Date(event.timestamp)));
    stamp.dateTime = event.timestamp;
    const name = el('span', 'flow-who');
    name.append(el('span', 'flow-dot'), application.applicantName);
    head.append(stamp, name, el('code', 'flow-type', event.type));
    item.append(head, el('p', 'flow-log-text', route.caption));
    log.prepend(item);
    while (log.children.length > maxLogEntries) log.lastElementChild.remove();
    logEmpty.hidden = true;
}

// ---------- Simulate ----------

const simulateButton = $('simulate');
const simulateStatus = $('simulate-status');
simulateButton.addEventListener('click', async () => {
    simulateButton.disabled = true;
    simulateStatus.textContent = '';
    try {
        const response = await fetch('/api/applications/simulate', { method: 'POST' });
        if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    } catch (error) {
        simulateStatus.textContent = error instanceof TypeError ? 'Could not reach the web app.' : error.message;
    } finally {
        simulateButton.disabled = false;
    }
});

// ---------- Wiring ----------

$('flow-views').addEventListener('click', (event) => {
    const button = event.target.closest('[data-view]');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    try {
        localStorage.setItem(viewKey, button.dataset.view);
    } catch { /* storage unavailable */ }
    show(button.dataset.view);
});

let saved = null;
try {
    saved = localStorage.getItem(viewKey);
} catch { /* storage unavailable */ }
show(saved === '3d' ? '3d' : '2d');

onApplicationChanged(enqueue);
