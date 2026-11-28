// A graphics card's cooler under its PCB (see gpu3d.ts for the card's lying pose): the shroud (gpushroud3d.ts), the axial fans, the base over
// the die, the heat pipes out of it and the fin stack round them.
import { BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, SphereGeometry } from 'three';
import type * as threeTypes from 'three';
import { SEG, fanRotor, fanSides, instanced, place, rectBox, rounded, tube } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { labelDisc, motor } from './fans3d';
import type * as fans3dTypes from './fans3d';
import { SOCKET, gpuDie, hubSticker } from './gpukit3d';
import { topEdge } from './gpuedge3d';
import { coolerLayout, shroud } from './gpushroud3d';
import type * as gpushroud3dTypes from './gpushroud3d';
import { MM } from './pcbkit3d';

type Cooler = gpushroud3dTypes.Cooler;

/** The heat pipes' radius. */
const PR = 3 * MM;
/** Half the side of the base over the die. */
const BASE = 20 * MM;

/** A thin ring round a fan of radius `r`, open at both ends. */
function ringGeometry(r: number, radius: number, depth: number): CylinderGeometry {
  const sides = fanSides((2 * r) / MM);
  return new CylinderGeometry(radius, radius, depth, sides, 1, true);
}

/**
 * One of the card's fans, its face at the holder's z = 0, its body back to -depth (the holder turns it to face out of the shroud): the duct, the
 * motor on its struts, the rotor with `blades` blades and the sticker on its hub, a rim ring round the tips (`rim`).
 */
function gpuFan(
  r: number,
  depth: number,
  look: { blades: number; rim: boolean },
): { root: Group; spin: fans3dTypes.Spin } {
  const { blades, rim } = look,
    root = new Group(),
    body = new Group();
  body.position.z = -depth / 2;
  root.add(body);
  const duct = place(
    new Mesh(
      ringGeometry(r, r * 1.035, depth).rotateX(Math.PI / 2),
      mat(0x13_15_18, { roughness: 0.6, side: DoubleSide }),
    ),
  );
  body.add(duct);
  motor(body, r, { depth, n: 4 });
  const bladeM = mat(0x1d_1e_22, { roughness: 0.42, metalness: 0.05, side: DoubleSide }),
    hubM = mat(0x1d_1e_22, { roughness: 0.45, side: DoubleSide });
  const rotor = fanRotor(r * 0.97, blades, { blade: bladeM, hub: hubM, chord: blades > 9 ? 0.5 : 0.6, pitch: 0.72 });
  // (a thin fan: the blades and the hub stay inside the duct's depth)
  rotor.scale.z = Math.min(1, (depth * 0.44) / (r * 0.22));
  // (the sticker's rim merges with the hub; its printed face is one draw)
  const face = mat(0xff_ff_ff, { map: hubSticker('ocula'), roughness: 0.5 });
  rotor.add(...labelDisc(r * 0.27, { t: r * 0.012, z: r * 0.212, sides: SEG.drum }, { edge: hubM, face }));
  if (rim) {
    // the barrier ring tying the blade tips together
    const ring = place(
      new Mesh(
        ringGeometry(r, r * 0.972, r * 0.07).rotateX(Math.PI / 2),
        mat(0x1d_1e_22, { roughness: 0.42, side: DoubleSide }),
      ),
    );
    ring.geometry.deleteAttribute('uv'); // (as the blades: one mesh)
    rotor.add(ring);
  }
  body.add(rotor);
  return { root, spin: { rotor, ring: null, needs: null } };
}

/** The fans, facing out of the shroud. */
function fans(g: Group, spins: fans3dTypes.Spin[], at: { c: Cooler; fanD: number }): void {
  const { c, fanD } = at;
  for (const x of c.fans) {
    const holder = new Group(),
      fan = gpuFan(c.r, fanD, c.L);
    holder.position.set(x, -c.cy, c.zB + 30);
    holder.rotation.x = Math.PI;
    holder.add(fan.root);
    g.add(holder);
    spins.push(fan.spin);
  }
}

/** Where the pipes and fins run: the die, the base's and the fins' depths, the fins' ends along the card, the trench over the pipes. */
interface Stack {
  die: { x: number; y: number };
  zBase: number;
  fz0: number;
  fz1: number;
  zMid: number;
  count: number;
  pitch: number;
  finX0: number;
  finX1: number;
}

function stackLayout(c: Cooler, fanD: number): Stack {
  const fz0 = c.zB + 30 + fanD + 0.6 * MM,
    fz1 = c.Zp - 1.3 * MM;
  return {
    die: gpuDie(c.f),
    zBase: c.Zp - 3 * MM - 2.2 * MM,
    fz0,
    fz1,
    zMid: (fz0 + fz1) / 2,
    count: 2 + c.fans.length,
    pitch: 7.5 * MM,
    finX0: c.face.x + 12.4 * MM,
    finX1: c.face.x + c.face.w - 3 * MM,
  };
}

/** One heat pipe's run: its x over the die, which way it bends, its ends' x and the ys of its top and bottom legs. */
interface PipeRun {
  x: number;
  dir: number;
  top: { x: number; y: number };
  bottom: { x: number; y: number };
}

/** The `j`th pipe of its side (`k` of the stack's pipes). */
function pipeRun(c: Cooler, s: Stack, at: { k: number; j: number }): PipeRun {
  const { k, j } = at;
  const x = s.die.x + (k - (s.count - 1) / 2) * s.pitch,
    dir = k < (s.count - 1) / 2 ? -1 : 1;
  const yTop = c.face.y + c.face.h - 30 - PR - 1.5 * MM - j * 7.6 * MM,
    yBot = c.face.y + 30 + PR + 1.5 * MM + j * 7.6 * MM;
  // (short under the power sockets)
  const stop = yTop > c.f.end - SOCKET.d - 2 * MM - PR ? c.plugX0 - 3 * MM : Infinity,
    west = s.finX0 + 5 * MM,
    east = s.finX1 - 5 * MM;
  return {
    x,
    dir,
    top: { x: dir < 0 ? west : Math.min(east, stop), y: yTop },
    bottom: { x: dir < 0 ? west : east, y: yBot },
  };
}

/** A heat pipe bent from the base into the fins, its ends sealed and crimped. */
function heatPipe(g: Group, at: { s: Stack; run: PipeRun }, m: threeTypes.Material): void {
  const { s, run } = at,
    { x, dir, top, bottom } = run,
    { die, zMid, zBase } = s;
  const pts: [number, number, number][] = [
    [top.x, -top.y, zMid],
    [x, -top.y, zMid],
    [x, -(die.y + BASE + 6 * MM), zBase],
    [x, -(die.y - BASE - 6 * MM), zBase],
    [x, -bottom.y, zMid],
    [bottom.x, -bottom.y, zMid],
  ];
  const path = rounded(pts, 9 * MM, SEG.cornerMid);
  g.add(tube(path, { r: PR, sides: SEG.pipe }, m));
  for (const end of [top, bottom]) {
    const cap = place(new Mesh(new SphereGeometry(PR, SEG.pipe, SEG.rings).scale(1.4, 1, 0.55), m));
    cap.position.set(end.x + dir * PR * 0.8, -end.y, zMid);
    g.add(cap);
  }
}

/** The base over the die and the heat pipes out of it, the middle ones first. */
function baseAndPipes(g: Group, c: Cooler, s: Stack): void {
  const { die } = s;
  const nickel = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.24 });
  g.add(
    rectBox({ x: die.x - BASE, y: die.y - BASE, w: 2 * BASE, h: 2 * BASE }, c.Zp - 3 * MM, c.Zp - 0.2 * MM, nickel),
  );
  const pipeM = mat(c.L.pipe, { metalness: 0.9, roughness: 0.26 }),
    mid = (s.count - 1) / 2;
  const rows = { west: 0, east: 0 };
  const order = Array.from({ length: s.count }, (_, k) => k).toSorted((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  for (const k of order) {
    const j = k < mid ? rows.west++ : rows.east++;
    const run = pipeRun(c, s, { k, j });
    heatPipe(g, { s, run }, pipeM);
  }
}

/** A fin's top at `x`: low over the trench where the pipes run up to the base, past the PCB's end up to the backplate (or its window). */
function finTop(c: Cooler, s: Stack, x: number): number {
  if (x > c.f.x1 + 30) {
    return c.flow ? c.Z + c.backT - 6 : c.Z - 4;
  }
  const half = ((s.count - 1) / 2) * s.pitch + 6 * MM;
  if (x > s.die.x - half && x < s.die.x + half) {
    return Math.min(s.zMid, s.zBase) - PR - 0.4 * MM;
  }
  return s.fz1;
}

/**
 * The fins: thin plates across the card, 2 mm apart; low over the trench, short under the power sockets, and past the PCB's end up to the
 * backplate (its window, on the long card: the air goes straight through).
 */
function fins(g: Group, c: Cooler, s: Stack): void {
  const finM = mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.34 }),
    plates = [],
    fy0 = c.face.y + 30,
    fy1 = c.face.y + c.face.h - 30;
  for (let x = s.finX0; x < s.finX1; x += 2 * MM) {
    const zt = finTop(c, s, x);
    const short = c.plugs.some((p) => Math.abs(x - p) < SOCKET.w / 2 + 1.5 * MM),
      top = short ? c.f.end - SOCKET.d - 2 * MM : fy1;
    if (zt - s.fz0 > 2 * MM) {
      plates.push({ x, y: -(fy0 + top) / 2, z: (s.fz0 + zt) / 2, sx: 0.4 * MM, sy: top - fy0, sz: zt - s.fz0 });
    }
  }
  g.add(instanced(new BoxGeometry(1, 1, 1), finM, plates));
}

/**
 * The cooler under the PCB, from its bezels at `Zp - ct` (the face 1.6 mm in) to the PCB's underside `Zp`: the shroud with its fans, the fin stack
 * and the heat pipes, the light bar and the name along the top edge. Returns the shroud's material and the light bar's (`PartSkin`).
 */
export function gpuCooler(
  g: Group,
  spins: fans3dTypes.Spin[],
  spec: gpushroud3dTypes.CoolerSpec,
): threeTypes.MeshStandardMaterial[] {
  const c = coolerLayout(spec),
    fanD = Math.min(9 * MM, spec.ct * 0.4);
  shroud(g, c);
  fans(g, spins, { c, fanD });
  const s = stackLayout(c, fanD);
  baseAndPipes(g, c, s);
  fins(g, c, s);
  return [c.frameM, topEdge(g, spins, c)];
}
