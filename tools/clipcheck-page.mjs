// What `tools/clipcheck.mjs` runs inside the page. The dev server serves this file (`/tools/clipcheck-page.mjs`), so it imports
// the game's own motions and three.
import { Box3, Vector3 } from 'three';
import { motionOf } from '../src/features/board/render/three/buildmode3d.ts';
import { motionFor, motionSeconds, placed, poseAt } from '../src/features/board/render/three/buildmotion.ts';

/** @typedef {import('three').Object3D} Object3D */
/**
 * @typedef {object} Part a drawn part of the machine, as it stands at its seat
 * @property {import('@/worker/game/types').DeviceSnap} d
 * @property {Object3D} o its drawn object
 * @property {string} name
 * @property {Vector3} base its place
 * @property {number} baseZ its turn
 * @property {Box3} b its box
 */
/** @typedef {{ with: string, worst: number, at: number }} Hit the worst clip with one other part, and where on the path (%) */
/** @typedef {{ part: Part, pivot: [number, number] }} Mover a part that moves, and the point it turns about */

/** @param {Object3D} o */
function boxOf(o) {
  o.updateWorldMatrix(true, true);
  return new Box3().setFromObject(o);
}

/** @param {Box3} b */
function volume(b) {
  const s = b.getSize(new Vector3());
  return Math.max(0, s.x) * Math.max(0, s.y) * Math.max(0, s.z);
}

/**
 * The share of the smaller box that two boxes have in common.
 * @param {Box3} a
 * @param {Box3} b
 */
function overlap(a, b) {
  if (!a.intersectsBox(b)) {
    return 0;
  }
  const both = a.clone().intersect(b);
  return volume(both) / Math.max(1e-9, Math.min(volume(a), volume(b)));
}

/** @param {BuildHook} stage */
function drawnParts(stage) {
  /** @type {Part[]} */
  const parts = [];
  for (const d of stage.snapshot.devices) {
    const o = stage.objectOf(`dev:${d.id}`);
    if (o !== null && o.visible) {
      const name = `${d.kind}@${d.slot}(${d.spec})`;
      parts.push({ d, o, name, base: o.position.clone(), baseZ: o.rotation.z, b: boxOf(o) });
    }
  }
  return parts;
}

/**
 * The parts that move together: each turns about the middle of them all, as the stage plays it (`placed`).
 * @param {Part[]} parts
 */
function moversOf(parts) {
  const all = new Box3();
  for (const x of parts) {
    all.union(x.b);
  }
  const mid = all.getCenter(new Vector3());
  /** @type {Mover[]} */
  const movers = [];
  for (const part of parts) {
    const c = part.o.parent ? part.o.parent.worldToLocal(mid.clone()) : part.base;
    movers.push({ part, pivot: [c.x, c.y] });
  }
  return movers;
}

/**
 * @param {Mover[]} movers
 * @param {import('@/features/board/render/three/buildmotion').Pose} at
 */
function place(movers, at) {
  for (const { part, pivot } of movers) {
    part.o.position.set(...placed([part.base.x, part.base.y, part.base.z], pivot, at.turn, at.offset));
    part.o.rotation.z = part.baseZ + at.turn;
    part.o.updateWorldMatrix(true, true);
  }
}

/** @param {Mover[]} movers */
function seatBack(movers) {
  for (const { part } of movers) {
    part.o.position.copy(part.base);
    part.o.rotation.z = part.baseZ;
    part.o.updateWorldMatrix(true, true);
  }
}

/**
 * Keeps the worst clip seen with each part.
 * @param {Map<string, Hit>} hits
 * @param {Hit} hit
 */
function note(hits, hit) {
  const held = hits.get(hit.with) ?? { with: hit.with, worst: 0, at: 0 };
  hits.set(hit.with, hit.worst > held.worst ? hit : held);
}

/**
 * Plays one removal path in small steps, and puts the parts back at their seats.
 * @param {object} path
 * @param {Part[]} path.group the part that leaves (first), and the parts that go with it
 * @param {Part[]} path.others the parts that stand still
 * @param {{ steps: number, min: number }} asked
 */
function clipsOf({ group, others }, { steps, min }) {
  /** @type {Map<string, Hit>} */
  const hits = new Map();
  const [lead, ...crew] = group;
  const board = globalThis.__build?.board;
  if (lead === undefined) {
    return hits;
  }
  const kind = crew.length > 0 ? 'assembly' : motionOf(lead.d.kind, lead.d.slot, board);
  const motion = motionFor(kind);
  const total = motionSeconds(motion);
  const movers = moversOf(group);
  // (parts touch where they sit: only what a pair gains on its seat counts)
  const seat = new Map(others.map((o) => [o, overlap(lead.b, o.b)]));
  for (let i = 0; i <= steps; i++) {
    const t = (total * i) / steps;
    place(movers, poseAt(motion, t, 'out'));
    const here = boxOf(lead.o);
    for (const o of others) {
      const share = overlap(here, o.b) - (seat.get(o) ?? 0);
      if (share > min) {
        note(hits, { with: o.name, worst: share, at: Math.round((t / total) * 100) });
      }
    }
  }
  seatBack(movers);
  return hits;
}

/**
 * @param {string} part
 * @param {Map<string, Hit>} hits
 */
function rowOf(part, hits) {
  const clips = [...hits.values()]
    .toSorted((a, b) => b.worst - a.worst)
    .map((h) => ({ with: h.with, share: Math.round(h.worst * 100) / 100, atPct: h.at }));
  return { part, clips };
}

/**
 * Plays the removal path of every part of the machine (or of the kinds asked for) and lists the clips.
 * @param {{ steps: number, min: number, kinds: string[] }} asked
 */
export async function measureClips(asked) {
  const stage = globalThis.__build;
  if (stage === undefined) {
    throw new Error('the page has no build hook');
  }
  stage.openInside(true);
  await new Promise((resolve) => {
    setTimeout(resolve, 1500);
  });
  // (a part inside another by design: a fan on a heatsink or radiator, a stick in a heatsink's reach: pairs whose box already holds most of the smaller one at the seat are the same assembly)
  const still = drawnParts(stage);
  // (a radiator leaves with its fans as one assembly, so the fans on it move with it and are not checked alone)
  const rad = still.find((x) => x.d.kind === 'radiator');
  const rides = (/** @type {Part} */ x) =>
    rad !== undefined && x.d.kind === 'fan' && /^(?:top|front)\d/u.test(x.d.slot);
  /** @type {ReturnType<typeof rowOf>[]} */
  const report = [];
  const wanted = still.filter((x) => asked.kinds.length === 0 || asked.kinds.includes(x.d.kind));
  for (const lead of wanted.filter((x) => !rides(x))) {
    const group = [lead, ...(lead === rad ? still.filter((x) => rides(x)) : [])];
    // (a part the removal plan takes out first is gone when this one moves: a hit with it is no clip; what is left is a rule the graph lacks)
    const gone = new Set(stage.plan(`dev:${lead.d.id}`));
    const others = still.filter((o) => !group.includes(o) && !gone.has(`dev:${o.d.id}`));
    const hits = clipsOf({ group, others }, asked);
    if (hits.size > 0) {
      report.push(rowOf(lead.name, hits));
    }
  }
  return report;
}
