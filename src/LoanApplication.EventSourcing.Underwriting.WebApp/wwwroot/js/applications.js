import { onApplicationChanged, onConnected } from './hub.js';

// Renders the Applications page from GET /api/applications and "ApplicationChanged" messages.
// All API data goes into the DOM through textContent, never innerHTML.

const statuses = {
    Submitted: { label: 'Submitted', tone: 'progress' },
    CreditChecked: { label: 'Credit checked', tone: 'progress' },
    PendingManualReview: { label: 'Needs review', tone: 'review' },
    Approved: { label: 'Approved', tone: 'approved' },
    Denied: { label: 'Denied', tone: 'denied' },
};

const filters = {
    all: {
        matches: () => true,
        empty: ['No applications yet', 'Click “Simulate application” to submit one.'],
    },
    review: {
        matches: (a) => a.status === 'PendingManualReview',
        empty: ['Nothing to review', 'Applications that score 5 or 6 wait here for an underwriter.'],
    },
    approved: {
        matches: (a) => a.status === 'Approved',
        empty: ['No approved applications', 'Scores of 7–9 are approved automatically; underwriters approve the rest.'],
    },
    denied: {
        matches: (a) => a.status === 'Denied',
        empty: ['No denied applications', 'Scores of 1–4 are denied automatically; underwriters deny the rest.'],
    },
    progress: {
        matches: (a) => a.status === 'Submitted' || a.status === 'CreditChecked',
        empty: ['Nothing in progress', 'New applications pass through here on their way to a decision.'],
    },
};

const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const dateTime = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeStyle: 'medium' });
const relative = new Intl.RelativeTimeFormat('en-AU', { numeric: 'auto', style: 'short' });
const underwriterKey = 'underwriting.underwriter';

const applications = new Map(); // id → newest view seen
const awaitingEvent = new Set(); // ids whose decision got a 202 but whose event has not arrived yet
const flashIds = new Set(); // ids changed since the last render, after the first snapshot
const rows = new Map(); // id → <tr>
let filter = 'all';
let loaded = false;
let loadError = null;
let retryTimer;
let openId = null;
let drawerRevision = null; // last revision the drawer timeline showed, to mark new entries
let returnFocus = null;

const $ = (id) => document.getElementById(id);
const tbody = $('app-rows');
const drawer = $('drawer');
const form = $('decision-form');
const underwriterInput = $('underwriter');
const reasonInput = $('reason');
const decisionError = $('decision-error');

// ---------- Data ----------

// Keeps the view with the higher streamRevision, so a late snapshot never overwrites a newer broadcast.
function merge(view) {
    const current = applications.get(view.id);
    if (current && current.streamRevision >= view.streamRevision) return false;
    applications.set(view.id, view);
    awaitingEvent.delete(view.id);
    if (loaded) flashIds.add(view.id);
    return true;
}

async function errorMessage(response) {
    try {
        const body = await response.json();
        if (body?.error) return body.error;
    } catch { /* no JSON body */ }
    return response.status === 404 ? 'This application was not found.' : `The server answered ${response.status}.`;
}

async function refresh() {
    clearTimeout(retryTimer);
    try {
        const response = await fetch('/api/applications', { cache: 'no-store' });
        if (!response.ok) throw new Error(await errorMessage(response));
        for (const view of await response.json()) merge(view);
        loaded = true;
        loadError = null;
    } catch (error) {
        loadError = error instanceof TypeError ? 'Could not reach the web app.' : error.message;
        retryTimer = setTimeout(refresh, 3000);
    }
    render();
}

async function refreshOne(id) {
    const response = await fetch(`/api/applications/${id}`, { cache: 'no-store' });
    if (response.ok) merge(await response.json());
}

// ---------- DOM helpers ----------

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function streamName(id) {
    return `loanRequest-${id.replaceAll('-', '')}`;
}

function formatRelative(iso) {
    const seconds = Math.round((Date.parse(iso) - Date.now()) / 1000);
    const abs = Math.abs(seconds);
    if (abs < 45) return 'just now';
    if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
    if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour');
    return relative.format(Math.round(seconds / 86400), 'day');
}

function relativeTime(iso) {
    const time = el('time', 'reltime', formatRelative(iso));
    time.dateTime = iso;
    time.title = dateTime.format(new Date(iso));
    return time;
}

function statusBadge(status) {
    const { label, tone } = statuses[status];
    const badge = el('span', 'badge');
    badge.dataset.tone = tone;
    badge.append(el('span', 'badge-dot'), label);
    return badge;
}

// Bands mirror the Decision Engine: 7–9 approve, 5–6 manual review, 1–4 deny.
function scoreBand(score) {
    return score >= 7 ? 'approved' : score >= 5 ? 'review' : 'denied';
}

function scoreMeter(score) {
    const meter = el('span', 'score');
    if (score == null) {
        meter.append(el('span', 'muted', 'Pending'));
        return meter;
    }
    meter.dataset.tone = scoreBand(score);
    meter.setAttribute('role', 'img');
    meter.setAttribute('aria-label', `Credit score ${score} of 9`);
    const bar = el('span', 'score-bar');
    for (let i = 1; i <= 9; i++) bar.append(el('span', i <= score ? 'on' : ''));
    meter.append(el('span', 'score-value', String(score)), bar);
    return meter;
}

function decisionCell(view) {
    const cell = el('span', 'decision-cell');
    if (awaitingEvent.has(view.id)) {
        cell.append(el('span', 'chip chip-waiting', 'Decision sent…'));
    } else if (view.decisionType) {
        cell.append(el('span', `chip chip-${view.decisionType.toLowerCase()}`, view.decisionType));
        if (view.decidedBy) cell.append(el('span', 'decided-by', view.decidedBy));
    } else {
        cell.append(el('span', 'muted', '—'));
    }
    return cell;
}

// ---------- Summary and list ----------

function renderSummary() {
    const all = [...applications.values()];
    const count = (match) => all.filter(match).length;
    const split = (status) => {
        const decided = all.filter((a) => a.status === status);
        const manual = decided.filter((a) => a.decisionType === 'Manual').length;
        return `Automatic ${decided.length - manual} · Manual ${manual}`;
    };

    for (const [name, { matches }] of Object.entries(filters)) {
        document.querySelector(`[data-count="${name}"]`).textContent = count(matches);
    }
    const kpi = (name, text) => (document.querySelector(`[data-kpi="${name}"]`).textContent = loaded ? text : '–');
    kpi('total', all.length);
    kpi('total-split', `${count(filters.progress.matches)} in progress`);
    kpi('review', count(filters.review.matches));
    kpi('approved', count(filters.approved.matches));
    kpi('approved-split', split('Approved'));
    kpi('denied', count(filters.denied.matches));
    kpi('denied-split', split('Denied'));
    document.querySelector('.kpi[data-tone="review"]').classList.toggle('attention', loaded && count(filters.review.matches) > 0);
}

const rowKey = (view) => `${view.streamRevision}|${awaitingEvent.has(view.id)}`;

function fillRow(row, view) {
    const applicant = el('div', 'applicant');
    applicant.append(el('span', 'applicant-name', view.applicantName), el('span', 'applicant-place', `${view.city}, ${view.state}`));

    const cell = (col, content, className) => {
        const td = el('td', className);
        td.dataset.col = col;
        td.append(content);
        return td;
    };

    row.dataset.tone = statuses[view.status].tone;
    row.dataset.key = rowKey(view);
    row.setAttribute('aria-label', `${view.applicantName}, ${statuses[view.status].label}. Open details`);
    row.replaceChildren(
        cell('applicant', applicant),
        cell('amount', money.format(view.loanAmount), 'num'),
        cell('score', scoreMeter(view.creditScore)),
        cell('status', statusBadge(view.status)),
        cell('decision', decisionCell(view)),
        cell('updated', relativeTime(view.lastUpdatedAt), 'num'),
    );
}

function rowFor(view) {
    let row = rows.get(view.id);
    if (!row) {
        row = el('tr', 'app-row');
        row.tabIndex = 0;
        row.dataset.id = view.id;
        rows.set(view.id, row);
    }
    if (row.dataset.key !== rowKey(view)) fillRow(row, view);
    row.classList.toggle('selected', view.id === openId);
    if (flashIds.has(view.id)) {
        row.classList.remove('flash');
        void row.offsetWidth; // restart the animation
        row.classList.add('flash');
    }
    return row;
}

function renderRows() {
    const visible = [...applications.values()]
        .filter(filters[filter].matches)
        .sort((a, b) => Date.parse(b.lastUpdatedAt) - Date.parse(a.lastUpdatedAt));

    // Move rows only when out of place, so a focused row keeps focus across live updates.
    let cursor = tbody.firstElementChild;
    for (const view of visible) {
        const row = rowFor(view);
        if (row === cursor) cursor = cursor.nextElementSibling;
        else tbody.insertBefore(row, cursor);
    }
    while (cursor) {
        const next = cursor.nextElementSibling;
        cursor.remove();
        cursor = next;
    }

    const empty = $('empty');
    empty.hidden = loaded && visible.length > 0;
    if (!loaded) {
        $('empty-title').textContent = loadError ? 'Waiting for the read model…' : 'Loading applications…';
        $('empty-text').textContent = loadError ?? 'Reading every loanRequest-* stream from KurrentDB.';
    } else if (!visible.length) {
        [$('empty-title').textContent, $('empty-text').textContent] = filters[filter].empty;
    }
}

function setFilter(name) {
    filter = name;
    for (const tab of document.querySelectorAll('[data-filter]')) {
        tab.setAttribute('aria-pressed', String(tab.dataset.filter === name));
    }
    renderRows();
}

// ---------- Drawer ----------

function fact(label, value, className) {
    const item = el('div', className ? `fact ${className}` : 'fact');
    const dd = el('dd');
    dd.append(value);
    item.append(el('dt', '', label), dd);
    return item;
}

function renderDrawer() {
    const view = applications.get(openId);
    if (!view) return;
    const status = statuses[view.status];

    $('drawer-status').replaceChildren(statusBadge(view.status));
    $('drawer-title').textContent = view.applicantName;
    $('drawer-sub').textContent = `${money.format(view.loanAmount)} · ${view.city}, ${view.state}`;

    const score = el('span', 'fact-score');
    score.append(scoreMeter(view.creditScore));
    if (view.creditScore != null) {
        const band = { approved: 'auto-approve band', review: 'manual review band', denied: 'auto-deny band' }[scoreBand(view.creditScore)];
        score.append(el('span', 'muted', band));
    }
    const decision = view.decisionType
        ? `${view.decisionType} · ${view.decidedBy}`
        : view.status === 'PendingManualReview' ? 'Waiting for an underwriter' : 'Not decided yet';
    $('drawer-facts').replaceChildren(
        fact('Loan amount', money.format(view.loanAmount), 'num'),
        fact('Credit score', score),
        fact('National ID', el('code', '', view.nationalId)),
        fact('Location', `${view.city}, ${view.state}`),
        fact('Submitted', dateTime.format(new Date(view.submittedAt))),
        fact('Decision', decision),
        ...(view.reason ? [fact('Reason', view.reason, 'wide')] : []),
    );

    const waiting = awaitingEvent.has(view.id);
    $('decision-waiting').hidden = !waiting;
    form.hidden = waiting || view.status !== 'PendingManualReview';

    $('drawer-stream').textContent = streamName(view.id);
    const timeline = $('drawer-timeline');
    timeline.replaceChildren(...view.history.map((entry) => {
        const item = el('li', 'event');
        if (drawerRevision !== null && entry.revision > drawerRevision) item.classList.add('new');
        const head = el('div', 'event-head');
        head.append(el('span', 'event-rev', `#${entry.revision}`), el('code', 'event-type', entry.type), relativeTime(entry.timestamp));
        item.append(head, el('p', 'event-summary', entry.summary));
        return item;
    }));
    drawerRevision = view.streamRevision;
    drawer.dataset.tone = status.tone;
}

function openDrawer(id, opener) {
    if (openId !== id) {
        reasonInput.value = '';
        decisionError.hidden = true;
        drawerRevision = null;
    }
    openId = id;
    returnFocus = opener;
    renderDrawer();
    renderRows();
    if (!drawer.open) drawer.showModal();
}

drawer.addEventListener('close', () => {
    if (drawer.open) return; // "close" is queued; the drawer may have been reopened since
    openId = null;
    renderRows();
    returnFocus?.focus();
});
// A click on the dialog element itself (not its panel) is a click on the backdrop.
drawer.addEventListener('click', (event) => {
    if (event.target === drawer) drawer.close();
});
$('drawer-close').addEventListener('click', () => drawer.close());

tbody.addEventListener('click', (event) => {
    const row = event.target.closest('tr[data-id]');
    if (row) openDrawer(row.dataset.id, row);
});
tbody.addEventListener('keydown', (event) => {
    const row = event.target.closest('tr[data-id]');
    if (row && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        openDrawer(row.dataset.id, row);
    }
});

// ---------- Decision form ----------

try {
    underwriterInput.value = localStorage.getItem(underwriterKey) ?? '';
} catch { /* storage unavailable */ }

// Enter in the name field would submit with the first button, Approve. Deciding takes a click.
underwriterInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
});

function setBusy(busy) {
    for (const button of form.querySelectorAll('button')) button.disabled = busy;
    form.setAttribute('aria-busy', String(busy));
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = openId;
    const submittedRevision = applications.get(id).streamRevision;
    try {
        localStorage.setItem(underwriterKey, underwriterInput.value.trim());
    } catch { /* storage unavailable */ }

    setBusy(true);
    decisionError.hidden = true;
    try {
        const response = await fetch(`/api/applications/${id}/decision`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                decision: event.submitter?.value,
                underwriter: underwriterInput.value,
                reason: reasonInput.value,
            }),
        });
        if (response.status === 202) {
            reasonInput.value = '';
            // The event may already have arrived over SignalR while the request was in flight.
            if (applications.get(id).streamRevision === submittedRevision) awaitingEvent.add(id);
        } else {
            decisionError.textContent = await errorMessage(response);
            decisionError.hidden = false;
            if (response.status === 409) await refreshOne(id);
        }
    } catch {
        decisionError.textContent = 'Could not reach the web app. Try again.';
        decisionError.hidden = false;
    } finally {
        setBusy(false);
        render();
    }
});

// ---------- Simulate ----------

const simulateButton = $('simulate');
const simulateStatus = $('simulate-status');
simulateButton.addEventListener('click', async () => {
    simulateButton.disabled = true;
    simulateStatus.textContent = '';
    try {
        const response = await fetch('/api/applications/simulate', { method: 'POST' });
        if (!response.ok) throw new Error(await errorMessage(response));
        if (!filters[filter].matches({ status: 'Submitted' })) setFilter('all');
    } catch (error) {
        simulateStatus.textContent = error instanceof TypeError ? 'Could not reach the web app.' : error.message;
    } finally {
        simulateButton.disabled = false;
    }
});

// ---------- Wiring ----------

function render() {
    renderSummary();
    renderRows();
    if (openId) renderDrawer();
    flashIds.clear();
}

$('filters').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-filter]');
    if (tab) setFilter(tab.dataset.filter);
});

setInterval(() => {
    for (const time of document.querySelectorAll('time.reltime')) time.textContent = formatRelative(time.dateTime);
}, 15000);

// Order matters: listen before fetching the snapshot, so nothing between the two is missed;
// merge() keeps whichever copy is newer.
onApplicationChanged(({ application }) => {
    merge(application);
    render();
});
onConnected(refresh);
refresh();
