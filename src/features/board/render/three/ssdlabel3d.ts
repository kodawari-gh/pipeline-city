// The 2.5 in. SSD's printed label (drive3d.ts).
import type { Texture } from 'three';
import { drawLockup } from '@/core/render/brands';
import { tex } from './casekit3d';
import { PX, capOf, fitText, marks, u } from './driveprint3d';
import type * as driveshapes3dTypes from './driveshapes3d';
import { FONT, MONO, barcode, hash, matrix, roundRect, seeded } from './printkit3d';

/** The sheet being painted: its context, its size in px, the drive and the drive's seed. */
interface Sheet {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  look: driveshapes3dTypes.DriveLook;
  cap: string;
  seed: number;
}

/** The dark sheet, its grain and its border, a silver bar across with the maker's mark over it. */
function ground({ c, w, h, seed }: Sheet): void {
  const rnd = seeded(seed + 3);
  c.clearRect(0, 0, w, h);
  roundRect(c, { x: 0, y: 0, w, h }, u(1.2));
  c.fillStyle = '#17191d';
  c.fill();
  c.save();
  c.clip();
  for (let i = 0; i < 7000; i++) {
    c.fillStyle = `rgba(255,255,255,${0.01 + rnd() * 0.022})`;
    c.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  }
  c.strokeStyle = 'rgba(170,178,190,0.35)';
  c.lineWidth = u(0.15);
  roundRect(c, { x: u(1.2), y: u(1.2), w: w - u(2.4), h: h - u(2.4) }, u(0.8));
  c.stroke();
  const gr = c.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, 'rgba(214,219,226,0.85)');
  gr.addColorStop(1, 'rgba(214,219,226,0.15)');
  c.fillStyle = gr;
  c.fillRect(u(4), u(19), w - u(8), u(0.5));
  drawLockup(c, 'kura', { x: u(4), y: u(11.8), h: u(7), ink: '#f2f4f7' });
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#9aa1ab';
  c.font = `600 ${u(2.1)}px ${FONT}`;
  c.fillText('SOLID STATE DRIVE', u(4.2), u(17.4));
}

/** The name, the capacity large, the interface. */
function specs({ c, w, look, cap }: Sheet): void {
  c.fillStyle = '#e8ebef';
  c.font = `700 ${u(3.4)}px ${FONT}`;
  fitText(c, look.name, { x: u(4), y: u(29), max: w - u(8) });
  c.font = `800 ${u(12)}px ${FONT}`;
  c.fillText(cap, u(3.6), u(45));
  c.fillStyle = '#a7aeb8';
  c.font = `600 ${u(2.1)}px ${FONT}`;
  for (const [i, t] of ['2.5" SATA 6 Gb/s', '3D TLC NAND · DRAM CACHE', '7 mm · 5V ⎓ 1.4A'].entries()) {
    fitText(c, t, { x: u(4), y: u(52 + i * 3.2), max: w - u(8) });
  }
}

/** The codes on a white patch, the serial beside it, the marks. */
function codes({ c, w, h, cap, seed }: Sheet): void {
  c.fillStyle = '#e9ebee';
  roundRect(c, { x: u(4), y: h - u(24), w: u(36), h: u(11) }, u(0.5));
  c.fill();
  const serial = String(seed % 1e6).padStart(6, '0');
  barcode(
    c,
    { x: u(4.6), y: h - u(23.2), w: u(34.8), h: u(6.6) },
    { seed, ink: '#111317', digits: `S/N PC2S${serial}` },
  );
  c.fillStyle = '#e9ebee';
  c.fillRect(w - u(15.4), h - u(24), u(11), u(11));
  matrix(c, { x: w - u(14.6), y: h - u(23.2), s: u(9.4) }, { seed: seed + 9, ink: '#111317' });
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#c9ced6';
  c.font = `600 ${u(1.6)}px ${MONO}`;
  for (const [i, t] of [`MODEL  KR-S2-${cap}`, `FW  SBFM${(seed % 90) + 10}`].entries()) {
    fitText(c, t, { x: u(4), y: h - u(9.4) + i * u(2.6), max: w - u(8) });
  }
  marks(c, { x: w - u(30), y: h - u(9.6), s: u(2.6), ink: '#c9ced6' });
}

/** The SSD's label, `mm.w` by `mm.h` mm, its top toward the connector end: dark, the maker's mark, the drive's name and capacity, its interface, the codes. */
export function ssdLabel(look: driveshapes3dTypes.DriveLook, mm: { w: number; h: number }): Texture | null {
  const cap = capOf(look);
  return tex(`ssd-label:${look.name}:${cap}`, Math.round(mm.w * PX), Math.round(mm.h * PX), (c, w, h) => {
    const sheet: Sheet = { c, w, h, look, cap, seed: hash(look.name + cap) };
    ground(sheet);
    specs(sheet);
    codes(sheet);
    c.restore();
  });
}
