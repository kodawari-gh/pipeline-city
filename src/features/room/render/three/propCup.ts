// The tea cup steaming on its saucer (`props3d.ts`): its shape and glaze in `propCupGlaze.ts`.
import { CylinderGeometry, Group, LatheGeometry, Mesh, Sprite, SpriteMaterial, Vector2 } from 'three';
import { SEG, paint, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import type { V3 } from '@/core/render/three/rope';
import { oak } from './furniture/textures';
import { TEA } from './palette';
import { cupProfile, glazeMaps } from './propCupGlaze';
import { MM } from './propUnits';

export interface Cup {
  root: Group;
  wisps: Sprite[];
  top: V3;
}

/** A walnut chataku under the cup: a shallow well for its foot, a broad flat, a raised rim, a foot ring under it. In mm. */
const SAUCER = [
  [0, 4.5],
  [24.8, 4.5],
  [25.6, 5.2],
  [26.2, 6.6],
  [27.5, 7.2],
  [40, 7.6],
  [43.4, 8.6],
  [45, 9.1],
  [45.8, 8.6],
  [46, 7],
  [45.4, 4],
  [44, 2.6],
  [41.5, 2.2],
  [40.6, 1],
  [40, 0],
  [0, 0],
];

/** The glazed cup, in mm. */
function yunomi(): Mesh {
  const profile = cupProfile();
  const glaze = mat(0xff_ff_ff, { ...glazeMaps(profile), roughness: 1 });
  const cup = place(new Mesh(new LatheGeometry(profile.pts, SEG.cupLathe), glaze));
  // (thrown by hand: a touch out of round)
  cup.scale.set(1.012, 1, 0.99);
  cup.rotation.y = 2.1;
  cup.position.y = 4.5;
  return cup;
}

/** The saucer, its grain straight across it. */
function chataku(): Mesh {
  const walnut = mat(0xff_ff_ff, { map: oak('#5a3f2c', '#2a1b11'), roughness: 0.45 }),
    profile = SAUCER.map(([r, y]) => new Vector2(r, y)),
    sg = new LatheGeometry(profile, SEG.lathe);
  const sp = sg.getAttribute('position'),
    suv = sg.getAttribute('uv');
  // (the grain runs along x; up the rim's side it climbs across the grain, as on a turned block)
  for (let i = 0; i < sp.count; i++) {
    suv.setXY(i, sp.getX(i) / 92 + 0.5, sp.getZ(i) / 92 + 0.5 + sp.getY(i) / 40);
  }
  return place(new Mesh(sg, walnut));
}

/** The steam: thin wisps, faint (tea, not a boiling kettle). */
function steamWisps(g: Group): Sprite[] {
  const wispTex = paint({ w: 32, h: 96 }, (c, w, h) => {
    const gr = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.7)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.setTransform(1, 0, 0, h / w, 0, 0);
    c.fillStyle = gr;
    c.fillRect(0, 0, w, w);
  });
  return Array.from({ length: 9 }, (_, i) => {
    const s = new Sprite(
      new SpriteMaterial({
        map: wispTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        rotation: ((i % 3) - 1) * 0.35,
      }),
    );
    g.add(seeThrough(s));
    return s;
  });
}

/**
 * A Japanese tea cup (a yunomi, 68 mm across, 79 tall) of green tea on a walnut saucer: an ash glaze, oatmeal white, pooling blue-grey where
 * it ran thick at its edge and thinning brown at the lip, the toasted clay bare under it; the tea steaming faintly. Real sizes.
 */
export function teaCup(x: number, deskY: number, z: number): Cup {
  const g = new Group(),
    cup = yunomi();
  const tea = new Mesh(new CylinderGeometry(30.6, 30.6, 0.4, SEG.lathe), mat(TEA, { roughness: 0.04 }));
  tea.position.y = 4.5 + 70;
  const saucer = chataku();
  const held = new Group();
  held.add(cup, tea, saucer);
  held.scale.setScalar(MM);
  held.position.set(x, -deskY, z);
  g.add(held);
  const wisps = steamWisps(g);
  return { root: g, wisps, top: [x, -deskY + (4.5 + 76) * MM, z] };
}

/** The steam at game time t (s): wisps rise slowly from the tea, lean and widen as they go, and fade, each on its own phase. */
export function steam(m: Cup, t: number): void {
  for (const [i, p] of m.wisps.entries()) {
    const life = (t / 6 + i / m.wisps.length) % 1,
      sway = Math.sin(t * 0.6 + i * 2.3) * 220 * life + Math.cos(i * 1.9) * 160;
    p.position.set(m.top[0] + sway, m.top[1] + 150 + life * 1700, m.top[2] + Math.sin(i * 3.1) * 140);
    p.scale.set(160 + life * 380, 480 + life * 700, 1);
    p.material.opacity = 0.13 * Math.sin(life * Math.PI) ** 1.5;
  }
}
