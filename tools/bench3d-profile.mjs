// The CPU profile of `tools/bench3d.mjs`: where the main thread's time went.

/**
 * @typedef {object} Node
 * @property {number} id
 * @property {{ functionName: string; url: string; lineNumber: number }} callFrame
 * @property {number[]} [children]
 */
/** @typedef {{ nodes: Node[]; samples?: number[]; timeDeltas?: number[] }} Profile */
/** @typedef {[string, number]} Spent a function and its ms */

const SKIP = /^\((?<state>root|idle|program|garbage collector)\)/u;

const place = (/** @type {string} */ url) => {
  const source = /\/(?<path>src\/.*?|deps\/[^?]*?)(?<query>\?.*)?$/u.exec(url)?.groups?.['path'];
  const file = source ?? url.split('/').at(-1)?.split('?')[0] ?? '';
  return file.replace(/^src\//u, '').replace(/^deps\//u, '');
};

const nameOf = (/** @type {Node} */ node) => {
  const { functionName, url, lineNumber } = node.callFrame;
  const line = url === '' ? '' : `:${lineNumber + 1}`;
  return `${functionName === '' ? '(anonymous)' : functionName} ${place(url)}${line}`.trim();
};

const bump = (/** @type {Map<string, number>} */ map, /** @type {string} */ key, /** @type {number} */ ms) => {
  map.set(key, (map.get(key) ?? 0) + ms);
};

/** The ms each node spent in itself. @param {Profile} profile */
const selfTimes = (profile) => {
  /** @type {Map<number, number>} */
  const self = new Map();
  for (const [i, id] of (profile.samples ?? []).entries()) {
    self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas?.[i] ?? 0) / 1000);
  }
  return self;
};

/** The 50 functions with the most time. @param {Map<string, number>} map */
const top = (map) =>
  [...map]
    .filter(([key]) => !SKIP.test(key))
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 50)
    .map(/** @returns {Spent} */ ([key, ms]) => [key, Math.round(ms)]);

/** The hottest functions of a profile, by their own time and with what they call. @param {Profile} profile */
export function hottest(profile) {
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  /** @type {Map<number, number>} */
  const parent = new Map();
  for (const node of profile.nodes) {
    for (const child of node.children ?? []) {
      parent.set(child, node.id);
    }
  }
  const named = (/** @type {number} */ id) => {
    const node = nodes.get(id);
    if (!node) {
      throw new Error(`profile: no node ${id}`);
    }
    return nameOf(node);
  };
  /** @type {Map<string, number>} */
  const own = new Map();
  /** @type {Map<string, number>} */
  const inclusive = new Map();
  for (const [id, ms] of selfTimes(profile)) {
    bump(own, named(id), ms);
    const seen = new Set();
    let at = /** @type {number | undefined} */ (id);
    while (at !== undefined) {
      const key = named(at);
      if (!seen.has(key)) {
        seen.add(key);
        bump(inclusive, key, ms);
      }
      at = parent.get(at);
    }
  }
  const spent = (/** @type {string} */ key) => Math.round(own.get(key) ?? 0);
  return {
    idle: spent('(idle)'),
    gc: spent('(garbage collector)'),
    program: spent('(program)'),
    self: top(own),
    total: top(inclusive),
  };
}
