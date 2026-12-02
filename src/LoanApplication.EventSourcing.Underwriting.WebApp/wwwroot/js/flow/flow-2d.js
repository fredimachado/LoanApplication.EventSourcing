import { nodes, edges, edgeKey } from './flow-model.js';
import { createTicker, playRoute } from './flow-motion.js';

// 2D view: one inline SVG, laid out left to right (producers → KurrentDB → workers → outcomes).
// Application data reaches the SVG only through textContent.

const NS = 'http://www.w3.org/2000/svg';
const VIEW_BOX = '0 40 1000 480';

// Centre and size of each node, in viewBox units.
const layout = {
    applicants: { x: 95, y: 280, w: 160, h: 76 },
    store: { x: 330, y: 280, rx: 72, ry: 14, top: 190, bottom: 370 },
    creditCheck: { x: 625, y: 130, w: 180, h: 76 },
    decision: { x: 625, y: 280, w: 180, h: 76 },
    underwriter: { x: 625, y: 430, w: 180, h: 76 },
    approved: { x: 890, y: 190, w: 150, h: 60 },
    denied: { x: 890, y: 370, w: 150, h: 60 },
};

// Endpoints of each edge. Opposite directions share endpoints and bow to opposite sides.
// `control` overrides the bow for the long outcome arcs that pass above and below the workers.
const storeRight = { top: [402, 236], mid: [402, 280], low: [402, 324] };
const geometry = {
    [edgeKey('applicants', 'store')]: { from: [175, 280], to: [256, 280], bow: 0 },
    [edgeKey('store', 'creditCheck')]: { from: storeRight.top, to: [535, 130], bow: 16 },
    [edgeKey('creditCheck', 'store')]: { from: [535, 130], to: storeRight.top, bow: 16 },
    [edgeKey('store', 'decision')]: { from: storeRight.mid, to: [535, 280], bow: 16 },
    [edgeKey('decision', 'store')]: { from: [535, 280], to: storeRight.mid, bow: 16 },
    [edgeKey('store', 'underwriter')]: { from: storeRight.low, to: [535, 430], bow: 16 },
    [edgeKey('underwriter', 'store')]: { from: [535, 430], to: storeRight.low, bow: 16 },
    [edgeKey('store', 'approved')]: { from: [330, 176], to: [815, 190], control: [600, -70] },
    [edgeKey('store', 'denied')]: { from: [330, 384], to: [815, 370], control: [600, 630] },
};

function svg(tag, attrs = {}, text) {
    const node = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    if (text !== undefined) node.textContent = text;
    return node;
}

// Quadratic curve whose control point sits `bow` units to the left of the travel direction.
function curve({ from: [x0, y0], to: [x2, y2], bow = 0, control }) {
    let cx, cy, nx = 0, ny = 0;
    if (control) {
        [cx, cy] = control;
    } else {
        const dx = x2 - x0, dy = y2 - y0, len = Math.hypot(dx, dy);
        nx = dy / len;
        ny = -dx / len;
        cx = (x0 + x2) / 2 + nx * bow * 2;
        cy = (y0 + y2) / 2 + ny * bow * 2;
    }
    return { d: `M${x0} ${y0} Q${cx} ${cy} ${x2} ${y2}`, normal: [nx, ny] };
}

function drawEdges(layer, labels) {
    const paths = new Map();
    for (const edge of edges) {
        const key = edgeKey(edge.from, edge.to);
        const { d, normal } = curve(geometry[key]);
        const path = svg('path', { d, class: edge.label ? 'fedge fedge-sub' : 'fedge', 'marker-end': 'url(#flow-arrow)' });
        path.dataset.active = '0';
        layer.append(path);
        paths.set(key, path);

        if (!edge.label) continue;
        const mid = path.getPointAtLength(path.getTotalLength() / 2);
        const [nx, ny] = normal;
        const x = mid.x + nx * 20;
        const above = ny < 0;
        const text = svg('text', { x, y: mid.y + ny * 20 + (above ? -14 : 12), class: 'fedge-label' });
        const [stream, detail] = edge.label;
        text.append(svg('tspan', { x, class: 'fedge-stream' }, stream), svg('tspan', { x, dy: 15, class: 'fedge-detail' }, detail));
        labels.append(text);
    }
    return paths;
}

function drawBox(node, { x, y, w, h }) {
    const [title, sub] = node.label.split('\n');
    const group = svg('g', { class: 'fnode', transform: `translate(${x} ${y})` });
    group.dataset.kind = node.kind;
    if (node.tone) group.dataset.tone = node.tone;
    const box = { x: -w / 2, y: -h / 2, width: w, height: h };
    group.append(
        svg('rect', { ...box, rx: 14, class: 'fnode-halo' }),
        svg('rect', { ...box, rx: 12, class: 'fnode-box' }),
        svg('rect', { x: -w / 2, y: -h / 2 + 14, width: 3, height: h - 28, rx: 1.5, class: 'fnode-accent' }),
    );
    if (sub) {
        group.append(svg('text', { y: -3, class: 'fnode-title' }, title), svg('text', { y: 17, class: 'fnode-sub' }, sub));
    } else {
        group.append(svg('text', { y: 5, class: 'fnode-title' }, title));
    }
    return group;
}

function drawStore(node, { x, rx, ry, top, bottom }, appended) {
    const [title, sub] = node.label.split('\n');
    const group = svg('g', { class: 'fnode fstore' });
    group.dataset.kind = node.kind;
    const body = `M${x - rx} ${top} V${bottom} A${rx} ${ry} 0 0 0 ${x + rx} ${bottom} V${top}`;
    const count = svg('text', { x, y: 296, class: 'fstore-count' }, String(appended));
    group.append(
        svg('path', { d: `${body} A${rx} ${ry} 0 0 0 ${x - rx} ${top}Z`, class: 'fnode-halo' }),
        svg('path', { d: body, class: 'fstore-body' }),
        svg('ellipse', { cx: x, cy: top, rx, ry, class: 'fstore-lid' }),
        svg('text', { x, y: 238, class: 'fnode-title' }, title),
        count,
        svg('text', { x, y: 316, class: 'fnode-sub' }, 'events appended'),
        svg('text', { x, y: 350, class: 'fstore-stream' }, sub),
    );
    return { group, count };
}

export function create2d(container, { appended }) {
    const ticker = createTicker();
    let disposed = false;
    let shownAppended = appended;

    const root = svg('svg', { viewBox: VIEW_BOX, class: 'flow-svg', role: 'img', 'aria-labelledby': 'flow-svg-title' });
    root.append(svg('title', { id: 'flow-svg-title' }, 'Applicants append to KurrentDB; Credit Check, Decision Engine and the underwriter read from it and append back; each application ends Approved or Denied.'));

    const defs = svg('defs');
    const arrow = svg('marker', { id: 'flow-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    arrow.append(svg('path', { d: 'M0 1 L9 5 L0 9z', class: 'fedge-arrow' }));
    const glow = svg('filter', { id: 'flow-glow', x: '-100%', y: '-100%', width: '300%', height: '300%' });
    glow.append(svg('feGaussianBlur', { stdDeviation: 6, result: 'blur' }));
    const merge = svg('feMerge');
    merge.append(svg('feMergeNode', { in: 'blur' }), svg('feMergeNode', { in: 'SourceGraphic' }));
    glow.append(merge);
    defs.append(arrow, glow);

    const edgeLayer = svg('g', { class: 'fedges' });
    const nodeLayer = svg('g', { class: 'fnodes' });
    const labelLayer = svg('g', { class: 'flabels' });
    const tokenLayer = svg('g', { class: 'ftokens' });
    root.append(defs, edgeLayer, nodeLayer, labelLayer, tokenLayer);
    container.append(root); // in the document before measuring paths

    const paths = drawEdges(edgeLayer, labelLayer);
    const nodeGroups = new Map();
    let countText;
    for (const node of nodes) {
        if (node.kind === 'store') {
            const store = drawStore(node, layout.store, appended);
            countText = store.count;
            nodeGroups.set(node.id, store.group);
        } else {
            nodeGroups.set(node.id, drawBox(node, layout[node.id]));
        }
        nodeLayer.append(nodeGroups.get(node.id));
    }

    function setActive(key, delta) {
        const path = paths.get(key);
        path.dataset.active = String(Number(path.dataset.active) + delta);
    }

    function hit(nodeId, color) {
        const group = nodeGroups.get(nodeId);
        group.style.setProperty('--hit', color);
        group.classList.remove('hit');
        void group.getBoundingClientRect(); // restart the animation
        group.classList.add('hit');
    }

    return {
        // token: { hue, initials, appended } — appended is this event's number in the session.
        // Resolves true when the route completed, false when dispose() interrupted it.
        async play(route, application, token) {
            if (disposed) return false;
            const color = `hsl(${token.hue} 85% 66%)`;
            const dot = svg('g', { class: 'ftoken' });
            dot.style.setProperty('--token', color);
            dot.append(svg('circle', { r: 14, class: 'ftoken-dot', filter: 'url(#flow-glow)' }), svg('text', { y: 4, class: 'ftoken-text' }, token.initials));
            const start = paths.get(edgeKey(...route.hops[0])).getPointAtLength(0);
            dot.setAttribute('transform', `translate(${start.x} ${start.y})`);
            tokenLayer.append(dot);

            const completed = await playRoute(route, ticker, () => disposed, {
                depart: (from, to) => setActive(edgeKey(from, to), 1),
                move: (from, to, t) => {
                    const path = paths.get(edgeKey(from, to));
                    const p = path.getPointAtLength(t * path.getTotalLength());
                    dot.setAttribute('transform', `translate(${p.x} ${p.y})`);
                },
                arrive: (from, to) => {
                    setActive(edgeKey(from, to), -1);
                    hit(to, color);
                    if (to === 'store' && token.appended > shownAppended) {
                        shownAppended = token.appended;
                        countText.textContent = String(shownAppended);
                    }
                },
            });

            dot.classList.add('leaving');
            setTimeout(() => dot.remove(), 500);
            return completed;
        },

        dispose() {
            disposed = true;
            ticker.stop();
            root.remove();
        },
    };
}
