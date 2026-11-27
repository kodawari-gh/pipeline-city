// Where `tools/animcheck.mjs` finds each drawn part, and what differs between two such looks. These run inside the page: Playwright sends
// each function's source alone, so each one holds all it needs.

/**
 * A part's world position, its turn about the view's axis, whether it shows, and its world rotation matrix.
 * @typedef {{ p: [number, number, number]; r: number; v: boolean; m: number[] }} PartPose
 */
/** @typedef {{ l: number[] }} SwingPose the angles of a socket's latches or of its lever */
/** @typedef {Record<string, PartPose | SwingPose | null>} Poses by `spec@slot`, `latch:<slot>` and `lever:<slot>`. Null: not drawn. */

/** In the page: sets `__animPoses`, which looks at every part of the stage. */
export function installPoses() {
  /** @param {import('three').Object3D} o @returns {PartPose} */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `installPoses` alone
  const poseOf = (o) => {
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    const at = (/** @type {number} */ i) => e[i] ?? 0;
    return {
      p: [at(12), at(13), at(14)],
      r: Math.atan2(at(1), at(0)),
      v: o.visible,
      // (each element of the rotation over the length of its column)
      m: [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => {
        const c = i - (i % 4);
        return at(i) / Math.hypot(at(c), at(c + 1), at(c + 2));
      }),
    };
  };
  globalThis.__animPoses = () => {
    const { stage } = globalThis.__anim;
    /** @type {Poses} */
    const out = {};
    for (const d of stage.board.devices) {
      const o = stage.objectOf(`dev:${d.id}`);
      out[`${d.spec}@${d.slot}`] = o ? poseOf(o) : null;
    }
    // the socket latches and the CPU load lever are parts of the socket, not of the part: a motion swings them, and they must end where a fresh build has them
    stage.machine.root.traverse((o) => {
      const { dimm, leverOf } = /** @type {{ dimm?: unknown; leverOf?: unknown }} */ (o.userData);
      if (typeof dimm === 'string' && dimm !== '') {
        out[`latch:${dimm}`] = { l: o.children.map((c) => c.rotation.x) };
      }
      if (typeof leverOf === 'string' && leverOf !== '') {
        out[`lever:${leverOf}`] = { l: [o.rotation.y] };
      }
    });
    return out;
  };
}

/** In the page: sets `__animDiff`, the words for what differs between two looks. */
export function installDiff() {
  /** @param {string} k @param {SwingPose} x @param {SwingPose} y */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `installDiff` alone
  const swung = (k, x, y) => {
    const dl = Math.max(0, ...x.l.map((q, i) => Math.abs(q - (y.l[i] ?? 0))));
    return dl > 0.05 ? [`${k}: swings ${dl.toFixed(2)} rad from a fresh build`] : [];
  };
  /** @param {string} k @param {PartPose} x @param {PartPose} y */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `installDiff` alone
  const moved = (k, x, y) => {
    const d = Math.hypot(x.p[0] - y.p[0], x.p[1] - y.p[1], x.p[2] - y.p[2]);
    const r = Math.abs(Math.atan2(Math.sin(x.r - y.r), Math.cos(x.r - y.r)));
    // (any turn about any axis: the largest change of a rotation matrix element)
    const t = Math.max(...x.m.map((q, i) => Math.abs(q - (y.m[i] ?? 0))));
    if (!(d > 3 || r > 0.02 || t > 0.02 || x.v !== y.v)) {
      return [];
    }
    const words = [
      d > 3 ? `moved ${d.toFixed(0)}` : '',
      r > 0.02 ? ` turned ${r.toFixed(2)}` : '',
      t > 0.02 && r <= 0.02 ? ` tipped ${t.toFixed(2)}` : '',
      x.v === y.v ? '' : ` visible ${String(x.v)}->${String(y.v)}`,
    ];
    return [`${k}: ${words.join('')}`.trim()];
  };
  /** @param {string} k @param {Poses[string] | undefined} x @param {Poses[string] | undefined} y */
  const one = (k, x, y) => {
    if (!x || !y) {
      return Boolean(x) === Boolean(y) ? [] : [`${k}: ${x ? 'only before' : 'only after'}`];
    }
    if ('l' in x) {
      return 'l' in y ? swung(k, x, y) : [];
    }
    return 'p' in y ? moved(k, x, y) : [];
  };
  globalThis.__animDiff = (a, b) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => one(k, a[k], b[k]));
}
