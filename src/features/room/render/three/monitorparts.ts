// The shapes the monitor's body is built from (`monitor3d.ts`): rounded slabs and steps, the rating label, the cord's strain relief.
import { LatheGeometry, Mesh, Quaternion, Shape, Vector2, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { drawLockup } from '@/core/render/brands';
import { extrude, paint, place, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';

/** The machine's scale: units a mm (the case and its parts are built at it too). */
export const MM = 23;
/** The foot is 15 mm thick, on 1.6 mm pads. */
export const PAD = 1.6 * MM,
  FOOT_T = 15 * MM;

/** A seat at the panel's bottom edge: where a cable leaves the monitor, and its way out (down and back). */
export interface MonitorSeat {
  at: [number, number, number];
  axis: [number, number, number];
}

/** The roll round a slab's ends: `t` deep, `s` in, the outline's corners of radius `rad`. */
export interface Roll {
  t: number;
  s: number;
  rad: number;
}

/**
 * A rounded slab: a `w` x `h` outline with corners of radius `rad`, full size over its straight depth `d`, its edges rolling in by `s` over `t`
 * at each end. Built along +z: the first roll over [-t, 0], the full size over [0, d], the second roll over [d, d + t].
 */
export function slab(size: { w: number; h: number; d: number }, { t, s, rad }: Roll): threeTypes.BufferGeometry {
  const iw = size.w - 2 * s,
    ih = size.h - 2 * s,
    sh = new Shape();
  roundRect(sh, [-iw / 2, -ih / 2, iw / 2, ih / 2], rad - s);
  return extrude(sh, {
    depth: Math.max(1, size.d),
    bevelEnabled: true,
    bevelThickness: t,
    bevelSize: s,
    bevelSegments: SEG.monitorBevel,
    curveSegments: SEG.curveRound,
  });
}

/** A rounded rectangle `[x0, y0, x1, y1]` drawn into a path, its corners `k` (capped by the sides). */
export function roundRect(
  p: threeTypes.Path,
  [x0, y0, x1, y1]: [number, number, number, number],
  radius: number,
): void {
  const k = Math.max(1, Math.min(radius, (x1 - x0) / 2 - 1, (y1 - y0) / 2 - 1));
  p.moveTo(x0 + k, y0);
  p.lineTo(x1 - k, y0);
  p.quadraticCurveTo(x1, y0, x1, y0 + k);
  p.lineTo(x1, y1 - k);
  p.quadraticCurveTo(x1, y1, x1 - k, y1);
  p.lineTo(x0 + k, y1);
  p.quadraticCurveTo(x0, y1, x0, y1 - k);
  p.lineTo(x0, y0 + k);
  p.quadraticCurveTo(x0, y0, x0 + k, y0);
}

/** A step of the back housing: `r` full size from `zf` back to `zf - d`, its front roll hidden in what it stands on, its back roll its rounded edge. */
export function step(
  r: geometryTypes.RectLike,
  { zf, d, ...roll }: Roll & { zf: number; d: number },
  m: threeTypes.Material,
): Mesh {
  const g = slab({ w: r.w, h: r.h, d }, roll);
  g.rotateX(Math.PI);
  const o = new Mesh(g, m);
  o.position.set(r.x + r.w / 2, -(r.y + r.h / 2), zf);
  return place(o);
}

/** A part along a seat's axis: its local z turned onto the axis, its middle `t` out along the axis from the seat. */
export function along(o: Mesh, s: MonitorSeat, t: number): Mesh {
  const ax = new Vector3(...s.axis).normalize(),
    forward = new Vector3(0, 0, 1);
  o.quaternion.copy(new Quaternion().setFromUnitVectors(forward, ax));
  o.position.set(s.at[0] + ax.x * t, s.at[1] + ax.y * t, s.at[2] + ax.z * t);
  return place(o);
}

/** The rating label on the back: the maker, the model, the input, a serial's barcode and the approval marks. */
export function ratingLabel(): threeTypes.Material {
  const W = 600,
    H = 340;
  const t = paint({ w: W, h: H }, (c) => {
    c.fillStyle = '#cfd3d7';
    c.fillRect(0, 0, W, H);
    drawLockup(c, 'hikari', { x: 24, y: 36, h: 40, ink: '#1b1d21', acc: null });
    c.fillStyle = '#1b1d21';
    c.textBaseline = 'top';
    c.font = '19px system-ui, sans-serif';
    const lines = [
      'Model: HK19-F    18.5" LED monitor',
      'Input: 100-240 V ~ 50/60 Hz 0.8 A',
      'Panel: 1366 x 768  60 Hz',
      'Made for Pipeline City',
    ];
    for (const [i, l] of lines.entries()) {
      c.fillText(l, 24, 66 + i * 26);
    }
    drawSerial(c);
    drawMarks(c);
  });
  return mat(0xff_ff_ff, { map: t, roughness: 0.6 });
}

/** The serial's barcode and number. */
function drawSerial(c: CanvasRenderingContext2D): void {
  let x = 24;
  for (let k = 0; x < 360; k++) {
    const bw = 2 + ((k * 7919) % 5);
    if (k % 2 === 0) {
      c.fillRect(x, 182, bw, 90);
    }
    x += bw;
  }
  c.font = '15px monospace';
  c.fillText('S/N HK19F2611083', 24, 280);
}

/** The approval marks. */
function drawMarks(c: CanvasRenderingContext2D): void {
  c.lineWidth = 3;
  c.strokeStyle = '#1b1d21';
  c.font = '700 21px system-ui, sans-serif';
  for (const [k, s] of ['CE', 'FC', 'UL'].entries()) {
    c.strokeRect(404 + k * 64, 190, 52, 52);
    c.fillText(s, 413 + k * 64, 205);
  }
  c.beginPath();
  c.arc(436, 290, 20, 0, Math.PI * 2);
  c.stroke();
}

/** The power cord's strain relief: a ribbed rubber boot, 13.4 mm across at the housing, tapering to 8 mm round the cord, 22.5 mm long. */
export function strainRelief(): threeTypes.BufferGeometry {
  const y0 = -2.1 * MM,
    L = 22.5 * MM,
    bottom = new Vector2(0, y0),
    pts: Vector2[] = [bottom];
  for (let i = 0; i <= 24; i++) {
    const y = y0 + (i / 24) * L,
      r = (6.7 - 2.7 * Math.min(1, (y - y0) / L) + (i > 4 && i % 2 === 0 ? 0.5 : 0)) * MM;
    pts.push(new Vector2(r, y));
  }
  pts.push(new Vector2(0, y0 + L));
  const g = new LatheGeometry(pts, SEG.post);
  g.rotateX(Math.PI / 2);
  return g;
}
