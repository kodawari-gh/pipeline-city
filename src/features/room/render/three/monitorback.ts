// The monitor's back and stand (`monitor3d.ts`): the housing's three steps and what is on them, the VESA bracket, the column, the foot.
import { BoxGeometry, CylinderGeometry, Mesh, Path, PlaneGeometry, Shape } from 'three';
import type * as threeTypes from 'three';
import { extrude, instanced, place, rectBox, SEG, softBox } from '@/core/render/three/geometry';
import type { MonitorPlan } from './monitor3d';
import { FOOT_T, MM, PAD, ratingLabel, roundRect, slab, step } from './monitorparts';

/** The VESA 100 square's half: the bracket's screws. */
const VESA = 50 * MM;

/** The materials the body's parts share. */
export interface MonitorMats {
  shell: threeTypes.Material;
  back: threeTypes.Material;
  dark: threeTypes.Material;
  rubber: threeTypes.Material;
  steel: threeTypes.Material;
}

/** What the stand is built from: the plan and the desk top. */
export interface Stand {
  p: MonitorPlan;
  deskY: number;
}

/** The back: the skirt rolling off the panel's edge, the hump, the boss under the bracket; its vents, rating label and lock slot. */
export function housing(R: threeTypes.Group, p: MonitorPlan, mats: MonitorMats): void {
  const { r: m, z0 } = p.panel,
    e = 1.6 * MM;
  R.add(
    step(
      { x: m.x + e, y: m.y + e, w: m.w - 2 * e, h: m.h - 2 * e },
      { zf: z0, d: 0.5 * MM, t: 6.4 * MM, s: 12.8 * MM, rad: 16 * MM },
      mats.back,
    ),
  );
  const hump = { zf: z0 - 5.3 * MM, d: 11.8 * MM, t: 8.6 * MM, s: 27.8 * MM, rad: 48.1 * MM },
    boss = { zf: z0 - 22.5 * MM, d: 3.2 * MM, t: 6.4 * MM, s: 13.9 * MM, rad: 26.7 * MM };
  R.add(step(p.hump.r, hump, mats.back));
  R.add(step(p.boss.r, boss, mats.back));
  R.add(vents(p, mats.dark));
  const capZ = p.hump.z0,
    h = p.hump.r;
  // the rating label (it faces the wall), the lock slot
  const label = new Mesh(new PlaneGeometry(80 * MM, 45.5 * MM), ratingLabel());
  label.rotation.y = Math.PI;
  label.position.set(h.x + 75 * MM, -(h.y + h.h - 69.5 * MM), capZ - 2);
  R.add(label);
  R.add(
    rectBox(
      { x: h.x + h.w - 51.3 * MM, y: h.y + h.h - 53.5 * MM, w: 7 * MM, h: 3 * MM },
      capZ - 3,
      capZ + 2,
      mats.dark,
    ),
  );
}

/** The vents across the hump's top, two rows of slots either side of the boss. */
function vents(p: MonitorPlan, dark: threeTypes.Material): threeTypes.Object3D {
  const capZ = p.hump.z0,
    h = p.hump.r,
    b = p.boss.r;
  const slots: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
  const vw = 13.9 * MM,
    vm = 40.6 * MM,
    gap = 3.2 * MM;
  for (const y of [h.y + 34.2 * MM, h.y + 41.2 * MM]) {
    for (let x = h.x + vm; x + vw < h.x + h.w - vm; x += 17.6 * MM) {
      if (x + vw < b.x - gap || x > b.x + b.w + gap) {
        slots.push({ x: x + vw / 2, y: -y, z: capZ, sx: vw, sy: 3.4 * MM, sz: 0.4 * MM });
      }
    }
  }
  return instanced(new BoxGeometry(1, 1, 1), dark, slots);
}

/** The VESA 100 bracket's plate depth (its front face). */
const plateDepth = (p: MonitorPlan) => p.panel.z0 - 32.1 * MM;

/** The VESA 100 bracket: a 120 mm plate on the boss, four screws on the 100 mm square, the hinge block to the column's slider. */
export function bracket(R: threeTypes.Group, p: MonitorPlan, { shell, steel }: MonitorMats): void {
  const v = p.vesa,
    plateZ = plateDepth(p);
  R.add(
    softBox(
      { x: v.x - 60 * MM, y: v.y - 60 * MM, w: 120 * MM, h: 120 * MM },
      plateZ - 3.2 * MM,
      plateZ + 4,
      shell,
      1.6 * MM,
    ),
  );
  const head = new CylinderGeometry(5.1 * MM, 5.1 * MM, 1.4 * MM, SEG.post);
  head.rotateX(Math.PI / 2);
  for (const dx of [-VESA, VESA]) {
    for (const dy of [-VESA, VESA]) {
      const s = new Mesh(head, steel);
      s.position.set(v.x + dx, -(v.y + dy), plateZ - 3.7 * MM);
      R.add(place(s));
    }
  }
  const c = p.column;
  R.add(
    softBox(
      { x: v.x - 27.8 * MM, y: v.y - 30 * MM, w: 55.6 * MM, h: 60 * MM },
      c.z1 - 7 * MM,
      plateZ - 2.7 * MM,
      shell,
      3.2 * MM,
    ),
  );
}

/** The column in one piece, its edges rounded, the cable hole through it (32 x 51 mm), the slider's track down its front. */
export function stem(R: threeTypes.Group, { p, deskY }: Stand, { shell, dark }: MonitorMats): void {
  const c = p.column,
    cx = p.vesa.x,
    foot = deskY - PAD - FOOT_T,
    hy0 = foot - 112.3 * MM,
    hy1 = foot - 61.5 * MM,
    cz1 = c.z1 - 5.9 * MM,
    S = 7 * MM,
    hw = 16 * MM;
  const col = new Shape();
  roundRect(col, [c.r.x + S, -(c.r.y + c.r.h) + S, c.r.x + c.r.w - S, -c.r.y - S], 22.5 * MM);
  const hole = new Path();
  roundRect(hole, [cx - hw - S, -hy1 - S, cx + hw + S, -hy0 + S], hw + S);
  col.holes.push(hole);
  const cg = extrude(col, {
    depth: cz1 - c.z0 - 2 * S,
    bevelEnabled: true,
    bevelThickness: S,
    bevelSize: S,
    bevelSegments: SEG.monitorBevel,
    curveSegments: SEG.curveRound,
  });
  const column = new Mesh(cg, shell);
  column.position.z = c.z0 + S;
  R.add(place(column));
  const ty = p.vesa.y + 30 * MM;
  R.add(rectBox({ x: cx - 3.2 * MM, y: ty, w: 6.4 * MM, h: hy0 - 16 * MM - ty }, cz1 - 4, cz1 + 3, dark));
}

/** The foot: a rounded plate (its edge rolled 10.7 mm in over 5.9 mm, top and bottom) on four rubber pads. */
export function base(R: threeTypes.Group, { p, deskY }: Stand, { shell, rubber }: MonitorMats): void {
  const f = p.foot,
    cx = p.vesa.x,
    ft = 5.9 * MM,
    fg = slab({ w: f.r.w, h: f.z1 - f.z0, d: FOOT_T - 2 * ft }, { t: ft, s: 10.7 * MM, rad: 26.7 * MM });
  fg.rotateX(Math.PI / 2);
  const plate = new Mesh(fg, shell);
  plate.position.set(cx, -(deskY - PAD - FOOT_T) - ft, (f.z0 + f.z1) / 2);
  R.add(place(plate));
  const ph = 8.6 * MM,
    pin = 17.6 * MM;
  for (const dx of [-80 * MM, 80 * MM]) {
    for (const z of [f.z0 + pin, f.z1 - pin]) {
      R.add(softBox({ x: cx + dx - ph, y: deskY - PAD, w: 2 * ph, h: PAD }, z - ph, z + ph, rubber, 0.5 * MM));
    }
  }
}
