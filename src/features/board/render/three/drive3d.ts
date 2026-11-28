// A SATA drive as real hardware (docs/PC_PARTS.md "Storage"), the same in the case, in Build my PC and in the gallery. The hard disk is a 3.5 in.
// drive, 147 x 101.6 x 26.1 mm: a cast aluminium base, a brushed stainless cover on its top with its Torx screws (the spindle's and the
// actuator's among them), the maker's white label over the cover (the spindle's screw shows through its hole, the breather hole is left bare),
// three threaded holes along each side, its board on the underside (the motor's boss beside it), the SATA power and data receptacles and the
// jumper pins in a pocket at its back. The SSD is a 2.5 in. drive, 100 x 69.85 x 7 mm: a sandblasted aluminium top shell over a dark base,
// its label, two holes along each side and four under it, the receptacles at its back. Each is built lying flat in its own frame: x across,
// y up, z along it from the connector end (0) to its front; a tray of the cage (drivecage3d.ts) carries it in the case.
// The two drives are in hdd3d.ts and ssd3d.ts, their shared shapes in driveshapes3d.ts and driveports3d.ts.
import { BoxGeometry, Group } from 'three';
import { instanced, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type { RopeEnd, V3 } from '@/core/render/three/rope';
import type * as driveinner3dTypes from './driveinner3d';
import { box, m } from './driveshapes3d';
import type * as driveshapes3dTypes from './driveshapes3d';
import { hddModel } from './hdd3d';
import { ssdModel } from './ssd3d';

export { HDD_MM, SSD_MM } from './driveshapes3d';

export const sataDriveModel = (
  hdd: boolean,
  look: driveshapes3dTypes.DriveLook,
  host?: driveinner3dTypes.DriveHost,
): driveshapes3dTypes.DriveModel => (hdd ? hddModel(look, host) : ssdModel(look, host));

// ------------------------------------------------------------------ the cable's plugs
/** The data plug's latch on its top. */
function latch([x, y, z]: V3, h: number): ReturnType<typeof box> {
  const steel = mat(0x95_9a_a3, { metalness: 0.85, roughness: 0.32 });
  const top = y + h / 2;
  return box({ x0: x - m(2.4), x1: x + m(2.4), y0: top, y1: top + m(0.8), z0: z - m(8.5), z1: z - m(1.5) }, steel);
}

/** A SATA cable's plug pushed into a receptacle whose mouth is at `at`: its body behind the drive, grip ribs on top, a latch on the data plug; its cord leaves the back. */
export function drivePlug(power: boolean, at: V3, tone: number): { root: Group; end: RopeEnd } {
  const g = new Group(),
    [x, y, z] = at,
    w = m(power ? 23.4 : 11.2),
    h = m(5.6),
    L = m(power ? 13 : 12),
    body = mat(tone, { roughness: 0.5 });
  g.add(softBox({ x: x - w / 2, y: -(y + h / 2), w, h }, z - L, z - m(0.1), body, m(0.7)));
  const ribs = [0, 1, 2].map((i) => ({
    x,
    y: y + h / 2 + m(0.15),
    z: z - L + m(2.2) + i * m(1.6),
  }));
  const rib = new BoxGeometry(w - m(3), m(0.45), m(0.6));
  g.add(instanced(rib, body, ribs));
  if (!power) {
    g.add(latch(at, h));
  }
  return { root: g, end: { at: [x, y, z - L], dir: [0, 0, -1] } };
}
