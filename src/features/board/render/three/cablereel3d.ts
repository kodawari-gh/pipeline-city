// The reel: a cable run out of its hole, or taken back into it (Build my PC: a part's cables come out as it goes in, and go back as it comes
// out). Not physics: the plug travels along the path its cable will have (the strands' own polylines, from their fixed ends to the plug standing
// where it ends), and the cable is the part of that path behind it. So a fed cable ends exactly as the built one stands, and a reeled one goes back
// along the way it lies.
import { lengthOf } from '@/core/render/three/rope';
import type * as ropeTypes from '@/core/render/three/rope';
import { T, V, along, middle, poseOnTip, prefixOf } from './cablegeom3d';
import type * as cablegeom3dTypes from './cablegeom3d';
import { freedom } from './cablereach3d';
import type { CableRig } from './cablerig3d';

/** A cable as the reel draws it: the plug's pose and size (0 to 1: it comes out of its hole small and grows), and each strand's points. */
export interface Reeled {
  pose: cablegeom3dTypes.Pose;
  size: number;
  strands: ropeTypes.V3[][];
}

const smooth = (x: number): number => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

/**
 * The cable with its plug `f` of the way along its run (0: still in the hole, 1: at its end). `strands` are the paths from each fixed end to where the
 * plug's exits stand when the plug is at `end` (the seated cable's, or the loose cable's). The plug follows its cable, its back to the strands, and
 * takes its end turn over the last of the way; the strands' tips are drawn to its exits, so the cable stays whole all along. The plug is small at the
 * start of the run (a connector does not fit through its slot: it comes out of it) and grows over its first stretch.
 */
export function reelAt(
  rig: CableRig,
  exits: readonly ropeTypes.RopeEnd[],
  { strands, end, f }: { strands: readonly ropeTypes.V3[][]; end: cablegeom3dTypes.Pose; f: number },
): Reeled {
  const k = Math.min(1, Math.max(0, f)),
    { n } = rig,
    lens = strands.map((s) => lengthOf(s)),
    m = middle(exits),
    seat = V(rig.seat.at);
  const tips = strands.map((s) => along(s, lengthOf(s) * k)),
    mid = middle(tips);
  const mean = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length),
    size = smooth((k * mean) / (2 * rig.engage));
  const run = poseOnTip(rig.seat, exits, { ...mid, free: freedom(rig, exits, lens) }),
    q = run.q.slerp(end.q, smooth((k - 0.7) / 0.3));
  const off = V(m.at).sub(seat).applyQuaternion(q),
    at = V(mid.at).sub(off.multiplyScalar(size));
  const out = strands.map((s, i) => {
    // the plug's exit for this strand, and how far the strand's own tip is from it
    const own = V(exits[i]?.at ?? m.at).sub(V(m.at)),
      e = own.applyQuaternion(q).multiplyScalar(size).add(V(mid.at)),
      d = e.sub(V(tips[i]?.at ?? mid.at));
    return prefixOf(s, k, n).map((p, j): ropeTypes.V3 => {
      const w = (j / Math.max(1, n - 1)) ** 2;
      return [p[0] + d.x * w, p[1] + d.y * w, p[2] + d.z * w];
    });
  });
  return { pose: { at: T(at), q }, size, strands: out };
}
