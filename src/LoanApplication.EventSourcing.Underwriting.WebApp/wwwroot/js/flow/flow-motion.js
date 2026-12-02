// Timing shared by the 2D and 3D renderers, so both play a route the same way.

const HOP_MS = 700;
const REDUCED_HOLD_MS = 450; // with reduced motion a token jumps, then rests this long on each node
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export const prefersReducedMotion = () => reducedMotion.matches;

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Progress is measured in time, not frames, so a tab that was hidden catches up on its next frame.
export function createTicker() {
    const tweens = new Set();
    let frame = 0;
    let stopped = false;

    function tick(now) {
        frame = 0;
        for (const tween of tweens) {
            tween.start ??= now;
            const t = tween.duration > 0 ? Math.min(1, (now - tween.start) / tween.duration) : 1;
            tween.update?.(t);
            if (t >= 1) {
                tweens.delete(tween);
                tween.resolve();
            }
        }
        if (tweens.size) frame = requestAnimationFrame(tick);
    }

    return {
        tween(duration, update) {
            if (stopped) return Promise.resolve();
            return new Promise((resolve) => {
                tweens.add({ duration, update, resolve, start: undefined });
                frame ||= requestAnimationFrame(tick);
            });
        },
        // Resolves every running tween, so the page's per-application queues move on to the next renderer.
        stop() {
            stopped = true;
            cancelAnimationFrame(frame);
            for (const tween of tweens) tween.resolve();
            tweens.clear();
        },
    };
}

// Plays one route. For each hop: depart(from, to), move(from, to, t) with t from 0 to 1, arrive(from, to).
// Resolves true when the token reaches the last node, false as soon as the renderer is disposed
// (the route was interrupted and has to be played again on the next renderer).
export async function playRoute(route, ticker, isDisposed, { depart, move, arrive }) {
    for (const [from, to] of route.hops) {
        if (isDisposed()) return false;
        depart(from, to);
        if (prefersReducedMotion()) {
            move(from, to, 1);
            arrive(from, to);
            await ticker.tween(REDUCED_HOLD_MS);
        } else {
            await ticker.tween(HOP_MS, (t) => move(from, to, easeInOut(t)));
            if (isDisposed()) return false;
            arrive(from, to);
        }
    }
    return true;
}
