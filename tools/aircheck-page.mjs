// What `tools/aircheck.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/** The WebGL renderer's name, `?` when the browser hides it. */
export function glName() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return String(gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?');
}

/** The airflow lens on, the stage at 4x speed. */
export async function lensOn() {
  const { airflowLens } = await import('/src/app/hover.ts');
  const build = globalThis.__build;
  if (build === undefined) {
    throw new Error('the page has no build hook');
  }
  airflowLens.value = true;
  build.speed.value = 4;
}

/**
 * Builds a basic machine of one case:board pair with a fan on every mount, switches it on, opens the case and lets the lens run.
 * Returns the parts the stage said something of.
 * @param {(number | undefined)[]} pair
 */
export async function buildMachine([c, b]) {
  const B = globalThis.__build;
  if (B === undefined) {
    throw new Error('the page has no build hook');
  }
  /** @type {string[]} */
  const said = [];
  /** @param {string} spec @param {string} [slot] */
  const fit = async (spec, slot) => {
    await B.fit(spec, slot);
    const text = B.refusal.peek()?.text ?? '';
    B.refusal.value = null;
    if (text !== '') {
      said.push(slot === undefined ? spec : `${spec}@${slot}`);
    }
    return text === '';
  };
  await B.clear();
  await fit(`case${String(c)}`);
  await fit(`board${String(b)}`);
  // (the first supply that fits the board's socket)
  for (const psu of ['psu2', 'psu1', 'psu0', 'psu3']) {
    if (await fit(psu)) {
      break;
    }
  }
  await fit('cpu1');
  await fit('cooler0');
  await fit('ram1', 'dimm0');
  const { fanSlots } = await import('/src/features/board/sim/board.ts');
  for (const slot of fanSlots(B.board).filter((s) => !s.id.includes('.'))) {
    await fit(`fan${slot.size}`, slot.id);
  }
  B.game.powerButton();
  if ('advanceBaseTick' in B.game && typeof B.game.advanceBaseTick === 'function') {
    B.game.advanceBaseTick();
  }
  B.snaps.drop();
  B.openInside(true);
  await new Promise((resolve) => {
    setTimeout(resolve, 6500);
  });
  return said;
}

/** What the lens shows now: the flow, the particles of each kind, the fans and the cost of a frame. */
export async function measureAir() {
  const lens = globalThis.__air;
  const parts = lens?.particlesNow;
  const sim = lens?.simNow;
  const plan = lens?.planNow;
  if (!lens || !parts || !sim || !plan) {
    throw new Error('the page has no airflow lens');
  }
  const { fanBank } = await import('/src/core/render/fanmotor.ts');
  // (kinds: 1 air, 2 jet out of the case, 3 room air drawn in)
  let air = 0,
    exhaust = 0,
    intake = 0,
    nan = 0;
  for (let i = 0; i < parts.count; i++) {
    if (parts.K[i] === 1) {
      air++;
    } else if (parts.K[i] === 2) {
      exhaust++;
    } else if (parts.K[i] === 3) {
      intake++;
    }
    const h = (i * parts.P.length) / parts.cap;
    const values = [parts.T[i], parts.A[i], parts.P[h], parts.P[h + 1], parts.P[h + 2]];
    if (!values.every((v) => Number.isFinite(v))) {
      nan++;
    }
  }
  // (the supply's fan, bank `psu`, is turned by the lens itself: the 3D machine has no fan for it to publish)
  const weak = sim.banks.filter((k) => !k.startsWith('gpu:') && k !== 'psu' && fanBank.level(k) < 0.5);
  return {
    ready: sim.field.ready,
    inflow: sim.inflow,
    air,
    exhaust,
    intake,
    nan,
    psuFan: plan.fans.some((f) => f.bank === 'psu'),
    psuPart: lens.partsNow.some((q) => q.kind === 'psu'),
    fans: plan.fans.length,
    weak,
    cost: lens.cost,
  };
}
