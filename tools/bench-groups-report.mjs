// What `tools/bench-groups.mjs` makes of one window: the view's numbers (the JSON's) and their printed tables.
import { TOP } from './bench-groups-config.mjs';

/** @typedef {{ calls: number; ktris: number }} Cost */
/** @typedef {{ sec: string; group: string; detail: string; calls: number; ktris: number; callsPerDrawn: number }} Group */
/**
 * @typedef {object} Sample what the page counted in one window
 * @property {import('./bench-groups-gl-probe.mjs').GlWindow} gl
 * @property {import('./bench-groups-collect.mjs').Recorded} g
 */
/** @typedef {ReturnType<typeof viewOf>} View */

const SEC = ['machine', 'room', 'scene', 'shadow', 'post', 'city', 'mirror', 'probe', 'other'];
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

const sum = (/** @type {Cost[]} */ costs) => {
  const total = { calls: 0, ktris: 0 };
  for (const x of costs) {
    total.calls += x.calls;
    total.ktris += x.ktris;
  }
  return total;
};
const rounded = (/** @type {Cost} */ { calls, ktris }) => ({ calls: r1(calls), ktris: r1(ktris) });

/** The numbers of one view, per animation frame. @param {Sample} sample */
export function viewOf({ gl, g }) {
  const n = Math.max(1, gl.frames);
  const nd = Math.max(1, gl.drawn);
  const per = (/** @type {number} */ v) => r1(v / n);
  const cost = (/** @type {{ calls: number; tris: number }} */ c) => ({
    calls: per(c.calls),
    ktris: r1(c.tris / n / 1000),
  });
  /** @type {Group[]} */
  const groups = g.rows.map((x) => ({
    sec: x.sec,
    group: x.grp,
    detail: x.det,
    ...cost(x),
    callsPerDrawn: r1(x.calls / nd),
  }));
  const attributed = sum(groups);
  const three = cost(gl.three);
  return {
    frames: gl.frames,
    drawnFrames: gl.drawn,
    contexts: gl.contexts,
    total: { ...cost(gl.all), callsPerDrawn: r1(gl.all.calls / nd) },
    threeCanvas: three,
    attributed: rounded(attributed),
    other: {
      threeCanvasUnattributed: rounded({
        calls: three.calls - attributed.calls,
        ktris: three.ktris - attributed.ktris,
      }),
      otherContexts: cost(gl.others),
    },
    sections: SEC.map((sec) => ({ sec, ...rounded(sum(groups.filter((x) => x.sec === sec))) })),
    groups,
    lights: g.lights,
    topDraws: g.topDraws,
  };
}

const pad = (/** @type {string | number} */ v, /** @type {number} */ w) => String(v).padStart(w);
/** @typedef {[string, string, string | number, string | number]} Cells */
const rowOf = (/** @type {Cells} */ [a, b, c, d]) => `${a.padEnd(10)}${b.padEnd(34)}${pad(c, 8)}${pad(d, 9)}`;

/** One section's groups, the most calls first; outside the machine and the room, their details too. */
function printSection(/** @type {string} */ sec, /** @type {Group[]} */ groups) {
  const byGroup = Map.groupBy(
    groups.filter((x) => x.sec === sec),
    (x) => x.group,
  );
  const named = [...byGroup].map(([name, det]) => ({ name, det, cost: sum(det) }));
  for (const a of named.toSorted((x, y) => y.cost.calls - x.cost.calls)) {
    console.log(rowOf([sec, a.name, r1(a.cost.calls), r1(a.cost.ktris)]));
    if (sec !== 'machine' && sec !== 'room') {
      for (const d of a.det.toSorted((x, y) => y.calls - x.calls).slice(0, 8)) {
        const detail = d.detail.slice(0, 38).padEnd(38);
        console.log(`${''.padEnd(10)}  - ${detail}${pad(d.calls, 5)}${pad(d.ktris, 9)}`);
      }
    }
  }
}

function printTotals(/** @type {View} */ R) {
  const { threeCanvasUnattributed: lost, otherContexts } = R.other;
  console.log(rowOf(['', 'groups attributed (three)', R.attributed.calls, R.attributed.ktris]));
  console.log(rowOf(['other', 'three canvas, not attributed', lost.calls, lost.ktris]));
  console.log(rowOf(['other', 'other WebGL contexts (Pixi...)', otherContexts.calls, otherContexts.ktris]));
  const total = rowOf(['TOTAL', `all WebGL draws (${R.contexts} ctx)`, R.total.calls, R.total.ktris]);
  console.log(`${total}   (${R.total.callsPerDrawn} per frame that drew)`);
  const lights = Object.entries(R.lights).map(([k, v]) => `${k} ${v.lit}/${v.count} lit`);
  console.log(`lights: ${lights.length > 0 ? lights.join(', ') : 'none'}`);
}

function printTop(/** @type {View} */ R) {
  console.log(`top draws by triangles (${TOP} in the JSON):`);
  for (const d of R.topDraws.slice(0, 8)) {
    const name = d.name === '' ? '' : ` ${d.name}`;
    const instances = d.instances === 0 ? '' : ` x${d.instances}`;
    const at = d.at ? `${d.at.x},${d.at.y},${d.at.z}` : '?';
    console.log(
      `  ${d.sec}/${d.group} ${d.detail} ${d.type}${name} ${d.calls}c ${d.tris}t ${d.verts}v${instances} at ${at}`,
    );
  }
}

function printDetail(/** @type {View} */ R) {
  for (const sec of ['machine', 'room']) {
    const rows = R.groups
      .filter((x) => x.sec === sec)
      .toSorted((x, y) => y.calls - x.calls)
      .slice(0, 12);
    if (rows.length > 0) {
      const each = rows.map((x) => ` ${x.group}[${x.detail.slice(0, 24)}]=${x.calls}`);
      console.log(`${sec} detail (id / spec):${each.join('')}`);
    }
  }
}

/** Prints one view's tables. @param {string} view @param {View} R */
export function printView(view, R) {
  console.log(
    `\n== ${view}: ${R.frames} animation frames, ${R.drawnFrames} drew into the canvas; per animation frame (bench-modes' unit)`,
  );
  console.log(rowOf(['section', 'group', 'calls', 'ktris']));
  for (const sec of SEC) {
    printSection(sec, R.groups);
  }
  printTotals(R);
  printTop(R);
  printDetail(R);
}
