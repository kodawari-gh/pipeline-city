// What the group probe of `tools/bench-groups.mjs` reads of the frame's parts, and the names it gives to materials and shadow maps
// (`bench-groups-probe.mjs` says how the parts work in the page).

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** @typedef {import('three').Object3D} Object3D */
/** @typedef {ReturnType<BoardHook['parts']>} Parts */
/**
 * @typedef {object} Held what the frame's parts are, as the probe last read them
 * @property {Map<Object3D, string>} tops the top objects of the scene, by their part
 * @property {Map<Object3D, string>} roomTops the room's own parts, by their field
 * @property {Map<string, import('@/worker/game/types').DeviceSnap>} devs
 * @property {Set<Object3D>} caseRoots
 * @property {Object3D | null} wires
 * @property {unknown} mainTarget
 * @property {Object3D | null} outside the city's own scene
 */
/**
 * @typedef {object} Names
 * @property {(m: import('./bench-groups-classify.mjs').Material | import('./bench-groups-classify.mjs').Material[] | undefined) => string} matName
 * @property {(target: import('three').WebGLRenderTarget | null) => string} lightName
 */

/** In the page: sets `__bgTops`, the top objects of the scene, each by the part that owns it. */
export function installPartTops() {
  /** @param {unknown} v @returns {v is Object3D} */
  function isObject(v) {
    return typeof v === 'object' && v !== null && 'isObject3D' in v && v.isObject3D === true;
  }
  globalThis.__bgTops = (pr) => {
    /** @type {Map<Object3D, string>} */
    const tops = new Map();
    /** @type {[string, Object3D | undefined][]} */
    const named = [
      ['machine', pr.machine?.root],
      ['room', pr.room?.root],
      ['hand', pr.hand?.root],
    ];
    for (const [label, root] of named) {
      if (root) {
        tops.set(root, label);
      }
    }
    /** @type {[string, unknown][]} */
    const parts = Object.entries(pr);
    for (const [k, part] of parts) {
      if (!(part instanceof Object) || k === 'machine' || k === 'room' || k === 'hand') {
        continue;
      }
      /** @type {unknown[]} */
      const values = Object.values(part);
      for (const v of values) {
        if (isObject(v) && v.parent === globalThis.__board?.scene && !tops.has(v)) {
          tops.set(v, k);
        }
      }
    }
    return tops;
  };
}

/** In the page: sets `__bgRoomTops`, the room's own parts: each field that is an object, or holds a root. */
export function installRoomTops() {
  /** @param {unknown} v @returns {v is Object3D} */
  function isObject(v) {
    return typeof v === 'object' && v !== null && 'isObject3D' in v && v.isObject3D === true;
  }
  globalThis.__bgRoomTops = (pr) => {
    /** @type {Map<Object3D, string>} */
    const roomTops = new Map();
    /** @type {[string, unknown][]} */
    const fields = pr.room ? Object.entries(pr.room) : [];
    for (const [k, v] of fields) {
      if (isObject(v) && v !== pr.room?.root) {
        roomTops.set(v, k);
      } else if (v instanceof Object && 'root' in v && isObject(v.root)) {
        roomTops.set(v.root, k);
      }
    }
    /** @type {{ room: { monitor?: { bias?: Object3D } } | null }} */
    const { room } = pr;
    if (room?.monitor?.bias) {
      roomTops.set(room.monitor.bias, 'monitor');
    }
    return roomTops;
  };
}

/** In the page: sets `__bgRefresh`, which reads the frame's parts again. */
export function installHeld() {
  const board = globalThis.__board;
  if (!board) {
    return;
  }
  globalThis.__bgRefresh = () => {
    const pr = board.parts();
    /** @type {{ room: { outside?: { scene?: Object3D } } | null }} */
    const { room } = pr;
    return {
      tops: globalThis.__bgTops(pr),
      roomTops: globalThis.__bgRoomTops(pr),
      devs: new Map((pr.machine?.devs ?? []).map((d) => [d.id, d])),
      caseRoots: new Set(pr.machine?.caseRoots),
      wires: pr.machine?.wires ?? null,
      mainTarget: pr.post?.scene?.target ?? null,
      outside: room?.outside?.scene ?? null,
    };
  };
}

/** In the page: sets `__bgNames`, the names of a material and of a light's shadow map. */
export function installNames() {
  const find = (/** @type {Object3D} */ root, /** @type {unknown} */ target) => {
    /** @type {string[]} */
    const found = [];
    root.traverse((o) => {
      /** @type {Object3D & { isLight?: boolean; shadow?: { map?: unknown } }} */
      const light = o;
      if (light.isLight === true && light.shadow?.map === target) {
        found.push(`${o.type}${o.name === '' ? '' : `:${o.name}`}`);
      }
    });
    return found.at(-1) ?? null;
  };
  const search = (/** @type {import('three').WebGLRenderTarget} */ target) => {
    const board = globalThis.__board;
    const own = board ? find(board.scene, target) : null;
    if (own !== null) {
      return own;
    }
    const outside = globalThis.__bg.held?.outside;
    if (outside && find(outside, target) !== null) {
      return 'city sun';
    }
    return target.depthTexture ? 'still depth picture' : `map ${target.width}x${target.height}`;
  };
  globalThis.__bgNames = {
    matName: (m) => {
      const [mm] = [m].flat();
      if (!mm) {
        return '?';
      }
      const base = [mm.name, mm.constructor.name].find((n) => n !== '') ?? mm.type;
      return mm.uniforms ? `${base}:${Object.keys(mm.uniforms).slice(0, 2).join(',')}` : base;
    },
    lightName: (target) => {
      if (!target) {
        return 'no target';
      }
      const { lightNames } = globalThis.__bg;
      const name = lightNames.get(target) ?? search(target);
      lightNames.set(target, name);
      return name;
    },
  };
}
