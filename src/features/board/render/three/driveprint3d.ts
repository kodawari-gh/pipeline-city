// What the SATA drives' labels (hddlabel3d.ts, ssdlabel3d.ts) share.
import { FONT } from './printkit3d';
import type * as driveshapes3dTypes from './driveshapes3d';

/** The print's pixels a mm. */
export const PX = 12;
export const u = (mm: number): number => mm * PX;
export const capOf = (look: driveshapes3dTypes.DriveLook): string => `${Math.round(look.capacityBytes / 1024)}K`;

/** A name squeezed to fit `max` px. */
export function fitText(c: CanvasRenderingContext2D, t: string, at: { x: number; y: number; max: number }): void {
  const { width } = c.measureText(t);
  const k = Math.min(1, at.max / Math.max(1, width));
  c.save();
  c.translate(at.x, at.y);
  c.scale(k, 1);
  c.fillText(t, 0, 0);
  c.restore();
}

/** The marks along a label's foot: a crossed-out bin, a ring, two boxed codes. */
export function marks(
  c: CanvasRenderingContext2D,
  { x, y, s, ink }: { x: number; y: number; s: number; ink: string },
): void {
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineWidth = s * 0.08;
  c.strokeRect(x + s * 0.2, y + s * 0.25, s * 0.6, s * 0.7);
  c.fillRect(x + s * 0.1, y + s * 0.15, s * 0.8, s * 0.08);
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + s, y + s * 1.1);
  c.moveTo(x + s, y);
  c.lineTo(x, y + s * 1.1);
  c.stroke();
  c.beginPath();
  c.arc(x + s * 1.9, y + s * 0.55, s * 0.5, 0, Math.PI * 2);
  c.stroke();
  c.font = `700 ${s * 0.42}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('e4', x + s * 1.9, y + s * 0.57);
  for (const [i, t] of ['RoHS', 'ICES-003'].entries()) {
    const bx = x + s * (2.8 + i * 2.2),
      bw = s * (i === 0 ? 1.7 : 2);
    c.strokeRect(bx, y + s * 0.1, bw, s * 0.9);
    c.font = `700 ${s * 0.36}px ${FONT}`;
    c.fillText(t, bx + bw / 2, y + s * 0.57);
  }
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
}

/** An ESD warning: a triangle with a hand, and its line. */
export function esd(
  c: CanvasRenderingContext2D,
  { x, y, s, ink }: { x: number; y: number; s: number; ink: string },
  text: string,
): void {
  c.strokeStyle = ink;
  c.fillStyle = ink;
  c.lineWidth = s * 0.09;
  c.beginPath();
  c.moveTo(x + s / 2, y);
  c.lineTo(x + s, y + s * 0.9);
  c.lineTo(x, y + s * 0.9);
  c.closePath();
  c.stroke();
  c.fillRect(x + s * 0.44, y + s * 0.3, s * 0.12, s * 0.4);
  c.beginPath();
  c.moveTo(x + s * 0.3, y + s * 0.62);
  c.lineTo(x + s * 0.7, y + s * 0.42);
  c.stroke();
  c.font = `600 ${s * 0.36}px ${FONT}`;
  c.fillText(text, x + s * 1.25, y + s * 0.7);
}
