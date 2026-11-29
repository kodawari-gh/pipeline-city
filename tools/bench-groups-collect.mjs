// The recording window of the group probe of `tools/bench-groups.mjs` and what it reports: the rows, the lights and the objects with the
// most triangles (`bench-groups-probe.mjs` says how the parts work in the page).

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** @typedef {import('three').Object3D} Object3D */
/**
 * @typedef {Object3D & { isInstancedMesh?: boolean; count?: number; geometry?: import('three').BufferGeometry;
 *   material?: import('./bench-groups-classify.mjs').Material | import('./bench-groups-classify.mjs').Material[] }} Drawn
 */
/** @typedef {{ x: number; y: number; z: number }} Point */
/**
 * @typedef {object} TopDraw one of the objects with the most triangles
 * @property {string} sec
 * @property {string} group
 * @property {string} detail
 * @property {string} name
 * @property {string} type
 * @property {number} calls
 * @property {number} tris
 * @property {number} verts
 * @property {number} instances
 * @property {string} material
 * @property {Point | null} at
 */
/** @typedef {Record<string, { count: number; lit: number }>} Lights the scene's lights, by type */
/**
 * @typedef {{ rows: import('./bench-groups-probe.mjs').Row[]; lights: Lights; topDraws: TopDraw[] }} Recorded what one window drew
 */
/** @typedef {{ start: () => void; stop: (top: number) => Recorded }} Recorder */

/** In the page: sets `__bgAt`, the centre of an object's box in the world (null: it has none to give). */
export function installBoxes() {
  const centre = (/** @type {Drawn} */ { geometry }) => {
    if (geometry && !geometry.boundingBox) {
      geometry.computeBoundingBox();
    }
    const box = geometry?.boundingBox;
    if (!box) {
      return [0, 0, 0];
    }
    const { min, max } = box;
    return [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2];
  };
  globalThis.__bgAt = (object) => {
    try {
      object.updateWorldMatrix(true, false);
      const [cx, cy, cz] = centre(object);
      const m = object.matrixWorld.elements;
      const axis = (/** @type {number} */ i) => Math.round(m[i] * cx + m[i + 4] * cy + m[i + 8] * cz + m[i + 12]);
      return { x: axis(0), y: axis(1), z: axis(2) };
    } catch {
      return null; // (no box)
    }
  };
}

/** In the page: sets `__bgDraws`, the objects with the most triangles in the window. */
export function installTopDraws() {
  globalThis.__bgDraws = (top) =>
    [...globalThis.__bg.objs.values()]
      .toSorted((a, b) => b.tris - a.tris)
      .slice(0, top)
      .map((e) => {
        const o = e.object;
        const at = globalThis.__bgAt(o);
        /** @type {{ count?: number } | undefined} */
        const position = o.geometry?.attributes.position;
        return {
          sec: e.sec,
          group: e.grp,
          detail: e.det,
          name: o.name,
          type: o.type,
          calls: e.calls,
          tris: e.tris,
          verts: position?.count ?? 0,
          instances: o.isInstancedMesh === true ? (o.count ?? 0) : 0,
          material: globalThis.__bgNames.matName(o.material),
          at,
        };
      });
}

/** In the page: sets `__bgWindow`, which starts and stops a recording. */
export function installWindow() {
  const tally = () => {
    /** @type {Lights} */
    const lights = {};
    globalThis.__board?.scene.traverse((o) => {
      /** @type {Object3D & { isLight?: boolean; intensity?: number }} */
      const light = o;
      if (light.isLight !== true) {
        return;
      }
      const k = `${o.type}${o.castShadow ? ' (shadow)' : ''}`;
      lights[k] ??= { count: 0, lit: 0 };
      lights[k].count += 1;
      if (o.visible && (light.intensity ?? 0) > 0) {
        lights[k].lit += 1;
      }
    });
    return lights;
  };
  globalThis.__bgWindow = {
    start: () => {
      const G = globalThis.__bg;
      G.rows = new Map();
      G.objs = new Map();
      G.lightNames = new Map();
      G.held = globalThis.__bgRefresh();
      G.rec = true;
    },
    stop: (top) => {
      const G = globalThis.__bg;
      G.rec = false;
      const lights = tally();
      return { rows: [...G.rows.values()], lights, topDraws: globalThis.__bgDraws(top) };
    },
  };
}
