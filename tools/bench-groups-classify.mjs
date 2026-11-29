// How the group probe of `tools/bench-groups.mjs` files one draw: its section, its group and its detail (`bench-groups-probe.mjs` says how
// the parts work in the page). The installers share typed page globals (`__bg*`); each one is read at draw time, not at install time.

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** @typedef {import('three').Object3D} Object3D */
/** @typedef {import('./bench-groups-held.mjs').Held} Held */
/** @typedef {[string, string, string]} Class the section, the group and the detail */
/**
 * What is above an object: its top object in the scene, its device, and which roots it is under.
 * @typedef {{ top: Object3D | null; id: string | null; wires: boolean; caseRoot: boolean; roomKey: string | null }} Over
 */
/** @typedef {import('three').Material & { uniforms?: Record<string, unknown> }} Material */
/** @typedef {{ root: Object3D | null | undefined; material: Material | Material[]; isShadow: boolean }} Draw */
/**
 * @typedef {object} Passes the classes of the draws outside the main scene
 * @property {(root: Object3D | null | undefined) => boolean} isScene
 * @property {(draw: Draw) => Class} city
 * @property {(material: Material | Material[]) => Class} flat
 */

/** In the page: sets `__bgOver`, what is above an object, up to its top object in the scene. */
export function installOver() {
  globalThis.__bgOver = (object, held) => {
    const scene = globalThis.__board?.scene;
    /** @type {Over} */
    const over = { top: null, id: null, wires: false, caseRoot: false, roomKey: null };
    for (let p = /** @type {Object3D | null} */ (object); p; p = p.parent) {
      /** @type {unknown} */
      const tag = p.userData.id;
      if (over.id === null && typeof tag === 'string') {
        over.id = tag;
      }
      over.wires ||= p === held.wires;
      over.caseRoot ||= held.caseRoots.has(p);
      over.roomKey ??= held.roomTops.get(p) ?? null;
      if (p.parent === scene) {
        over.top = p;
        break;
      }
    }
    return over;
  };
}

/** In the page: sets `__bgTagged`, the class of a part of the machine that has an id. */
export function installTaggedClass() {
  /** @type {Map<string, string>} */
  const KIND = new Map([
    ['cpu', 'CPU'],
    ['cooler', 'cooler'],
    ['ram', 'RAM'],
    ['gpu', 'GPU'],
    ['npu', 'NPU'],
    ['nic', 'NIC'],
    ['tpm', 'TPM'],
    ['psu', 'PSU'],
    ['radiator', 'radiator'],
    ['fan', 'fans'],
    ['vrm-sink', 'heatsinks'],
    ['ram-sink', 'heatsinks'],
    ['display', 'display'],
  ]);
  const byDevice = (/** @type {import('@/worker/game/types').DeviceSnap} */ d) => {
    if (d.kind !== 'storage') {
      return KIND.get(d.kind) ?? d.kind;
    }
    return d.slot.startsWith('sata') ? 'SATA drives' : 'NVMe';
  };
  globalThis.__bgTagged = (id, held) => {
    /** @type {[boolean, string][]} */
    const named = [
      [id.startsWith('cable.') || id.startsWith('cable:'), 'cables'],
      [id.startsWith('key:'), 'key stand'],
      [/\.fan\d+$/u.test(id), 'fans'],
      [id === 'psu', 'PSU'],
    ];
    const hit = named.find(([is]) => is);
    if (hit) {
      return /** @type {Class} */ (['machine', hit[1], id]);
    }
    const d = held.devs.get(id);
    /** @type {Class} */
    const found = d ? ['machine', byDevice(d), `${id} ${d.spec}`.trim()] : ['machine', 'other tagged', id];
    return found;
  };
}

/** In the page: sets `__bgMachine`, the class of a part of the machine. */
export function installMachineClass() {
  globalThis.__bgMachine = (object, over, held) => {
    if (over.id !== null) {
      return globalThis.__bgTagged(over.id, held);
    }
    if (over.wires) {
      return ['machine', 'cables', 'wires'];
    }
    const part = over.caseRoot ? 'case' : 'board';
    if ('isInstancedMesh' in object && object.isInstancedMesh === true) {
      return ['machine', 'screws/rivets (instanced)', part];
    }
    return ['machine', part, over.top.name === '' ? over.top.type : over.top.name];
  };
}

/** In the page: sets `__bgScene`, the class of a draw of the main scene. */
export function installSceneClass() {
  const roomKind = (/** @type {string} */ k) => {
    if (k === 'monitor') {
      return 'monitor';
    }
    if (k === 'outside') {
      return 'window (city quad)';
    }
    return /lamp|light|sconce|arc|led|glow|strip/iu.test(k) ? 'lamps' : 'props';
  };
  const room = (/** @type {Object3D} */ object, /** @type {Over} */ { roomKey, id }) => {
    /** @type {Class} */
    let found;
    if (roomKey !== null) {
      found = ['room', roomKind(roomKey), roomKey];
    } else if (id === null) {
      const instanced = 'isInstancedMesh' in object && object.isInstancedMesh === true;
      found = ['room', 'room static (merged)', instanced ? 'instanced' : 'merged mesh'];
    } else {
      found = ['room', 'props', id];
    }
    return found;
  };
  globalThis.__bgScene = (object, held) => {
    const over = globalThis.__bgOver(object, held);
    const { top } = over;
    if (!top) {
      return ['scene', 'detached', object.type];
    }
    const label = held.tops.get(top);
    if (label === 'machine') {
      return globalThis.__bgMachine(object, { ...over, top }, held);
    }
    if (label === 'room') {
      return room(object, over);
    }
    return ['scene', label ?? top.type, top.name];
  };
}

/** In the page: sets `__bgPasses`, the classes of the city's draws and of a quad's. */
export function installPassClass() {
  const isScene = (/** @type {Object3D | null | undefined} */ root) =>
    root !== null && root !== undefined && 'isScene' in root && root.isScene === true;
  globalThis.__bgPasses = {
    isScene,
    city: ({ root, material, isShadow }) => {
      /** @type {Class} */
      let found;
      if (root === globalThis.__board?.scene) {
        found = ['mirror', 'room-glass mirror', isShadow ? 'shadow' : 'room redraw'];
      } else if (isShadow) {
        found = ['city', 'city', 'sun shadow'];
      } else {
        found = ['city', 'city', isScene(root) ? 'city scene' : `quad ${globalThis.__bgNames.matName(material)}`];
      }
      return found;
    },
    flat: (material) => {
      const name = globalThis.__bgNames.matName(material);
      /** @type {Class} */
      const found =
        globalThis.__bg.phase === 'post'
          ? ['post', 'post passes', name]
          : ['other', 'other three draws', `quad ${name}`];
      return found;
    },
  };
}

/** In the page: sets `__bgClassify`, the class of any draw of the Three.js renderer. */
export function installClassify() {
  const main = (/** @type {Object3D} */ object, /** @type {import('three').WebGLRenderTarget | null} */ target) => {
    const G = globalThis.__bg;
    G.held ??= globalThis.__bgRefresh();
    if (target === null || target === G.held.mainTarget) {
      return globalThis.__bgScene(object, G.held);
    }
    /** @type {Class} */
    const found = ['other', 'main scene, other target', `${target.width}x${target.height}`];
    return found;
  };
  globalThis.__bgClassify = (object, material, isShadow) => {
    const G = globalThis.__bg;
    const board = globalThis.__board;
    const passes = globalThis.__bgPasses;
    const root = isShadow ? G.shadowScene : G.stack.at(-1);
    const target = board?.renderer.getRenderTarget() ?? null;
    if (G.phase === 'probe') {
      return ['probe', 'light probe', isShadow ? 'shadow' : 'cube face'];
    }
    if (G.phase === 'city') {
      return passes.city({ root, material, isShadow });
    }
    if (isShadow) {
      const other = root === board?.scene ? '' : ' (other scene)';
      return ['shadow', 'shadow passes', `${globalThis.__bgNames.lightName(target)}${other}`];
    }
    if (!passes.isScene(root)) {
      return passes.flat(material);
    }
    if (root === board?.scene) {
      return main(object, target);
    }
    return ['other', 'other three draws', `scene ${root?.type}`];
  };
}
