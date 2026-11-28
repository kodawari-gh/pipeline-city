// A label flat on a face of a memory stick (ram3d.ts): the maker's sticker on a bare stick.
import { Matrix4, Mesh, PlaneGeometry } from 'three';
import type * as threeTypes from 'three';
import { BRAND_FONT, drawLockup, lockupWidth } from '@/core/render/brands';
import { place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { must } from '@/core/render/must';
import { tex } from './casekit3d';
import type * as ramboard3dTypes from './ramboard3d';
import { CHIP_T, CHIP_Z0, CHIP_Z1, PCB_T, Z0 } from './ramspec3d';

/** The label to make: a white sticker with a bar code (a bare stick's) or the model in pale ink, the face it lies on, `w` along the stick and `h` up it. */
interface LabelLook {
  sticker: boolean;
  /** The face toward +x or -x. */
  side: 1 | -1;
  w: number;
  h: number;
}

/** The canvas of a label, in pixels. */
interface Sheet {
  W: number;
  H: number;
  text: string;
}

/** The maker's lockup (`brands/kaiju.ts`) at the left, the model after it in the maker's face. */
function model(c: CanvasRenderingContext2D, s: Sheet, line: { ink: string; mh: number; y: number; x0: number }): void {
  const { ink, mh, y, x0 } = line,
    px = Math.round(mh * 0.5),
    lw = lockupWidth('kaiju', mh),
    room = s.W * 0.95 - x0 - lw - mh * 0.5;
  drawLockup(c, 'kaiju', { x: x0, y, h: mh, ink });
  c.fillStyle = ink;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.font = `500 ${px}px ${BRAND_FONT}`;
  const name = s.text.toUpperCase(),
    max = Math.max(room, 1);
  c.fillText(name, x0 + lw + mh * 0.5, y + 1, max);
}

function paintSticker(c: CanvasRenderingContext2D, s: Sheet): void {
  const { W, H } = s;
  c.fillStyle = '#e9ecef';
  c.fillRect(0, 0, W, H);
  model(c, s, { ink: '#1b1e26', mh: H * 0.3, y: H * 0.28, x0: W * 0.05 });
  c.fillStyle = '#1b1e26';
  for (let k = 0, x = W * 0.05; x < W * 0.7; k++) {
    const b = 2 + ((k * 7) % 5);
    c.fillRect(x, H * 0.55, b, H * 0.32);
    x += b + 3 + ((k * 3) % 4);
  }
}

/** The maker's sticker across the first group of chips on the west face: it goes with the spreaders, over the chips' dies (the live map lands on the east). */
export function sticker(group: threeTypes.Group, s: ramboard3dTypes.StickPlan): void {
  const { chips: d } = s,
    first = must(d[0], 'the first data chip'),
    last = must(d[3], 'the last chip of the first group');
  const at = {
    x: s.cx - PCB_T / 2 - CHIP_T - 2.5,
    y: s.wy((first.y + last.y + last.h) / 2),
    z: Z0 + (CHIP_Z0 + CHIP_Z1) / 2,
  };
  const w = Math.min(760, last.y + last.h - first.y - 40),
    h = CHIP_Z1 - CHIP_Z0 - 30;
  group.add(faceLabel(s.label, { sticker: true, side: -1, w, h }, at));
}

/** A label centred at `at`, its text reading along the stick from its face's side. */
function faceLabel(text: string, look: LabelLook, at: { x: number; y: number; z: number }): Mesh {
  const { sticker: paper, side, w, h } = look,
    W = 512,
    H = Math.max(32, Math.round((W * h) / w));
  const t = tex(`ram-label-${paper}-${text}-${H}`, W, H, (c) => {
    const sheet = { W, H, text };
    if (paper) {
      paintSticker(c, sheet);
    } else {
      c.clearRect(0, 0, W, H);
      model(c, sheet, { ink: '#b6bcc8', mh: H * 0.64, y: H / 2, x0: W * 0.06 });
    }
  });
  const m = new Mesh(
    new PlaneGeometry(w, h),
    mat(0xff_ff_ff, { map: t, transparent: !paper, roughness: paper ? 0.7 : 0.5 }),
  );
  // the plane's right along the stick (+y seen from the east, -y from the west), its up away from the board, its face toward `side`
  m.geometry.applyMatrix4(
    side > 0
      ? new Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)
      : new Matrix4().set(0, 0, -1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1),
  );
  m.position.set(at.x, at.y, at.z);
  return place(m);
}
