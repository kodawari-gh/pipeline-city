// The NVMe stick's top label (see the header of nvme3d.ts).
import type { Texture } from 'three';
import { drawLockup } from '@/core/render/brands';
import { tex } from './casekit3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { PX, capOf, u } from './nvmeprint3d';
import { FONT, MONO, barcode, hash, matrix, roundRect, seeded } from './printkit3d';

/** The sheet being painted: its context, its size in px, the drive and the drive's seed. */
interface Sheet {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  look: nvmeframe3dTypes.NvmeLook;
  cap: string;
  seed: number;
}

/** A silver stripe along a wing. */
function stripe({ c, w }: Sheet, y: number): void {
  const gr = c.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, 'rgba(217,221,227,0.7)');
  gr.addColorStop(0.6, 'rgba(217,221,227,0.25)');
  gr.addColorStop(1, 'rgba(217,221,227,0)');
  c.fillStyle = gr;
  c.fillRect(u(1.6), y, w - u(3.2), u(0.22));
}

/** The dark sheet, the satin print's grain, its border and the stripes. (The print keeps to the flat over the packages, 4.4 to 16.4 mm down the label: its wings slope down to the board.) */
function ground(sheet: Sheet): void {
  const { c, w, h, seed } = sheet;
  c.clearRect(0, 0, w, h);
  roundRect(c, { x: 0, y: 0, w, h }, u(0.8));
  c.fillStyle = '#16181c';
  c.fill();
  const rnd = seeded(seed + 3);
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = `rgba(255,255,255,${0.01 + rnd() * 0.025})`;
    c.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  }
  c.strokeStyle = 'rgba(170,178,190,0.35)';
  c.lineWidth = u(0.12);
  roundRect(c, { x: u(0.7), y: u(0.7), w: w - u(1.4), h: h - u(1.4) }, u(0.5));
  c.stroke();
  stripe(sheet, u(2.3));
  stripe(sheet, h - u(2.5));
}

/** The maker's mark and the drive's kind. */
function maker({ c }: Sheet): void {
  const mw = drawLockup(c, 'kura', { x: u(1.6), y: u(6.2), h: u(2.8), ink: '#f2f4f7' }) + u(1.4);
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#9aa1ab';
  c.font = `600 ${u(0.95)}px ${FONT}`;
  c.fillText('SOLID STATE DRIVE', u(1.6) + mw, u(6.9));
}

/** The drive: its name, its capacity large, its interface beside it. */
function specs({ c, look, cap }: Sheet): void {
  c.fillStyle = '#e8ebef';
  c.font = `700 ${u(1.5)}px ${FONT}`;
  const nw = c.measureText(look.name).width,
    fit = Math.min(1, u(31) / nw);
  c.save();
  c.translate(u(1.6), u(9.6));
  c.scale(fit, 1);
  c.fillText(look.name, 0, 0);
  c.restore();
  c.font = `800 ${u(3.6)}px ${FONT}`;
  c.fillText(cap, u(1.5), u(14.9));
  const cw = c.measureText(cap).width;
  c.fillStyle = '#a7aeb8';
  c.font = `600 ${u(0.95)}px ${FONT}`;
  for (const [i, t] of ['M.2 2280 · PCIe Gen4 x4', 'NVMe 1.4 · 3D TLC NAND', 'HMB · AES-256'].entries()) {
    c.fillText(t, u(2.6) + cw, u(11.9 + i * 1.45));
  }
  c.fillStyle = 'rgba(170,178,190,0.35)';
  c.fillRect(u(34.6), u(4.6), u(0.12), u(11.6));
}

/** The barcode and the matrix code on their white patches, the serial beside them. */
function codes({ c, cap, seed }: Sheet): void {
  c.fillStyle = '#e9ebee';
  roundRect(c, { x: u(35.6), y: u(4.6), w: u(17.4), h: u(5.6) }, u(0.35));
  c.fill();
  const digits = `0 84512 ${String(seed % 100_000).padStart(5, '0')} 6`;
  barcode(c, { x: u(36), y: u(5), w: u(16.6), h: u(3.4) }, { seed, ink: '#111317', digits });
  c.fillStyle = '#e9ebee';
  c.fillRect(u(35.6), u(10.9), u(5.4), u(5.4));
  matrix(c, { x: u(35.9), y: u(11.2), s: u(4.8) }, { seed: seed + 9, ink: '#111317' });
  c.fillStyle = '#c9ced6';
  c.font = `600 ${u(0.9)}px ${MONO}`;
  const serial = String(seed % 1e7).padStart(7, '0');
  const lines = [`S/N  KR2N${serial}A`, `MODEL  KR-N2-${cap}`, 'FW  2B4QFXO7', '3.3V ⎓ 2.5A'];
  for (const [i, t] of lines.entries()) {
    c.fillText(t, u(41.8), u(11.8 + i * 1.4));
  }
}

/** The top label: the maker's mark, the drive's name and capacity, its interface, a barcode, a matrix code, its serial. */
export function labelTex(look: nvmeframe3dTypes.NvmeLook): Texture | null {
  const cap = capOf(look),
    wm = 54.6,
    hm = 20.8;
  return tex(`nvme-label:${look.name}:${cap}`, Math.round(wm * PX), Math.round(hm * PX), (c, w, h) => {
    const sheet: Sheet = { c, w, h, look, cap, seed: hash(look.name + cap) };
    ground(sheet);
    maker(sheet);
    specs(sheet);
    codes(sheet);
  });
}
