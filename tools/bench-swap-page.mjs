// The page side of `npm run bench:swap`: the frame-gap probe, the swaps and the numbers after each one.

/** The swaps, in the order the tool plays them. */
export const STEPS = ['ram out', 'ram back', 'nic out', 'cpu swap', 'cpu out', '24-pin unplug'];

/** Runs in the page: a probe for the longest gap between two frames inside a step (`globalThis.__gap`). */
export function installGap() {
  globalThis.__gap = { max: 0, last: performance.now(), on: false };
  /** @param {number} t */
  const tick = (t) => {
    const g = globalThis.__gap;
    if (g.on) {
      g.max = Math.max(g.max, t - g.last);
    }
    g.last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Runs in the page (serialised, so self-contained): puts the swaps on `globalThis.__swaps`, by their names. */
export function installSteps() {
  const B = globalThis.__build;
  if (B === undefined) {
    throw new Error('no stage');
  }
  /**
   * The first part of this kind that is fitted.
   * @param {import('@/worker/game/types').DeviceSnap['kind']} kind
   */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `installSteps` alone
  const fitted = (kind) => {
    const device = B.snapshot.devices.find((d) => d.kind === kind);
    if (device === undefined) {
      throw new Error(`no ${kind} fitted`);
    }
    return device;
  };
  globalThis.__swaps = new Map([
    [
      'ram out',
      async () => {
        globalThis.__ram = fitted('ram');
        await B.remove(`dev:${globalThis.__ram.id}`);
      },
    ],
    ['ram back', async () => B.fit(globalThis.__ram.spec)],
    ['nic out', async () => B.remove(`dev:${fitted('nic').id}`)],
    ['cpu swap', async () => B.fit(fitted('cpu').spec)],
    ['cpu out', async () => B.remove(`dev:${fitted('cpu').id}`)],
    ['24-pin unplug', async () => B.remove('cable:atx')],
  ]);
}

/**
 * Runs in the page (serialised, so self-contained): plays one swap on the stage and returns its numbers.
 * @param {string} name one of `STEPS`
 */
export async function swapStep(name) {
  const B = globalThis.__build;
  const step = globalThis.__swaps.get(name);
  if (B === undefined || step === undefined) {
    throw new Error(`no stage, or no such step: ${name}`);
  }
  const c0 = { ...B.cost };
  const g = globalThis.__gap;
  g.max = 0;
  g.on = true;
  const t0 = performance.now();
  await step();
  const ms = performance.now() - t0;
  await new Promise((resolve) => {
    setTimeout(resolve, 600);
  });
  g.on = false;
  const c1 = B.cost;
  const { info } = B.ctx.renderer;
  return {
    ms: Math.round(ms),
    builds: c1.builds - c0.builds,
    buildMs: Math.round(c1.buildMs - c0.buildMs),
    skipped: c1.skipped - c0.skipped,
    gapMs: Math.round(g.max),
    programs: info.programs?.length ?? 0,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1_048_576),
  };
}
