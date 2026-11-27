// What `tools/animcheck.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs. The
// helpers that several of them share are globals of the page (typed with the other dev hooks): `installWaits`, `installWatch` and
// `animcheck-poses.mjs` set them once, after the stage is up.

/**
 * @typedef {object} Waits the open stage of one run, and its waits
 * @property {BuildHook} stage
 * @property {(ms: number) => Promise<void>} sleep
 * @property {() => Promise<boolean>} idle waits for the running job to end. False: it did not end within 300 s
 * @property {() => Promise<void>} doorSettle waits for the side panel to stand open or shut
 * @property {() => number | null} doorAt how far the side panel has swung (0 to 1). Null: the case has none
 */
/** @typedef {{ rows: { s: string; door: number | null }[]; stop: () => void }} Watch the steps seen since it started */
/** @typedef {{ do: 'fit'; item: string; slot?: string } | { do: 'remove'; id: number | string } | { do: 'undo' }} Op a job of the stage */
/** @typedef {Awaited<ReturnType<typeof runJob>>} Result what a job did */

/** The WebGL renderer's name. '?': Chrome does not tell it. */
export function rendererName() {
  const g = document.createElement('canvas').getContext('webgl2');
  const info = g?.getExtension('WEBGL_debug_renderer_info');
  return g && info ? String(g.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '?';
}

/** In the page: sets `__anim` and the animation speed. @param {number} speed */
export function installWaits(speed) {
  const stage = globalThis.__build;
  if (stage === undefined) {
    throw new Error('the page has no build stage');
  }
  stage.speed.value = speed;
  /** @type {(ms: number) => Promise<void>} */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `installWaits` alone
  const sleep = async (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  const running = () => Boolean(stage.anim) || stage.status.peek().busy;
  globalThis.__anim = {
    stage,
    sleep,
    idle: async () => {
      const t0 = performance.now();
      await sleep(40);
      while (running() && performance.now() - t0 < 300_000) {
        await sleep(40);
      }
      return !running();
    },
    doorSettle: async () => {
      for (let i = 0; i < 120; i += 1) {
        const t = stage.machine.door?.t;
        if (t === undefined || t === 0 || t === 1) {
          return;
        }
        await sleep(50);
      }
    },
    doorAt: () => {
      const { door } = stage.machine;
      return door ? Number(door.t.toFixed(2)) : null;
    },
  };
}

/** In the page: sets `__animWatch`, which samples the step and the side panel every frame until `stop`. */
export function installWatch() {
  globalThis.__animWatch = () => {
    const { stage, doorAt } = globalThis.__anim;
    /** @type {Watch['rows']} */
    const rows = [];
    /** @type {string | null} */
    let last = null;
    let stopped = false;
    const sample = () => {
      const s = stage.status.peek().step;
      if (s !== last) {
        last = s;
        rows.push({ s, door: doorAt() });
      }
      if (!stopped) {
        requestAnimationFrame(sample);
      }
    };
    sample();
    return {
      rows,
      stop: () => {
        stopped = true;
      },
    };
  };
}

/** In the page: runs a job and returns what it did. @param {{ label: string; op: Op }} job */
export async function runJob({ label, op }) {
  const { stage, idle, doorSettle, doorAt } = globalThis.__anim;
  const t0 = performance.now();
  const watch = globalThis.__animWatch();
  /** @type {string | null} */
  let error = null;
  try {
    if (op.do === 'fit') {
      await stage.fit(op.item, op.slot);
    } else if (op.do === 'remove') {
      await stage.remove(`dev:${op.id}`);
    } else {
      await stage.undo();
    }
  } catch (error_) {
    const stack = error_ instanceof Error ? (error_.stack ?? '') : '';
    error = (stack === '' ? String(error_) : stack).slice(0, 300);
  }
  const done = await idle();
  watch.stop();
  await doorSettle();
  return {
    label,
    ms: Math.round(performance.now() - t0),
    done,
    error,
    steps: watch.rows.filter((r) => r.s !== ''),
    final: { open: stage.machine.doorOpen, t: doorAt() },
    refusal: stage.refusal.peek()?.text ?? null,
    caseTier: stage.board.caseTier,
  };
}

/** A fresh build of the same game: every part must stand where the animation left it. Returns the words for those that do not. */
export async function freshDiff() {
  const { stage, sleep } = globalThis.__anim;
  const before = globalThis.__animPoses();
  stage.rebuildAll();
  await sleep(600);
  return globalThis.__animDiff(before, globalThis.__animPoses());
}

/** How far the side panel of the standing case has to swing before a step's work starts. */
export async function doorClearAt() {
  const { doorWait } = await import('/src/features/board/render/three/casedoor.ts');
  const { CASE_KIND } = await import('/src/features/room/render/shell/casedecor.ts');
  const tier = globalThis.__anim.stage.board.caseTier;
  const kind = CASE_KIND[tier];
  if (kind === undefined) {
    throw new Error(`no case kind for tier ${tier}`);
  }
  return doorWait(kind);
}

/** Takes every part out and waits. */
export async function clearStage() {
  const { stage, idle } = globalThis.__anim;
  await stage.clear();
  await idle();
}

/** Puts a build of this level on the stage, and waits until it stands. @param {number} level */
export async function standBuild(level) {
  const { stage, idle, sleep } = globalThis.__anim;
  await stage.buildPreset({ name: 'x', level, ram: 1, storage: 1, gpus: 0, npus: 0 });
  await idle();
  await sleep(800);
}

/** Forgets the stage's last refusal. */
export function clearRefusal() {
  globalThis.__anim.stage.clearRefusal();
}

/** The parts of a kind in the bin, the cheapest first. @param {string} kind */
export async function binIds(kind) {
  const { binParts } = await import('/src/features/board/render/three/buildmode3d.ts');
  return binParts()
    .filter((x) => x.kind === kind)
    .toSorted((a, z) => (a.tier ?? 0) - (z.tier ?? 0))
    .map((x) => x.id);
}

/** Is a part of this spec in the machine? @param {string} spec */
export function isIn(spec) {
  return globalThis.__anim.stage.board.devices.some((d) => d.spec === spec);
}

/** The first part of this kind in the machine. Null: none. @param {string} kind */
export async function partOfKind(kind) {
  const { binParts } = await import('/src/features/board/render/three/buildmode3d.ts');
  const d = globalThis.__anim.stage.board.devices.find((x) => binParts().find((y) => y.id === x.spec)?.kind === kind);
  return d ? { id: d.id, spec: d.spec } : null;
}

/** The parts whose spec starts with these letters, in the machine's order. @param {string} prefix */
export function partsLike(prefix) {
  return globalThis.__anim.stage.board.devices
    .filter((d) => d.spec.startsWith(prefix))
    .map((d) => ({ id: d.id, slot: d.slot }));
}

/** The fan mounts of the case (not those on a part). */
export async function fanMounts() {
  const { fanSlots } = await import('/src/features/board/sim/board.ts');
  return fanSlots(globalThis.__anim.stage.board)
    .filter((s) => !s.id.includes('.'))
    .map((s) => ({ id: s.id, size: s.size }));
}
