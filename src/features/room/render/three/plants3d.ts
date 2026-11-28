// The room's plants in 3D (docs/3D_STYLE.md "Look decision"): each leaf a curved blade (its outline, a crease down the midrib, a curl, a
// wavy edge), its veins a faint relief and a shade paler (`leafTex`: never a bright drawn line), on a petiole off a tapered stem: a fiddle-leaf fig in a ribbed pot on the floor (`plantFig.ts`), pothos trailing off the
// shelves (`plantPothos.ts`), succulent rosettes in small pots, an aloe on the bench. The builders take layout points (2D y down) and return world meshes (y up).
// All the leaves of a kind in one room share a few materials (`perRoom`), so the room's merge (`mergeStatic`) draws each plant in a handful of calls. Pure scenery.
import { Group, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { SEG, post } from '@/core/render/three/geometry';
import type { V3 } from '@/core/render/three/rope';
import { UP, rnd, turn } from './plantKit';
import { aimed, leafBlade, leafMats, leafTex } from './plantLeaves';
import { lathePot, soil, stoneware } from './plantPots';

export { floorPlant } from './plantFig';
export { LEAF_TINTS } from './plantLeaves';
export { pothos } from './plantPothos';
/** Where the fig stands: a little off the west wall, past the bookcase's end, so its leaves clear both. */
export { FIG_AT } from './roomplan';

// ---------------------------------------------------------------- succulents
/** The rosette's three rings of leaves round `base`, sized by the pot's radius r. */
function rosette(g: Group, { base, r }: { base: Vector3; r: number }, ms: threeTypes.Material[]): void {
  for (const [ring, count, el, len] of [
    [0, 5, 1.15, 0.55],
    [1, 7, 0.75, 0.8],
    [2, 9, 0.35, 0.95],
  ] as const) {
    const geo = leafBlade('lance', [r * len, r * len * 0.62], { fold: 0.55, curl: 0.18 });
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + ring * 0.45,
        out = new Vector3(Math.cos(a), 0, Math.sin(a));
      const dir = out.clone().multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
      const at = base.clone().addScaledVector(out, r * 0.08 * ring),
        face = UP.clone().addScaledVector(out, -0.4);
      g.add(aimed(geo, turn(ms, k + ring), { at, dir, face }));
    }
  }
}

/** A small succulent rosette in a stoneware pot standing on the layout point (x, y): three rings of fleshy leaves, blushed at their tips. */
export function succulent([x, y, z]: V3, r: number): Group {
  const g = new Group();
  // (its baked occlusion: the rosette's heart under its outer rings)
  g.userData['ao'] = r * 0.6;
  const profile = [
    [0, 0],
    [r * 0.82, 0],
    [r * 0.9, r * 0.08],
    [r, r * 1.1],
    [r * 1.08, r * 1.2],
    [r, r * 1.22],
    [r * 0.95, r * 1.12],
  ] as const;
  g.add(lathePot([x, y, z], profile, { m: stoneware(), ribs: 12, from: r * 0.1, to: r * 1.05 }));
  g.add(post({ x, y: y - r * 1.1, z, r: r * 0.96, h: r * 0.04, sides: SEG.post }, soil()));
  const tex = leafTex('#86a893', '#a9c4b0', {
    veins: 0,
    extra: (c, w, h) => {
      const b = c.createLinearGradient(0, 0, 0, h * 0.35);
      b.addColorStop(0, 'rgba(206,120,128,0.75)');
      b.addColorStop(1, 'rgba(206,120,128,0)');
      c.fillStyle = b;
      c.fillRect(0, 0, w, h * 0.35);
    },
  });
  rosette(g, { base: new Vector3(x, -y + r * 1.15, z), r }, leafMats(tex, 0.5));
  return g;
}

// ---------------------------------------------------------------- the aloe
/** The aloe's blades fanning out of the soil at `base`. */
function aloeBlades(g: Group, base: Vector3, ms: threeTypes.Material[]): void {
  for (let k = 0; k < 11; k++) {
    const a = k * 2.4,
      out = new Vector3(Math.cos(a), 0, Math.sin(a)),
      el = 1.25 - (k / 11) * 0.7,
      len = 2100 + (k % 4) * 280;
    const geo = leafBlade('lance', [len, len * 0.2], {
      fold: 0.7,
      curl: -0.12 - (k / 11) * 0.12,
      nu: SEG.lanceLong,
      nv: SEG.lanceWide,
    });
    const dir = out.clone().multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
    const at = base.clone().addScaledVector(out, 120),
      face = UP.clone().addScaledVector(out, -0.5);
    g.add(aimed(geo, turn(ms, k), { at, dir, face }));
  }
}

/** The aloe's pale spots over its blades' texture. */
function spots(c: CanvasRenderingContext2D, w: number, h: number): void {
  for (let k = 0; k < 70; k++) {
    c.fillStyle = `rgba(232,240,214,${0.4 + rnd() * 0.3})`;
    c.beginPath();
    c.ellipse(w * (0.15 + rnd() * 0.7), h * rnd(), 2.4, 1.4, 0, 0, Math.PI * 2);
    c.fill();
  }
}

/** An aloe in a stoneware pot on the bench at the layout point (x, y): long spotted blades fanning out of the soil, arching over. */
export function aloe(x: number, y: number, z: number): Group {
  const g = new Group();
  // (its baked occlusion, 6 cm out: the blades' bases in the fan)
  g.userData['ao'] = 1120;
  // the pot: a plain cylinder a little tapered to its foot, its rim rounded over
  const profile = [
    [0, 0],
    [880, 0],
    [950, 40],
    [1000, 200],
    [1050, 1300],
    [1062, 1420],
    [1032, 1462],
    [992, 1452],
    [972, 1350],
  ] as const;
  g.add(lathePot([x, y, z], profile, { m: stoneware() }));
  g.add(post({ x, y: y - 1280, z, r: 970, h: 40, sides: SEG.disc }, soil()));
  const tex = leafTex('#5c9656', '#8fbf7f', { veins: 0, extra: spots });
  aloeBlades(g, new Vector3(x, -y + 1320, z), leafMats(tex, 0.45));
  return g;
}
