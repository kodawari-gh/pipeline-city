// What `tools/shot-case.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/** True once the 3D world is up. */
export function worldIsUp() {
  return globalThis.__board?.three === true;
}

/** Every hover id of the scene. */
export function hoverIds() {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  return board.ids();
}

export async function pressPower() {
  const { powerButton } = await import('/src/app/store.ts');
  powerButton();
}

/** The camera as it is, and where it flies to. */
export function goalAndView() {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  return { goal: board.goal(), view: board.view() };
}

/**
 * Shows an exact view: layout x, y, z (y is negated, as `lookAt` does), yaw, pitch and height.
 * @param {number[]} pose
 */
export function jumpTo([x = 0, y = 0, z = 0, yaw = 0, pitch = 0, height = 0]) {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  const v = { x, y: -y, z, yaw, pitch, fov: 26, height };
  board.jumpRaw(v);
  return v;
}

/**
 * Frames the first object found: a device of `specs`, then a hover id of `ids`. Returns the view, or null when there is none.
 * @param {{ specs: string[], ids: string[], framing: { yaw: number, pitch: number, fill: number } }} wanted
 */
export function frameFirst({ specs, ids, framing }) {
  const board = globalThis.__board;
  if (board === undefined) {
    throw new Error('the page has no board hook');
  }
  for (const key of specs) {
    const v = board.frameSpec(key, framing);
    if (v !== null) {
      return v;
    }
  }
  for (const id of ids) {
    const v = board.frameId(id, framing);
    if (v !== null) {
      return v;
    }
  }
  return null;
}
