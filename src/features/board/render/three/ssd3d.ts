// The 2.5 in. SSD (see the header of drive3d.ts).
import { Group, MeshStandardMaterial, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { mat } from '@/core/render/three/materials';
import { decalTop } from './casekit3d';
import { coverAway } from './drivecover3d';
import { ssdBoard } from './driveinner3d';
import type * as driveinner3dTypes from './driveinner3d';
import { bores, pocketed, receptacle, socketMats, socketW } from './driveports3d';
import { SSD_MM, box, flat, m, xz } from './driveshapes3d';
import type * as driveshapes3dTypes from './driveshapes3d';
import { decalMat } from './pcbmask3d';
import { ssdLabel } from './ssdlabel3d';

const W = m(SSD_MM.w),
  T = m(SSD_MM.t),
  L = m(SSD_MM.l);
const R = m(1.8);
/** The receptacles' pocket, the seam between the base and the shell (3 mm up) and the shell's roof. */
const POCKET = { x0: m(5), x1: m(43), d: m(5.6) },
  SEAM = m(3),
  ROOF = m(6.2);

const shellMat = (): MeshStandardMaterial => mat(0x4e_53_60, { metalness: 0.8, roughness: 0.46 });

/** The base and the seam's shadow line over it: both cut round the receptacles' pocket. */
function base(g: Group): void {
  const dark = mat(0x1d_1e_22, { roughness: 0.62, metalness: 0.25 });
  const e = m(0.4),
    inner = { x0: POCKET.x0 - e, x1: POCKET.x1 - e, d: POCKET.d - e },
    seam = pocketed({ w: W - 2 * e, l: L - 2 * e }, R, inner).map((v) => new Vector2(v.x + e, v.y + e));
  const outline = pocketed({ w: W, l: L }, R, POCKET);
  g.add(
    flat(outline, dark, { y0: 0, y1: SEAM, bevel: m(0.2) }),
    flat(seam, mat(0x05_06_08, { roughness: 0.8 }), { y0: SEAM, y1: SEAM + 2 }),
  );
}

/** The shell's side walls, open in the middle when the drive shows its board. */
function walls(g: Group, shell: MeshStandardMaterial, open: boolean): void {
  const wall = m(1.4);
  const outline = pocketed({ w: W, l: L }, R, POCKET),
    holes = open ? [xz({ x0: wall, z0: POCKET.d + m(1.2), x1: W - wall, z1: L - wall }, m(1))] : [];
  // (the walls of an open drive are a material of their own: the lid's fade does not touch them)
  const own = open ? shellMat() : shell;
  g.add(flat(outline, own, { y0: SEAM + 2, y1: ROOF, bevel: m(0.2), holes }));
}

/** The label on top. */
function label(look: driveshapes3dTypes.DriveLook): threeTypes.Mesh {
  const print = ssdLabel(look, { w: SSD_MM.w - 6.4, h: SSD_MM.l - 10 });
  const face = decalMat(print, { rough: 0.5, cut: true });
  return decalTop(-(T + 0.6), m(3.2), W - m(3.2), m(5), L - m(5), face);
}

/** The holes along its sides (3 mm up) and under it. */
function holesIn(g: Group): void {
  const along = [14, 90.6].map((f) => L - m(f));
  const side = (x: number) => along.map((z) => ({ x, y: m(3), z }));
  g.add(bores(side(-0.4), 'x-', m(1.5)), bores(side(W + 0.4), 'x+', m(1.5)));
  const under = along.flatMap((z) => [m(4.07), W - m(4.07)].map((x) => ({ x, y: -0.4, z })));
  g.add(bores(under, 'y-', m(1.5)));
}

/** The receptacles (data, then power) and the dark back of their pocket. */
function ports(g: Group): Pick<driveshapes3dTypes.DriveModel, 'data' | 'power'> {
  const s = socketMats(),
    y0 = m(0.9),
    data = receptacle(g, s, { pins: 7, x0: m(6.4), y0 }),
    power = receptacle(g, s, { pins: 15, x0: m(6.4) + socketW(7) + m(1.9), y0 });
  g.add(box({ x0: POCKET.x0, x1: POCKET.x1, y0: 0, y1: ROOF, z0: POCKET.d - 1, z1: POCKET.d }, s.dark));
  return { data, power };
}

/** The 2.5 in. SSD. `host`: its top shell and label are a lid that fades as the camera comes in, so its board shows (`driveinner3d.ts`); the side walls stay. */
export function ssdModel(
  look: driveshapes3dTypes.DriveLook,
  host?: driveinner3dTypes.DriveHost,
): driveshapes3dTypes.DriveModel {
  const g = new Group(),
    shell = shellMat();
  base(g);
  const lid = host ? new Group() : g,
    outline = xz({ x0: 0, z0: 0, x1: W, z1: L }, R),
    top = flat(outline, shell, { y0: ROOF, y1: T, bevel: m(0.55) });
  walls(g, shell, host !== undefined);
  lid.add(top);
  lid.add(label(look));
  holesIn(g);
  const { data, power } = ports(g);
  if (host) {
    const inside = ssdBoard(host, { x: m((SSD_MM.w - 65) / 2), y: SEAM + 2, z: POCKET.d + m(1.6) });
    const at = [0.25, 0.5, 0.75].map((f): driveshapes3dTypes.DriveModel['data'] => [W / 2, T / 2, L * f]);
    coverAway(g, { lid, inside }, { host, at });
  }
  // (the lid's materials are its own copies: the machine lights the top shell's)
  const body = top.material instanceof MeshStandardMaterial ? top.material : shell;
  return { root: g, body, w: W, t: T, l: L, data, power };
}
