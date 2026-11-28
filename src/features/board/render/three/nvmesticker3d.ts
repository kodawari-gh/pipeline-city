// The sticker on the NVMe stick's underside (see the header of nvme3d.ts).
import type { Texture } from 'three';
import { drawLockup } from '@/core/render/brands';
import { tex } from './casekit3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { PX, capOf, u } from './nvmeprint3d';
import { FONT, MONO, barcode, hash, matrix, roundRect } from './printkit3d';

interface Sheet {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  cap: string;
  seed: number;
}

/** The silver sheet, the maker's mark and the drive. */
function head({ c, w, h }: Sheet, name: string): void {
  c.clearRect(0, 0, w, h);
  roundRect(c, { x: 0, y: 0, w, h }, u(0.6));
  c.fillStyle = '#c9cdd3';
  c.fill();
  drawLockup(c, 'kura', { x: u(1.6), y: u(2.3), h: u(2), ink: '#111317' });
  c.fillStyle = '#111317';
  c.textBaseline = 'alphabetic';
  c.font = `600 ${u(1)}px ${FONT}`;
  c.fillText(`${name} · M.2 2280 · PCIe 4.0 x4 NVMe`, u(1.6), u(4.7));
}

/** The model, the serial and its barcodes, the matrix code, the ratings. */
function codes({ c, cap, seed }: Sheet): void {
  const ink = '#111317';
  barcode(c, { x: u(1.4), y: u(5.8), w: u(20), h: u(3.6) }, { seed, ink, digits: `KR-N2-${cap}` });
  const serial = `S/N KR2N${String(seed % 1e7).padStart(7, '0')}A`;
  barcode(c, { x: u(23), y: u(5.8), w: u(19.4), h: u(3.6) }, { seed: seed + 1, ink, digits: serial });
  matrix(c, { x: u(1.6), y: u(11.2), s: u(4.6) }, { seed: seed + 2, ink });
  c.font = `600 ${u(0.9)}px ${MONO}`;
  const made = `MFG ${2023 + (seed % 3)}-${String(1 + (seed % 12)).padStart(2, '0')}`;
  for (const [i, t] of ['3.3V ⎓ 2.5A', 'FW 2B4QFXO7', made].entries()) {
    c.fillText(t, u(7.2), u(12.2 + i * 1.3));
  }
}

/** The void-if-removed strip. */
function voidStrip({ c }: Sheet): void {
  c.fillStyle = '#111317';
  c.fillRect(u(22.5), u(11.2), u(20), u(4.6));
  c.fillStyle = '#c9cdd3';
  c.font = `700 ${u(1)}px ${FONT}`;
  c.textAlign = 'center';
  c.fillText('WARRANTY VOID IF REMOVED', u(32.5), u(13.9));
  c.textAlign = 'left';
}

/** The underside's sticker: the model, the serial and its barcodes, the void-if-removed strip. */
export function stickerTex(look: nvmeframe3dTypes.NvmeLook): Texture | null {
  const cap = capOf(look),
    wm = 44,
    hm = 17.2;
  return tex(`nvme-sticker:${look.name}:${cap}`, Math.round(wm * PX), Math.round(hm * PX), (c, w, h) => {
    const sheet: Sheet = { c, w, h, cap, seed: hash(`${look.name + cap}u`) };
    head(sheet, look.name);
    codes(sheet);
    voidStrip(sheet);
  });
}
