// The I/O shield's live ports (shield.ts), as real ones. The numbers are boardhw3d.ts's `IO_Z` and `IO_HALF`: the connectors' shells behind
// the plate take the same. A port's `y` is its centre, where the plugs aim.
import type * as threeTypes from 'three';
import { mat, own } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import type * as pins from '../../layout/pins';
import { IO_HALF, IO_Z } from '../boardhw3d';
import { wallPt, wallX } from '../casekit3d';
import { jackFace, jackLook } from '../rj45jack3d';
import type * as rj45jack3dTypes from '../rj45jack3d';
import { boxW, drumX, JACK, USB_TONGUE } from './common';
import type * as commonTypes from './common';
import { fingers, rim } from './shieldCtx';
import type * as shieldCtxTypes from './shieldCtx';

type Lamps = rj45jack3dTypes.JackLamps | null;
type Draw = (sh: shieldCtxTypes.Shield, p: pins.IoPort) => Lamps;

/** An audio jack in its colour ring. */
const audioJack: Draw = (sh, p) => {
  const { g, x, hole, shell } = sh,
    cy = -p.y,
    z = BOARD_Z + IO_Z.jack;
  rim(sh, { y0: cy - 34, y1: cy + 34, z0: z - 34, z1: z + 34 });
  const ring = mat(JACK[p.id] ?? 0x99_99_99, { roughness: 0.5 });
  g.add(
    drumX({ x: x - 12, y: cy, z }, { r: 30, len: 8 }, ring),
    drumX({ x: x - 14, y: cy, z }, { r: 17, len: 8 }, hole),
    drumX({ x: x - 13, y: cy, z }, { r: 9, len: 6 }, shell),
  );
  return null;
};

/**
 * The jack's face (rj45jack3d's `jackFace`, as the router's ports): the mouth keyed by the latch notch on its south side, sunk through the
 * shell into the insert behind the wall (boardhw3d's shell is a hollow sleeve round it), the lights in their windows on the north corners.
 */
const rj45: Draw = (sh, p) => {
  const { g, x, shell } = sh,
    cy = -p.y,
    ly = p.y,
    h = IO_HALF.rj45,
    z0 = BOARD_Z + IO_Z.rj45[0],
    z1 = BOARD_Z + IO_Z.rj45[1],
    mouth = { y0: cy - h, y1: cy + h, z0, z1 };
  rim(sh, mouth, true);
  const look = jackLook(shell);
  const lamps = { link: own(look.link), act: own(look.act) };
  jackFace(g, { x: x - 20, span: { y0: ly - h, y1: ly + h, z0, z1 } }, { deep: 170, look });
  fingers(sh, mouth);
  return lamps;
};

/** The keyed mouth of a video port (layout y from `a` to `b`, depth from `c0` to `c1`): HDMI's two corners cut on its inner side, DP's one. */
function keyedMouth(hdmi: boolean, [a, b]: commonTypes.Range, [c0, c1]: commonTypes.Range): threeTypes.Vector2[] {
  const k = 16,
    top = [wallPt(a + k, c0), wallPt(a, c0 + k), wallPt(a, c1), wallPt(b, c1)];
  return hdmi ? [...top, wallPt(b, c0 + k), wallPt(b - k, c0)] : [...top, wallPt(b, c0)];
}

/** HDMI and DP: the shell and its keyed mouth, the dark inside and the tongue. */
const video: Draw = (sh, p) => {
  const { g, x, shell, hole } = sh,
    cy = -p.y,
    ly = p.y,
    z0 = BOARD_Z + IO_Z.video[0],
    z1 = BOARD_Z + IO_Z.video[1],
    y0 = ly - IO_HALF.video,
    y1 = ly + IO_HALF.video,
    c0 = z0 + 8,
    c1 = z1 - 8,
    zc = (z0 + z1) / 2;
  const mouth = keyedMouth(p.kind === 'hdmi', [y0 + 8, y1 - 8], [c0, c1]);
  rim(sh, { y0: cy - IO_HALF.video, y1: cy + IO_HALF.video, z0, z1 });
  g.add(wallX(x - 16, x - 8, { y0, y1, z0, z1 }, [mouth], shell));
  g.add(boxW({ x: [x - 12, x - 8], y: [cy - 50, cy + 50], z: [c0, c1] }, hole));
  const tongue = mat(0x13_15_18, { roughness: 0.5 });
  g.add(boxW({ x: [x - 15, x - 10], y: [cy - 40, cy + 40], z: [zc - 6, zc + 6] }, tongue));
  return null;
};

/** USB-A: the mouth sunk into the shell, the tongue in it with its four contacts on the open side, its colour by generation. */
const usbA: Draw = (sh, p) => {
  const { g, x, shell, hole, gold, tier } = sh,
    cy = -p.y,
    ly = p.y,
    h = IO_HALF.usb,
    z0 = BOARD_Z + IO_Z.usb[0],
    z1 = BOARD_Z + IO_Z.usb[1],
    tz = z0 + 28,
    mouth = { y0: cy - h, y1: cy + h, z0, z1 };
  rim(sh, mouth);
  const opening = { y0: ly - h + 8, y1: ly + h - 8, z0: z0 + 6, z1: z1 - 6 };
  g.add(
    wallX(x - 18, x - 8, { y0: ly - h, y1: ly + h, z0, z1 }, [opening], shell),
    boxW({ x: [x - 10, x - 8], y: [cy - h + 4, cy + h - 4], z: [z0 + 3, z1 - 3] }, hole),
  );
  const tongue = mat(USB_TONGUE[tier] ?? 0x2a_6f_dc, { roughness: 0.5 });
  g.add(boxW({ x: [x - 17, x - 10], y: [cy - 40, cy + 40], z: [tz, tz + 12] }, tongue));
  for (let k = 0; k < 4; k++) {
    const y = [cy - 30 + k * 20 - 4, cy - 30 + k * 20 + 4] as const;
    g.add(boxW({ x: [x - 16, x - 11], y, z: [tz - 2, tz] }, gold));
  }
  fingers(sh, mouth);
  return null;
};

const DRAW: Record<pins.IoPort['kind'], Draw> = {
  jack: audioJack,
  rj45,
  hdmi: video,
  dp: video,
  usb: usbA,
};

/** Add the port `p` to the shield; returns the lights of an RJ45 jack. */
export const drawPort: Draw = (sh, p) => DRAW[p.kind](sh, p);
