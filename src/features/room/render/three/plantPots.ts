// The plants' pots (`plants3d.ts`): the lathed pot, the shared stoneware, the soil and the bark chips on it.
import { Group, IcosahedronGeometry, LatheGeometry, Mesh, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { SEG, paint, place, post, shareTex } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { SOIL, SPECKLE, STONEWARE } from './palette';
import type { V3 } from '@/core/render/three/rope';
import { rnd } from './plantKit';
import { FLOOR_Y } from './roomplan';

/** A pot turned on a lathe from its profile ([radius, height] up from its foot), at the layout point (x, y). `ribs` flutes its body. */
export function lathePot(
  [x, y, z]: V3,
  profile: readonly (readonly [number, number])[],
  o: { m: threeTypes.Material; ribs?: number; from?: number; to?: number },
): Mesh {
  const ribs = o.ribs ?? 0,
    g = new LatheGeometry(
      profile.map(([r, h]) => new Vector2(r, h)),
      ribs ? ribs * 4 : SEG.lathe,
    );
  if (ribs) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i);
      if (h < (o.from ?? 0) || h > (o.to ?? Infinity)) {
        continue;
      }
      const a = Math.atan2(p.getZ(i), p.getX(i)),
        k = 1 + 0.022 * Math.max(0, Math.cos(a * ribs)) ** 0.6;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
  }
  const pot = new Mesh(g, o.m);
  pot.position.set(x, -y, z);
  return place(pot);
}

/**
 * A material (or a set) that all the plants of one room share. Made again once one of them is disposed (the room is built again, a merge took
 * it): each room patches and registers its own (`RoomEnv`). One kept from the room before took a second box patch, which does not compile.
 */
export function perRoom<T extends threeTypes.Material | threeTypes.Material[]>(make: () => T): () => T {
  let v: T | null = null;
  return () => {
    if (v) {
      return v;
    }
    const made = make();
    const forget = (): void => {
      if (v === made) {
        v = null;
      }
    };
    for (const m of [made].flat()) {
      m.addEventListener('dispose', forget);
    }
    return (v = made);
  };
}

let stonewareTex: threeTypes.Texture | null = null;
/** Every pot's dark stoneware: a matt glaze speckled with pale grog and dark iron. */
export const stoneware = perRoom(() =>
  mat(0xff_ff_ff, {
    map: (stonewareTex ??= shareTex(
      paint({ w: 128, h: 64, repeat: [2, 1] }, (c, w, h) => {
        c.fillStyle = STONEWARE;
        c.fillRect(0, 0, w, h);
        for (let k = 0; k < 500; k++) {
          c.fillStyle = rnd() < 0.7 ? `rgba(${SPECKLE},${0.25 + rnd() * 0.35})` : 'rgba(20,18,16,0.5)';
          c.fillRect(rnd() * w, rnd() * h, 0.6 + rnd(), 0.6 + rnd());
        }
      }),
    )),
    roughness: 0.75,
  }),
);

let soilTex: threeTypes.Texture | null = null;
/** Potting soil: dark crumbs, a fleck of perlite. */
export function soil(): threeTypes.Material {
  soilTex ??= shareTex(
    paint({ w: 128, h: 128, repeat: [2, 2] }, (c, w, h) => {
      c.fillStyle = '#3a2a1e';
      c.fillRect(0, 0, w, h);
      for (let k = 0; k < 900; k++) {
        c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.3)' : 'rgba(120,90,60,0.25)';
        c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2);
      }
      for (let k = 0; k < 40; k++) {
        c.fillStyle = 'rgba(235,230,215,0.8)';
        c.beginPath();
        c.arc(rnd() * w, rnd() * h, 0.8 + rnd() * 1.2, 0, Math.PI * 2);
        c.fill();
      }
    }),
  );
  return mat(0xff_ff_ff, { map: soilTex, roughness: 1 });
}

/** A few pebbles of bark on the soil (flat-shaded chips), `n` of them round the point (x, top, z) within r. */
function mulch([x, top, z]: V3, r: number, n: number): Group {
  const g = new Group(),
    m = mat(SOIL, { roughness: 0.9, flatShading: true }),
    geo = new IcosahedronGeometry(1, SEG.chipDetail);
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2,
      d = Math.sqrt(rnd()) * r,
      s = 120 + rnd() * 120,
      o = new Mesh(geo, m);
    o.scale.set(s, s * 0.45, s * 0.8);
    o.position.set(x + Math.cos(a) * d, top + s * 0.2, z + Math.sin(a) * d);
    o.rotation.set(rnd(), rnd() * 3, rnd());
    g.add(place(o));
  }
  return g;
}

/** The fig pot's height. */
const FIG_POT_H = 4500;

/**
 * The fig's pot on the floor at (x, z): a foot, a ribbed body swelling to a rolled rim, the rim's lip turned in; its saucer, its soil and the
 * chips on it. Returns the soil's height (y up).
 */
export function figPot(g: Group, x: number, z: number): number {
  const fl = FLOOR_Y,
    ware = stoneware();
  const profile = [
    [0, 0],
    [1500, 0],
    [1620, 60],
    [1700, 260],
    [2050, 600],
    [2280, 3700],
    [2440, 4300],
    [2500, 4440],
    [2450, 4520],
    [2330, 4500],
    [2260, 4380],
    [2200, 4200],
  ] as const;
  g.add(lathePot([x, fl, z], profile, { m: ware, ribs: 24, from: 600, to: 3700 }));
  g.add(
    post({ x, y: fl, z, r: 1950, h: 200, sides: SEG.bigDisc, rTop: 2150 }, ware),
    post({ x, y: fl - 200, z, r: 1980, h: 60, sides: SEG.bigDisc }, ware),
  );
  const top = -fl + FIG_POT_H - 250;
  g.add(
    post({ x, y: fl - FIG_POT_H + 250, z, r: 2210, h: 40, sides: SEG.canister }, soil()),
    mulch([x, top + 40, z], 1800, 12),
  );
  return top;
}
