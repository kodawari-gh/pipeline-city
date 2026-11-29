// How one tree grows (`trees.ts` plants them): its trunk and limbs, tapered tubes in bark, and the clusters of leaves round the limbs' ends
// that its crown's lumps stand on (`lumps.ts`).
import type { BufferGeometry } from 'three';
import { SEG } from '@/core/render/three/geometry';
import { taperTube } from '@/core/render/three/loft';
import { Detail, add, anyDir, crownLumps, len, lerp, unit } from './lumps';
import type * as lumpsTypes from './lumps';
import { CURB, rng } from './plan';
import type * as planTypes from './plan';

type V3 = lumpsTypes.V3;
type Lumps = lumpsTypes.Lumps;
type Cluster = lumpsTypes.Cluster;
type Crown = lumpsTypes.Crown;

interface Habit {
  /** The clear trunk to where the limbs part and the crown's radius, as shares of the tree's height. */
  bole: number;
  spread: number;
  /** Main limbs, the trunk's radius per metre of height, a leader on up through the crown (else the limbs fork from the trunk's top). */
  limbs: number;
  girth: number;
  leader: boolean;
  /** The leaves' green (linear), and how uneven a lump's surface is (a share of its radius). */
  tint: V3;
  bumps: number;
}

const HABIT: Record<planTypes.TreeKind, Habit> = {
  plane: { bole: 0.3, spread: 0.36, limbs: 5, girth: 0.021, leader: false, tint: [0.085, 0.13, 0.06], bumps: 0.07 },
  lime: { bole: 0.26, spread: 0.24, limbs: 6, girth: 0.019, leader: true, tint: [0.09, 0.145, 0.065], bumps: 0.06 },
  shrub: { bole: 0, spread: 0.62, limbs: 0, girth: 0, leader: false, tint: [0.06, 0.1, 0.05], bumps: 0.05 },
};

/** A tube's radii at its ends, the sides round it and the steps along it. */
interface Taper {
  r0: number;
  r1: number;
  sides: number;
  segs: number;
}

/** A limb (or a trunk): a tapered tube, its uvs in metres along it and round it, as the bark's repeat is. */
function limb(pts: V3[], { r0, r1, sides, segs }: Taper): BufferGeometry {
  const g = taperTube(pts, { r0, r1 }, { sides, segs }),
    uv = g.getAttribute('uv');
  let l = 0;
  for (const [i, a] of pts.entries()) {
    const b = pts[i - 1];
    if (b) {
      l += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
  }
  const round = Math.PI * (r0 + r1);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * l, uv.getY(i) * round);
  }
  return g;
}

/** A tree's frame: its habit and draws, the trunk's foot, top and radius, the leader's end (the top where it has none), its crown's radius. */
interface Frame {
  habit: Habit;
  r: () => number;
  foot: V3;
  top: V3;
  lead: V3;
  r0: number;
  radius: number;
}

function frameOf(t: planTypes.Tree, habit: Habit, r: () => number): Frame {
  const H = t.h,
    foot: V3 = [t.x, CURB - 0.05, t.z],
    bole = H * habit.bole,
    r0 = 0.05 + H * habit.girth;
  const top = add(foot, unit([(r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12]), bole + 0.05 * H);
  const lead = habit.leader ? add(top, unit([(r() - 0.5) * 0.15, 1, (r() - 0.5) * 0.15]), (H - bole) * 0.82) : top;
  return { habit, r, foot, top, lead, r0, radius: H * habit.spread };
}

/** The trunk (with its leader), simpler the farther the tree is. */
function trunk({ habit: { leader }, foot, top, lead, r0 }: Frame, detail: Detail): BufferGeometry {
  const stem: V3[] = [foot, lerp(foot, top, 0.5), top],
    thin = r0 * 0.72;
  if (detail === Detail.Sparse) {
    return limb([foot, top], { r0, r1: thin, sides: SEG.limbSparse, segs: SEG.limbSparseSteps });
  }
  if (detail === Detail.Coarse) {
    return limb(stem, { r0, r1: thin, sides: SEG.limbBole, segs: SEG.limbBoleSteps });
  }
  const whole: V3[] = leader ? [...stem, lerp(top, lead, 0.5), lead] : stem,
    r1 = leader ? 0.035 : thin;
  if (detail === Detail.Round) {
    return limb(whole, { r0, r1, sides: SEG.limbFar, segs: SEG.limbFarSteps });
  }
  const [sides, segs] = leader ? [SEG.limbLeader, SEG.limbLeaderSteps] : [SEG.limbNear, SEG.limbNearSteps];
  return limb(whole, { r0, r1, sides, segs });
}

/** Where main limb `i` (heading `out`) leaves the trunk and where it ends. */
function limbEnds(
  { habit, r, top, lead, radius: R }: Frame,
  { o, rad }: Crown,
  { i, out }: { i: number; out: V3 },
): [V3, V3] {
  if (habit.leader) {
    // up the leader, each limb a little higher and shorter, reaching the crown's skin at its height
    const from = lerp(top, lead, 0.08 + 0.72 * (i / habit.limbs) + r() * 0.08);
    const y = (from[1] + 1 - o[1]) / rad[1],
      reach = R * Math.sqrt(Math.max(0.15, 1 - y * y)) * (0.75 + r() * 0.2);
    return [from, add(add(from, out, reach), [0, 0.6 + r() * 0.8, 0])];
  }
  // a plane forks at the bole into spreading limbs
  const from = add(top, [0, -r() * 0.4, 0]);
  const end: V3 = [
    o[0] + out[0] * R * (0.55 + r() * 0.3),
    o[1] + rad[1] * (-0.15 + r() * 0.7),
    o[2] + out[2] * R * (0.55 + r() * 0.3),
  ];
  return [from, end];
}

/** A tree being grown: its frame and crown, and where its bark and its clusters go. */
interface Growth {
  frame: Frame;
  crown: Crown;
  bark: BufferGeometry[];
  clusters: Cluster[];
}

/** A main limb's course, from the trunk through its middle to its end, and the way it heads (rad about y). */
interface Course {
  from: V3;
  mid: V3;
  end: V3;
  az: number;
}

/** A limb's branches, off its outer half, each fanned a little from it and up. */
function branches({ frame: { r, radius: R }, crown: { detail }, bark, clusters }: Growth, c: Course): void {
  for (let j = 0, m = 2 + (r() < 0.5 ? 1 : 0); j < m; j++) {
    const a = c.az + (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.5),
      f = 0.4 + r() * 0.45,
      s = f < 0.5 ? lerp(c.from, c.mid, f * 2) : lerp(c.mid, c.end, f * 2 - 1);
    const tip = add(add(s, [Math.cos(a), 0, Math.sin(a)], R * (0.3 + r() * 0.2)), [0, R * (0.12 + r() * 0.2), 0]);
    if (detail === Detail.Sprayed) {
      const twig = { r0: 0.05, r1: 0.015, sides: SEG.limbTwig, segs: SEG.limbTwigSteps };
      bark.push(limb([s, lerp(s, tip, 0.5), tip], twig));
    }
    if (detail !== Detail.Sparse && (detail !== Detail.Coarse || j < 2)) {
      clusters.push({ p: tip, r: R * 0.36, tip: true });
    }
  }
}

/** Main limb `i`, its cluster and its branches. */
function mainLimb(growth: Growth, i: number): void {
  const {
    frame,
    crown: { detail },
    bark,
    clusters,
  } = growth;
  const { habit, r, r0, radius: R } = frame;
  const az = (i / habit.limbs) * Math.PI * 2 + (r() - 0.5) * 0.9,
    out: V3 = [Math.cos(az), 0, Math.sin(az)];
  const [from, end] = limbEnds(frame, growth.crown, { i, out });
  const span = len([end[0] - from[0], end[1] - from[1], end[2] - from[2]]),
    mid = add(lerp(from, end, 0.45), [0, span * 0.14, 0]);
  if (detail < Detail.Coarse) {
    const [sides, segs] =
      detail === Detail.Sprayed ? [SEG.limbNearBranch, SEG.limbNearBranchSteps] : [SEG.limbBranch, SEG.limbBranchSteps];
    bark.push(limb([from, mid, end], { r0: r0 * (habit.leader ? 0.38 : 0.55), r1: 0.03, sides, segs }));
  }
  clusters.push({ p: end, r: R * (detail === Detail.Sparse ? 0.52 : 0.42) });
  branches(growth, { from, mid, end, az });
}

/** What a crown is before its ellipsoid is set. */
type Leafage = Omit<Crown, 'o' | 'rad'>;

/** A bush: a few clusters round its middle, on the ground. */
function bush(t: planTypes.Tree, cards: Lumps, leafage: Leafage): void {
  const { height: H, r } = leafage,
    R = H * HABIT[t.kind].spread,
    o: V3 = [t.x, CURB + H * 0.48, t.z],
    rad: V3 = [R, H * 0.5, R],
    clusters: Cluster[] = [];
  for (let i = 0; i < 4; i++) {
    const d = anyDir(r);
    clusters.push({ p: add(o, [d[0] * R * 0.4, Math.abs(d[1]) * H * 0.15, d[2] * R * 0.4]), r: R * 0.62 });
  }
  crownLumps(cards, clusters, { ...leafage, o, rad });
}

/** One tree: its bark into `bark`, its leaves into the lumps. */
export function grow(
  t: planTypes.Tree,
  { cards, bark }: { cards: Lumps; bark: BufferGeometry[] },
  detail: Detail,
): void {
  const habit = HABIT[t.kind],
    r = rng(t.seed),
    H = t.h,
    v = () => 0.94 + r() * 0.12;
  const tint: V3 = [habit.tint[0] * v(), habit.tint[1] * v(), habit.tint[2] * v()];
  const leafage: Leafage = { bumps: habit.bumps, tint, height: H, detail, r };
  if (t.kind === 'shrub') {
    bush(t, cards, leafage);
    return;
  }
  const frame = frameOf(t, habit, r),
    { top, lead, radius: R } = frame,
    bole = H * habit.bole;
  bark.push(trunk(frame, detail));
  // the crown's ellipsoid over the bole (a little larger than the limbs' reach, as the clusters stand out round their ends)
  const o: V3 = [top[0], CURB + bole + (H - bole) * 0.52, top[2]],
    rad: V3 = [R * 1.15, (H - bole) * 0.55, R * 1.15],
    growth: Growth = { frame, crown: { ...leafage, o, rad }, bark, clusters: [] };
  for (let i = 0; i < habit.limbs; i++) {
    mainLimb(growth, i);
  }
  // the crown's top, and a fill in its middle so it is not seen through between the lumps
  growth.clusters.push({ p: habit.leader ? lead : add(o, [0, rad[1] * 0.55, 0]), r: R * 0.48 });
  if (detail !== Detail.Sparse) {
    growth.clusters.push({ p: o, r: R * 0.6 });
  }
  crownLumps(cards, growth.clusters, growth.crown);
}
