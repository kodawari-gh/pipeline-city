/**
 * The `?debug` overlay: frame rate, frame times, the tier, the pixel ratio, the canvas size, the draw calls, the viewport, and the controls for the
 * render scale, the post passes, the sun's shadow, the lamp cap, and the hides of the city and the machine (visibility only). Plain DOM, its own
 * rAF loop. Loaded only by `whenDebug` (`board3d.ts`): without `?debug` this module never runs.
 */
import type { WebGLRenderer } from 'three';
import { CHOICES, effective, tierRecord } from '../graphics';
import {
  backToAuto,
  lightsNow,
  overridden,
  nextLights,
  postOn,
  SCALES,
  setLights,
  setPost,
  setScale,
  setShadowsOn,
  shadowsOn,
} from './controls';
import { debugStats } from './city-layers';
import * as stats from './stats';
import { BTN, ON, debugButton } from './buttons';
import { createLayerHides, createRootHides } from './hides';

/** The city's layer toggles: the layer's key (`debugLayer`, `city-layers.ts`) and its button's label. Each is its own button; lit when the layer is off. */
export const CITY_LAYERS: readonly (readonly [string, string])[] = [
  ['lights', 'No city lights'],
  ['buildings', 'No buildings'],
  ['trees', 'No trees'],
  ['streets', 'No streets'],
  ['freeze', 'Freeze city'],
  ['cars', 'No cars'],
  ['sky', 'No city sky'],
  ['glow', 'No glow'],
  ['steam', 'No steam'],
  ['mirror', 'No mirror'],
  ['flat', 'City 1x'],
];

/** The readout is redrawn this often (ms). */
const SHOW_MS = 250;

/**
 * The panel's width cap. The main menu is centred (`.mainmenu`, ui.css) and its buttons are `clamp(13rem, 24vw, 17rem)` wide, so their left
 * edge is at least 50vw - 8.5rem. The panel is border-box, so this cap includes its padding. Its right edge is at the cap plus its 0.25rem
 * left offset: 50vw - 9.25rem, which leaves 0.75rem (12px at 16px) before the button. Any width of the window.
 */
export const PANEL_MAX_WIDTH = 'calc(50vw - 9.5rem)';

/** What the overlay reads. */
interface Scene {
  renderer: WebGLRenderer;
  canvas: HTMLCanvasElement;
  roots?: Parameters<typeof createLayerHides>[0];
}

interface Hides {
  layers: ReturnType<typeof createLayerHides>;
  roots: ReturnType<typeof createRootHides>;
}

/** The panel and its readout. The panel's own pointer and wheel events never reach the game. */
function createPanel() {
  const panel = document.createElement('div');
  panel.style.cssText =
    `position:fixed;top:4.5rem;left:0.25rem;z-index:10000;box-sizing:border-box;max-width:${PANEL_MAX_WIDTH};padding:0.4rem;border-radius:0.4rem;` +
    'background:rgba(0,0,0,0.6);color:#fff;font:0.8rem/1.35 ui-monospace,Menlo,Consolas,monospace;touch-action:manipulation;';
  const readout = document.createElement('pre');
  readout.style.cssText = 'margin:0 0 0.25rem;font:inherit;white-space:pre;';
  panel.append(readout);
  panel.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });
  panel.addEventListener(
    'wheel',
    (e) => {
      e.stopPropagation();
    },
    { passive: true },
  );
  return { panel, readout };
}

/** The controls. Each press changes one thing, then redraws (`show`). Copy only copies. */
function createButtons(hides: Hides, { show, copy }: { show: () => void; copy: () => void }) {
  const act = (label: string, change: () => void) =>
    debugButton(label, () => {
      change();
      show();
    });
  return {
    post: act('Post', () => {
      setPost(!postOn(effective.peek()));
    }),
    scales: SCALES.map((v) =>
      act(String(v), () => {
        setScale(v);
      }),
    ),
    shadows: act('Shadows', () => {
      setShadowsOn(!shadowsOn(effective.peek()));
    }),
    lights: act('Lights', () => {
      setLights(nextLights(lightsNow()));
    }),
    city: act('Hide city', () => {
      hides.roots.toggle('city');
    }),
    machine: act('Hide machine', () => {
      hides.roots.toggle('machine');
    }),
    layers: CITY_LAYERS.map(([k, label]) =>
      act(label, () => {
        hides.layers.toggle(k);
      }),
    ),
    // (Auto undoes every toggle)
    auto: act('Auto', () => {
      backToAuto();
      hides.roots.showAll();
      hides.layers.clear();
    }),
    copy: debugButton('Copy', copy),
  };
}

type Buttons = ReturnType<typeof createButtons>;

/** The buttons in the order the panel shows them. */
function controlsOf(b: Buttons): HTMLDivElement {
  const controls = document.createElement('div');
  controls.append(b.post, ...b.scales, b.shadows, b.lights, b.city, ...b.layers, b.machine, b.auto, b.copy);
  return controls;
}

/** Lights one button when `on`. */
function light(button: HTMLElement, on: boolean): void {
  button.style.cssText = BTN + (on ? ON : '');
}

/** The buttons' labels and lights, from the readout's numbers and the hides. */
function paintButtons(b: Buttons, hides: Hides, s: stats.StatsSnapshot): void {
  const g = effective.peek();
  b.post.textContent = `Post ${s.post ? 'on' : 'off'}`;
  light(b.post, s.post);
  for (const [i, button] of b.scales.entries()) {
    light(button, Math.abs(g.scale - (SCALES[i] ?? 0)) < 1e-3);
  }
  const shadowOn = shadowsOn(g);
  b.shadows.textContent = `Shadows ${shadowOn ? 'on' : 'off'}`;
  light(b.shadows, shadowOn);
  // (the lamp cap's name as the panel shows it: 4, All for 0)
  b.lights.textContent = `Lights ${CHOICES.lights.find(([v]) => v === s.lights)?.[1] ?? s.lights}`;
  light(b.city, hides.roots.hidden.city);
  light(b.machine, hides.roots.hidden.machine);
  for (const [i, button] of b.layers.entries()) {
    light(button, hides.layers.off.has(CITY_LAYERS[i]?.[0] ?? ''));
  }
  light(b.auto, tierRecord.peek().mode === 'auto' && !overridden());
}

/** The readout's numbers now. `calls`: the draw calls of the last frame that drew. */
function snapshotOf({ renderer, canvas, roots }: Scene, drawn: stats.DrawnFrames, calls: number): stats.StatsSnapshot {
  const g = effective.peek(),
    t = tierRecord.peek();
  const v = roots?.().layers;
  const city = v ? debugStats(v) : null;
  return {
    ...(city ? { cityTris: city.tris, cityCalls: city.calls } : {}),
    fps: drawn.fps(),
    avgMs: drawn.avg(),
    p95Ms: drawn.p95(),
    tier: t.tier,
    reason: t.reason,
    mode: t.mode,
    dpr: window.devicePixelRatio || 1,
    ratio: renderer.getPixelRatio(),
    w: canvas.width,
    h: canvas.height,
    calls,
    scale: g.scale,
    post: postOn(g),
    shadows: g.shadows,
    lights: lightsNow(),
    ...stats.viewportOf(globalThis.window, globalThis.window.screen ?? {}),
  };
}

/** The way with no clipboard API: select a hidden textarea and copy it. Returns whether it was copied. */
function copyByTextarea(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.append(ta);
  ta.select();
  let done = false;
  try {
    // oxlint-disable-next-line typescript/no-deprecated -- the only copy way where there is no clipboard API (plain http, old browsers)
    done = document.execCommand('copy');
  } catch {
    /* not copied */
  }
  ta.remove();
  return done;
}

/** Copies `text` and shows the result on `button` for a second. */
async function copyAndTell(text: string, button: { textContent: string | null }): Promise<void> {
  let done = false;
  try {
    await navigator.clipboard.writeText(text);
    done = true;
  } catch {
    /* no clipboard API here: the fallback below */
  }
  done ||= copyByTextarea(text);
  button.textContent = done ? 'Copied' : 'Copy';
  setTimeout(() => {
    button.textContent = 'Copy';
  }, 1000);
}

/**
 * `roots`: the city's and the machine's roots, now (the machine's changes when it is rebuilt). Without it the hides have nothing to hide.
 */
export function mountDebug({ renderer, canvas, roots }: Scene): void {
  const hides = { layers: createLayerHides(roots), roots: createRootHides(roots) };
  const drawn = new stats.DrawnFrames();
  // the draw calls are read and reset each frame by this loop (the game's own frames add up until then)
  renderer.info.autoReset = false;
  // the draw calls of the last frame that drew (a still frame draws nothing and keeps the last count)
  let drawCalls = 0;
  const { panel, readout } = createPanel();
  const snap = () => snapshotOf({ renderer, canvas, roots }, drawn, drawCalls);
  const show = (b: Buttons) => {
    const s = snap();
    readout.textContent = stats.statsText(s);
    paintButtons(b, hides, s);
  };
  const buttons: Buttons = createButtons(hides, {
    show: () => {
      show(buttons);
    },
    copy: () => {
      void copyAndTell(stats.statsText(snap()), buttons.copy);
    },
  });
  panel.append(controlsOf(buttons));
  document.body.append(panel);

  let lastShow = -Infinity;
  const frame = (now: number) => {
    // the draw calls since the last reset: a game frame that drew (a skipped or still rAF draws none)
    const n = renderer.info.render.calls;
    renderer.info.reset();
    drawn.tick(now, n);
    if (n > 0) {
      drawCalls = n;
    }
    hides.layers.sync();
    hides.roots.sync();
    if (now - lastShow >= SHOW_MS) {
      lastShow = now;
      show(buttons);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
