// The engraved insert of the premium stick's heat sink (nvmesink3d.ts).
import type { Texture } from 'three';
import { drawLockup } from '@/core/render/brands';
import { tex } from './casekit3d';
import type * as nvmeframe3dTypes from './nvmeframe3d';
import { PX, capOf, u } from './nvmeprint3d';
import { FONT, hash, seeded } from './printkit3d';

interface Size {
  w: number;
  h: number;
}

/** The brushed silver, its chamfered corners cut away (the clip stays on). */
function brushedSilver(c: CanvasRenderingContext2D, { w, h }: Size, seed: number): void {
  const k = u(0.55),
    rnd = seeded(seed);
  c.clearRect(0, 0, w, h);
  c.beginPath();
  c.moveTo(k, 0);
  c.lineTo(w - k, 0);
  c.lineTo(w, k);
  c.lineTo(w, h - k);
  c.lineTo(w - k, h);
  c.lineTo(k, h);
  c.lineTo(0, h - k);
  c.lineTo(0, k);
  c.closePath();
  c.fillStyle = '#c4c8ce';
  c.fill();
  c.save();
  c.clip();
  for (let i = 0; i < 1600; i++) {
    const y = rnd() * h;
    c.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${0.05 + rnd() * 0.12})` : `rgba(60,64,72,${0.04 + rnd() * 0.1})`;
    c.fillRect(0, y, w, 0.6 + rnd() * 1.4);
  }
}

/** A line engraved at (x, y): dark in its cut, a bright lip on its far side. */
function engrave(c: CanvasRenderingContext2D, t: string, { x, y, font }: { x: number; y: number; font: string }): void {
  c.font = font;
  c.fillStyle = 'rgba(255,255,255,0.55)';
  c.fillText(t, x, y + 2);
  c.fillStyle = '#4a5059';
  c.fillText(t, x, y);
}

/** The maker's lockup engraved the same way, in the ink alone, then the drive's name and capacity. */
function engraving(c: CanvasRenderingContext2D, { w, h }: Size, look: nvmeframe3dTypes.NvmeLook): void {
  for (const [dy, ink] of [
    [2, 'rgba(255,255,255,0.55)'],
    [0, '#4a5059'],
  ] as const) {
    drawLockup(c, 'kura', {
      x: w / 2,
      y: h * 0.24 + dy,
      h: u(2.9),
      ink,
      acc: null,
      align: 'center',
    });
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const size = Math.min(u(2), (w * 0.9) / Math.max(6, look.name.length * 0.58));
  const name = look.name.replace(/\s*\d+K$/u, '');
  engrave(c, name, { x: w / 2, y: h * 0.52, font: `700 ${size}px ${FONT}` });
  engrave(c, capOf(look), { x: w / 2, y: h * 0.78, font: `800 ${u(3.2)}px ${FONT}` });
}

/** The heat sink's insert, `mm.w` by `mm.h` mm: brushed silver, the maker's mark and the drive engraved in it, its chamfered corners cut away. */
export function insertTex(look: nvmeframe3dTypes.NvmeLook, mm: Size): Texture | null {
  const key = `nvme-insert:${look.name}:${capOf(look)}:${mm.w.toFixed(1)}x${mm.h.toFixed(1)}`;
  return tex(key, Math.round(mm.w * PX), Math.round(mm.h * PX), (c, w, h) => {
    brushedSilver(c, { w, h }, hash(look.name) + 5);
    engraving(c, { w, h }, look);
    c.restore();
  });
}
