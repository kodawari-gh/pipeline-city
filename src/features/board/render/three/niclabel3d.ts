// A network card's stickers (nic3d.ts): the MAC label and the serial label.
import { Group } from 'three';
import { drawLockup } from '@/core/render/brands';
import type { RectLike } from '@/core/render/three/geometry';
import { tag } from '@/core/render/three/pick';
import { macOf } from '@/features/network/render/nic/nicmac';
import { decal, tex } from './casekit3d';
import { speedOf } from './nicspec3d';
import { decalMat } from './pcbmask3d';

/** A barcode's bars between x0 and x1, from `y` down `h`, the same each time for one `seed`. */
function barcode(
  c: CanvasRenderingContext2D,
  { seed, x0, x1, y, h }: { seed: number; x0: number; x1: number; y: number; h: number },
): void {
  let s = seed;
  const rnd = (): number => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
  c.fillStyle = '#16181c';
  for (let x = x0; x < x1;) {
    const bw = 2 + Math.floor(rnd() * 3) * 2;
    if (rnd() > 0.45) {
      c.fillRect(x, y, bw, h);
    }
    x += bw + 2 + Math.floor(rnd() * 3) * 2;
  }
}

/** The MAC label: a white sticker with its barcode and address. */
function macLabel(visual: string): ReturnType<typeof tex> {
  return tex(`nic-mac:${visual}`, 512, 160, (c, w, h) => {
    c.fillStyle = '#f2f2ee';
    c.fillRect(0, 0, w, h);
    barcode(c, { seed: visual.length * 7919, x0: 24, x1: w - 24, y: 16, h: h * 0.5 });
    c.font = '600 34px "Consolas", "DejaVu Sans Mono", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(`MAC ${macOf(visual)}`, w / 2, h * 0.8);
  });
}

/** The MAC label stuck on the layout rect `r` at height `z`, in a group tagged `id`. */
export function macSticker(visual: string, { id, r, z }: { id: string; r: RectLike; z: number }): Group {
  const lt = macLabel(visual),
    label = tag(new Group(), id);
  if (lt) {
    label.add(decal(r, z, decalMat(lt, { rough: 0.7 })));
  }
  return label;
}

/** The serial label stuck into `g` on the rect `r` at depth `z`; nothing where there is no canvas to draw it on. */
export function serialSticker(g: Group, visual: string, { r, z }: { r: RectLike; z: number }): void {
  const st = serialLabel(visual);
  if (st) {
    g.add(decal(r, z, decalMat(st, { rough: 0.7 })));
  }
}

/** The serial label on the back: a white sticker with its barcode, the serial number and the part number. */
function serialLabel(visual: string): ReturnType<typeof tex> {
  return tex(`nic-sn:${visual}`, 640, 220, (c, w, h) => {
    c.fillStyle = '#efefea';
    c.fillRect(0, 0, w, h);
    barcode(c, { seed: visual.length * 104_729, x0: 28, x1: w - 28, y: 70, h: h * 0.36 });
    const lw = drawLockup(c, 'relay', { x: 28, y: 36, h: 40, ink: '#16181c', acc: null });
    c.fillStyle = '#16181c';
    c.font = '600 30px "Consolas", "DejaVu Sans Mono", monospace';
    c.textBaseline = 'middle';
    c.fillText(`RL-NIC-${speedOf(visual)}  P/N 9C${visual.length}41-A2`, 28 + lw + 24, 36, w - 56 - lw - 24);
    const serial = `S/N RLN${speedOf(visual).padStart(3, '0')}2244A0${1700 + visual.length * 13}`;
    c.fillText(serial, 28, h - 34);
  });
}
