// The hard disk's printed label (drive3d.ts).
import type { Texture } from 'three';
import { drawLockup } from '@/core/render/brands';
import { tex } from './casekit3d';
import { PX, capOf, esd, fitText, marks, u } from './driveprint3d';
import type * as driveshapes3dTypes from './driveshapes3d';
import { FONT, MONO, barcode, hash, matrix, roundRect, seeded } from './printkit3d';

const INK = '#17191d',
  GREY = '#5d636c';

/** The spindle's hole, in mm on the label. */
export interface Hole {
  u: number;
  v: number;
  r: number;
}

/** The sheet being painted: its context, its size in px, the drive and the drive's seed. */
interface Sheet {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  look: driveshapes3dTypes.DriveLook;
  cap: string;
  seed: number;
}

/** The paper, its grain, then the maker's band with a silver line under it. */
function paper({ c, w, h, seed }: Sheet): void {
  const rnd = seeded(seed + 2);
  c.clearRect(0, 0, w, h);
  roundRect(c, { x: 0, y: 0, w, h }, u(1.4));
  c.fillStyle = '#f0f0ec';
  c.fill();
  c.save();
  c.clip();
  for (let i = 0; i < 6000; i++) {
    c.fillStyle = `rgba(0,0,0,${0.012 + rnd() * 0.02})`;
    c.fillRect(rnd() * w, rnd() * h, 1.5, 1.5);
  }
  c.fillStyle = '#1b1e23';
  c.fillRect(0, 0, w, u(14));
  c.fillStyle = '#c9ced5';
  c.fillRect(0, u(14), w, u(0.6));
  drawLockup(c, 'kura', { x: u(4), y: u(7), h: u(7.4), ink: '#f2f4f7' });
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#a3aab4';
  c.font = `600 ${u(2)}px ${FONT}`;
  c.textAlign = 'right';
  c.fillText('HARD DISK DRIVE', w - u(4), u(9.2));
  c.textAlign = 'left';
}

/** The model, the name, the capacity and its specs, the warnings under them. */
function specs({ c, w, look, cap, seed }: Sheet): void {
  c.fillStyle = INK;
  c.font = `800 ${u(4.4)}px ${FONT}`;
  const model = String((seed % 900) + 100);
  c.fillText(`KR-H3${model}-${cap}`, u(4), u(22));
  c.fillStyle = GREY;
  c.font = `600 ${u(2.8)}px ${FONT}`;
  fitText(c, look.name, { x: u(4), y: u(26.8), max: w - u(8) });
  c.fillStyle = INK;
  c.font = `800 ${u(11)}px ${FONT}`;
  c.fillText(cap, u(3.6), u(41));
  const cw = c.measureText(cap).width;
  c.fillStyle = GREY;
  c.font = `600 ${u(2.1)}px ${FONT}`;
  for (const [i, t] of ['3.5" SATA 6 Gb/s', '7200 RPM · 256 MB CACHE', 'CMR · 512e SECTORS'].entries()) {
    fitText(c, t, { x: u(6.5) + cw, y: u(33.6 + i * 3.1), max: w - cw - u(10) });
  }
  c.fillStyle = '#c8ccd1';
  c.fillRect(u(4), u(45), w - u(8), u(0.3));
  c.fillStyle = GREY;
  c.font = `500 ${u(1.55)}px ${FONT}`;
  const warnings = [
    'THIS DRIVE IS A PRECISION DEVICE: DO NOT DROP, BEND OR PRESS ON ITS COVER.',
    'WARRANTY VOID IF THIS LABEL OR THE COVER SEAL IS BROKEN OR REMOVED.',
    'MOUNT ON ITS SIDE OR BASE HOLES WITH 6-32 UNC SCREWS ONLY.',
    'OPERATING 5–60 °C · NON-OPERATING SHOCK 300 G / 2 MS',
  ];
  for (const [i, t] of warnings.entries()) {
    fitText(c, t, { x: u(4), y: u(50 + i * 2.6), max: w - u(8) });
  }
}

/** The ratings (west of the spindle's hole) and the codes (east of it). */
function ratingLines({ look, seed }: Sheet): { left: string[]; right: string[] } {
  const month = String(1 + (seed % 12)).padStart(2, '0'),
    dcm = String(seed % 1e5).padStart(5, '0'),
    lba = (look.capacityBytes * 2).toLocaleString('en-US');
  return {
    left: [
      '+5V ⎓ 0.55A',
      '+12V ⎓ 0.45A',
      `DATE  ${2023 + (seed % 3)}-${month}`,
      `SITE  ${['KR', 'TH', 'MY'][seed % 3]}`,
      `DCM  HB${dcm}BB`,
    ],
    right: [
      `FW  80.00A${(seed % 90) + 10}`,
      `PN  ${String((seed % 9000) + 1000)}-0A`,
      `LBA  ${lba}`,
      'PRODUCT OF',
      'PIPELINE CITY',
    ],
  };
}

/** Either side of the spindle's hole: the ratings and the codes, a printed ring round the hole. */
function ratings(sheet: Sheet, hole: Hole): void {
  const { c, w } = sheet,
    { left, right } = ratingLines(sheet),
    top = hole.v - 6.4;
  c.fillStyle = INK;
  c.font = `600 ${u(1.75)}px ${MONO}`;
  for (const [i, t] of left.entries()) {
    fitText(c, t, { x: u(4), y: u(top + i * 3.2), max: u(hole.u - hole.r - 7) });
  }
  for (const [i, t] of right.entries()) {
    fitText(c, t, {
      x: u(hole.u + hole.r + 3),
      y: u(top + i * 3.2),
      max: w - u(hole.u + hole.r + 7),
    });
  }
  c.strokeStyle = '#9097a0';
  c.lineWidth = u(0.3);
  c.beginPath();
  c.arc(u(hole.u), u(hole.v), u(hole.r + 1.2), 0, Math.PI * 2);
  c.stroke();
}

/** The codes (the serial's barcode and the model's, the matrix code, the serial), the warning and the marks along the foot. */
function codes({ c, w, h, cap, seed }: Sheet, hole: Hole): void {
  c.fillStyle = '#c8ccd1';
  c.fillRect(u(4), u(hole.v + hole.r + 4.2), w - u(8), u(0.3));
  const by = u(hole.v + hole.r + 6.3),
    bh = u(5.4),
    serial = String(seed % 1e6).padStart(6, '0');
  barcode(c, { x: u(3), y: by, w: u(48), h: bh }, { seed, ink: INK, digits: `S/N ZP${serial}` });
  barcode(
    c,
    { x: u(3), y: by + bh + u(3.4), w: u(48), h: bh * 0.8 },
    { seed: seed + 7, ink: INK, digits: `KR-H3-${cap}` },
  );
  matrix(c, { x: w - u(17), y: by, s: u(12.5) }, { seed: seed + 11, ink: INK });
  c.textBaseline = 'alphabetic';
  c.fillStyle = INK;
  c.font = `700 ${u(1.6)}px ${MONO}`;
  c.fillText(`ZP${serial}`, w - u(17), by + u(15));
  esd(
    c,
    { x: u(4), y: h - u(12.6), s: u(3), ink: INK },
    'ESD SENSITIVE · HANDLE BY THE SIDES · DO NOT COVER THE BREATHER HOLE',
  );
  marks(c, { x: u(4), y: h - u(6.8), s: u(3.2), ink: INK });
}

/** The hole round the spindle's screw. */
function cutHole(c: CanvasRenderingContext2D, hole: Hole): void {
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.arc(u(hole.u), u(hole.v), u(hole.r), 0, Math.PI * 2);
  c.fill();
  c.globalCompositeOperation = 'source-over';
}

/**
 * The hard disk's label, `mm.w` by `mm.h` mm, its top toward the drive's connector end: the maker's band, the model and the name, the capacity large
 * with its specs, the ratings and the codes either side of the spindle's hole (`hole`, cut), the barcodes, the ESD line and the marks.
 */
export function hddLabel(look: driveshapes3dTypes.DriveLook, mm: { w: number; h: number }, hole: Hole): Texture | null {
  const cap = capOf(look),
    key = `hdd-label:${look.name}:${cap}:${mm.w.toFixed(1)}`;
  return tex(key, Math.round(mm.w * PX), Math.round(mm.h * PX), (c, w, h) => {
    const sheet: Sheet = { c, w, h, look, cap, seed: hash(look.name + cap) };
    paper(sheet);
    specs(sheet);
    ratings(sheet, hole);
    codes(sheet, hole);
    c.restore();
    cutHole(c, hole);
  });
}
