// What `tools/powercheck.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/** The power lens on and the airflow lens off, the stage at 4x speed. */
export async function lensOn() {
  const { airflowLens, powerLens } = await import('/src/app/hover.ts');
  const build = globalThis.__build;
  if (build === undefined) {
    throw new Error('the page has no build hook');
  }
  powerLens.value = true;
  airflowLens.value = false;
  build.speed.value = 4;
}

/**
 * Builds a basic machine of one case:board pair with a fan on every mount, a graphics card and two drives, switches it on, opens the case and
 * lets the lens run. Returns the parts the stage said something of.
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
  // (a card with a lead of its own, a SATA drive with its power lead, an M.2 drive: the refusals say what the board has no room for)
  for (const spec of ['gpu2', 'ssd1', 'nvme2']) {
    await fit(spec);
  }
  B.game.powerButton();
  if ('advanceBaseTick' in B.game && typeof B.game.advanceBaseTick === 'function') {
    B.game.advanceBaseTick();
  }
  B.snaps.drop();
  B.openInside(true);
  await new Promise((resolve) => {
    setTimeout(resolve, 4500);
  });
  return said;
}

/** What the lens holds now, as plain values (`powercheck-facts.mjs` reads them). Null: it built nothing. */
export function readLens() {
  const build = globalThis.__build;
  const lens = globalThis.__power;
  if (build === undefined || lens === undefined) {
    throw new Error('the page has no power lens');
  }
  const { shapeNow: shape, drawNow: draw } = lens;
  if (!shape || !draw) {
    return null;
  }
  const { cables, devices } = build.snapshot;
  return {
    finite:
      shape.lines.every((l) => l.pts.length > 1 && l.pts.every((q) => q.every((v) => Number.isFinite(v)))) &&
      draw.level.every((v) => Number.isFinite(v)),
    wires: cables.map((x) => ({ id: x.id, connected: x.connected })),
    drives: devices.filter((d) => d.kind === 'storage' && d.slot.startsWith('sata')).map((d) => d.id),
    lines: shape.lines.map((l) => ({ cable: l.cable, kind: l.kind })),
    rings: shape.rings.map((q) => q.cable),
    nodeRoles: shape.nodes.map((n) => n.role),
    state: [...draw.state],
    open: [...draw.open],
    nodeState: [...draw.nodeState],
    tags: draw.tags.map((t) => ({ text: t.text, tone: t.tone })),
    parts: [...draw.parts.values()],
    roles: [...draw.roles.values()],
    strips: lens.flowsNow?.strips ?? 0,
    // (the plates of the hubs and the source)
    plates: lens.flowsNow?.plates ?? 0,
    cost: lens.cost,
  };
}

/**
 * Switches the machine off (the sim refuses while the cables carry live power) and pulls these cables out.
 * @param {string[]} ids
 */
export async function pullCables(ids) {
  const B = globalThis.__build;
  if (B === undefined) {
    throw new Error('the page has no build hook');
  }
  B.game.powerButton();
  B.snaps.drop();
  for (const id of ids) {
    B.edit((g) => g.disconnectCable(id));
  }
  await new Promise((resolve) => {
    setTimeout(resolve, 1200);
  });
}
