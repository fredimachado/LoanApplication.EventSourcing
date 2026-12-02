import {
    AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, EdgesGeometry, Fog, GridHelper,
    HemisphereLight, DirectionalLight, Line, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial,
    PerspectiveCamera, QuadraticBezierCurve3, Scene, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { nodes, edges, edgeKey } from './flow-model.js';
import { createTicker, playRoute, prefersReducedMotion } from './flow-motion.js';

// 3D view: the same nodes as the 2D view, laid out on a floor. KurrentDB grows one disc per appended event.

const BACKGROUND = 0x0d121b; // matches .flow-stage in site.css
const MAX_DISCS = 24; // older discs drop off the bottom; the label keeps the full count
const DISC_STEP = 0.06;
const STORE_BASE = 0.3;
const STORE_PORT = STORE_BASE + DISC_STEP * MAX_DISCS + 0.3; // tokens arrive just above a full stack

// Same positions as the 2D layout: x/z = (2D x/y − centre) / 50.
const positions = {
    applicants: [-8.1, 0],
    store: [-3.4, 0],
    creditCheck: [2.5, -3],
    decision: [2.5, 0],
    underwriter: [2.5, 3],
    approved: [7.8, -1.8],
    denied: [7.8, 1.8],
};

// Kind colours come from the design tokens in site.css.
const kindToken = { producer: '--accent', store: '--accent', worker: '--progress', human: '--review' };
const css = getComputedStyle(document.documentElement);
const colorOf = (node) => new Color(css.getPropertyValue(node.tone ? `--${node.tone}` : kindToken[node.kind]).trim());

function label(className, lines) {
    const div = document.createElement('div');
    div.className = className;
    for (const [i, line] of lines.entries()) {
        const span = document.createElement('span');
        span.textContent = line;
        if (i > 0) span.className = 'sub';
        div.append(span);
    }
    return new CSS2DObject(div);
}

function glowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return new CanvasTexture(canvas);
}

export function create3d(container, { appended }) {
    // Throws when the browser has no WebGL; the page falls back to 2D.
    const renderer = new WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(BACKGROUND);
    renderer.domElement.className = 'flow-canvas';

    const labels = new CSS2DRenderer();
    labels.domElement.className = 'flow-labels';

    const reduced = prefersReducedMotion();
    const ticker = createTicker();
    let disposed = false;
    let shownAppended = appended;

    const scene = new Scene();
    scene.fog = new Fog(BACKGROUND, 22, 48);
    scene.add(new HemisphereLight(0xc9d6ff, 0x0b0f17, 0.55));
    const sun = new DirectionalLight(0xffffff, 1.1);
    sun.position.set(6, 12, 8);
    scene.add(sun);
    const grid = new GridHelper(48, 48, 0x2e3a50, 0x182030);
    scene.add(grid);

    const camera = new PerspectiveCamera(38, 1, 0.1, 200);
    camera.position.set(-2, 14, 12);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.6, 0);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 8;
    controls.maxDistance = 32;
    controls.maxPolarAngle = 1.38;
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.35;

    // ---------- Nodes ----------

    const ports = new Map(); // node id → where tokens arrive
    const pulses = new Map(); // node id → { materials, base, level }
    let storeLabel;
    const discs = [];
    const discGeometry = new CylinderGeometry(1.05, 1.05, DISC_STEP * 0.7, 48);

    for (const node of nodes) {
        const [x, z] = positions[node.id];
        const color = colorOf(node);
        const [title, sub] = node.label.split('\n');

        if (node.kind === 'store') {
            const base = new Mesh(new CylinderGeometry(1.25, 1.35, STORE_BASE, 48),
                new MeshStandardMaterial({ color: 0x111723, emissive: color, emissiveIntensity: 0.12, roughness: 0.5 }));
            base.position.set(x, STORE_BASE / 2, z);
            const ring = new Mesh(new TorusGeometry(1.3, 0.025, 8, 64), new MeshBasicMaterial({ color }));
            ring.rotation.x = Math.PI / 2;
            ring.position.set(x, STORE_BASE, z);
            scene.add(base, ring);
            pulses.set(node.id, { materials: [base.material], base: 0.12, level: 0 });
            ports.set(node.id, new Vector3(x, STORE_PORT, z));
            storeLabel = label('flabel flabel-store', [title, '', sub]);
            scene.add(storeLabel);
            continue;
        }

        const outcome = node.kind === 'outcome';
        const box = new BoxGeometry(outcome ? 2.2 : 2.8, outcome ? 0.5 : 0.7, outcome ? 1.1 : 1.4);
        const mesh = new Mesh(box, new MeshStandardMaterial({ color: 0x111723, emissive: color, emissiveIntensity: 0.08, roughness: 0.55, metalness: 0.2 }));
        const height = box.parameters.height;
        mesh.position.set(x, height / 2, z);
        const outline = new LineSegments(new EdgesGeometry(box), new LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
        outline.position.copy(mesh.position);
        scene.add(mesh, outline);
        pulses.set(node.id, { materials: [mesh.material], base: 0.08, level: 0 });
        ports.set(node.id, new Vector3(x, height + 0.35, z));

        // Edge labels would pile up over the workers in 3D, so each consumer's label names what it reads.
        const reads = node.subscribesTo && [node.subscribesTo, node.group].filter(Boolean).join(' · ');
        const tag = label(`flabel flabel-${node.kind}`, [title, reads || sub].filter(Boolean));
        tag.position.set(x, height + 0.55, z);
        tag.element.dataset.tone = node.tone ?? '';
        scene.add(tag);
    }

    function addDisc(hue) {
        const [x, z] = positions.store;
        const material = hue == null
            ? new MeshStandardMaterial({ color: 0x2e3a50, roughness: 0.6 })
            : new MeshStandardMaterial({ color: new Color().setHSL(hue / 360, 0.8, 0.6), emissive: new Color().setHSL(hue / 360, 0.8, 0.45), emissiveIntensity: 0.5, roughness: 0.4 });
        const disc = new Mesh(discGeometry, material);
        disc.position.set(x, 0, z);
        scene.add(disc);
        discs.push(disc);
        if (discs.length > MAX_DISCS) {
            const oldest = discs.shift();
            scene.remove(oldest);
            oldest.material.dispose();
        }
        discs.forEach((d, i) => (d.position.y = STORE_BASE + DISC_STEP * (i + 0.5)));
    }

    function showAppended(count) {
        storeLabel.element.children[1].textContent = `${count} events appended`;
    }

    for (let i = 0; i < Math.min(appended, MAX_DISCS); i++) addDisc(null);
    storeLabel.position.set(positions.store[0], STORE_PORT + 0.4, positions.store[1]);
    showAppended(appended);

    // ---------- Edges ----------

    // Hops into KurrentDB arc low, deliveries arc high, outcomes highest, so opposite directions do not overlap.
    const curves = new Map();
    const edgeLines = new Map();
    for (const edge of edges) {
        const from = ports.get(edge.from), to = ports.get(edge.to);
        const lift = edge.to === 'store' ? 1.1 : edge.label ? 2.4 : edge.from === 'store' ? 3.2 : 1.1;
        const control = from.clone().add(to).multiplyScalar(0.5);
        control.y += lift * 2;
        const curve = new QuadraticBezierCurve3(from, control, to);
        const line = new Line(new BufferGeometry().setFromPoints(curve.getPoints(48)),
            new LineBasicMaterial({ color: 0x8b9cff, transparent: true, opacity: 0.22 }));
        line.userData.active = 0;
        scene.add(line);
        const key = edgeKey(edge.from, edge.to);
        curves.set(key, curve);
        edgeLines.set(key, line);
    }

    function setActive(key, delta) {
        const line = edgeLines.get(key);
        line.userData.active += delta;
        line.material.opacity = line.userData.active > 0 ? 0.75 : 0.22;
    }

    // ---------- Tokens ----------

    const tokenGeometry = new SphereGeometry(0.2, 24, 16);
    const glow = glowTexture();

    // ---------- Loop ----------

    function resize() {
        const width = container.clientWidth, height = container.clientHeight;
        if (!width || !height) return;
        renderer.setSize(width, height);
        labels.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }
    const observer = new ResizeObserver(resize);
    container.append(renderer.domElement, labels.domElement);
    observer.observe(container);
    resize();

    let frame = 0;
    let last = performance.now();
    function loop(now) {
        frame = requestAnimationFrame(loop);
        const delta = Math.min((now - last) / 1000, 0.1);
        last = now;
        for (const pulse of pulses.values()) {
            if (pulse.level <= 0.001) continue;
            pulse.level *= Math.exp(-delta * 3);
            for (const material of pulse.materials) material.emissiveIntensity = pulse.base + pulse.level * 1.6;
        }
        controls.update(delta);
        renderer.render(scene, camera);
        labels.render(scene, camera);
    }
    frame = requestAnimationFrame(loop);

    return {
        // token: { hue, initials, appended } — appended is this event's number in the session.
        // Resolves true when the route completed, false when dispose() interrupted it.
        async play(route, application, token) {
            if (disposed) return false;
            const color = new Color().setHSL(token.hue / 360, 0.85, 0.66);
            const sphere = new Mesh(tokenGeometry, new MeshBasicMaterial({ color }));
            const halo = new Sprite(new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true }));
            halo.scale.setScalar(1.3);
            sphere.add(halo);
            sphere.position.copy(ports.get(route.hops[0][0]));
            scene.add(sphere);

            const completed = await playRoute(route, ticker, () => disposed, {
                depart: (from, to) => setActive(edgeKey(from, to), 1),
                move: (from, to, t) => curves.get(edgeKey(from, to)).getPoint(t, sphere.position),
                arrive: (from, to) => {
                    setActive(edgeKey(from, to), -1);
                    pulses.get(to).level = 1;
                    // Events numbered up to `appended` already have a disc from creation; a route the
                    // previous renderer left unfinished is replayed here and must not add a second one.
                    if (to === 'store') {
                        if (token.appended > appended) addDisc(token.hue);
                        if (token.appended > shownAppended) showAppended((shownAppended = token.appended));
                    }
                },
            });

            scene.remove(sphere);
            sphere.material.dispose();
            halo.material.dispose();
            return completed;
        },

        dispose() {
            disposed = true;
            ticker.stop();
            cancelAnimationFrame(frame);
            observer.disconnect();
            controls.dispose();
            scene.traverse((object) => {
                object.geometry?.dispose();
                for (const material of [object.material].flat()) material?.dispose();
            });
            discGeometry.dispose();
            tokenGeometry.dispose();
            glow.dispose();
            renderer.dispose();
            renderer.domElement.remove();
            labels.domElement.remove();
        },
    };
}
