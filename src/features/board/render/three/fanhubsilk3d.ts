// The fan hub board's printed side (fanhub3d.ts): its labels, the copper traces under the mask and the pads of its corner screws.
import type * as geometryTypes from '@/core/render/three/geometry';
import { HUB_POWER_Y } from '../layout/layout';
import { tex } from './casekit3d';

/** The hub's four corner screws, in layout units. */
export const hubCorners = (h: geometryTypes.RectLike): [number, number][] => [
  [h.x + 46, h.y + 46],
  [h.x + h.w - 46, h.y + 46],
  [h.x + 46, h.y + h.h - 46],
  [h.x + h.w - 46, h.y + h.h - 46],
];

/** The pen on the hub's print: its canvas, the hub's rect and the layout-to-canvas maps (`u` pixels a unit). */
interface Print {
  c: CanvasRenderingContext2D;
  h: geometryTypes.RectLike;
  u: number;
  X: (x: number) => number;
  Y: (y: number) => number;
}

/** One trace through layout points. */
function trace({ c, X, Y }: Print, pts: readonly (readonly [number, number])[]): void {
  c.beginPath();
  for (const [i, [x, y]] of pts.entries()) {
    if (i === 0) {
      c.moveTo(X(x), Y(y));
    } else {
      c.lineTo(X(x), Y(y));
    }
  }
  c.stroke();
}

/** The traces, a shade lighter than the mask: fanned out from the controller to each header. */
function traces(p: Print, headers: readonly { x: number }[]): void {
  const { c, h } = p;
  c.strokeStyle = 'rgba(70,130,100,0.55)';
  c.lineWidth = 3;
  c.lineCap = 'round';
  const mx = h.x + h.w / 2,
    my = h.y + 330;
  for (const [i, header] of headers.entries()) {
    const o = (i - (headers.length - 1) / 2) * 16;
    for (const d of [-5, 5]) {
      trace(p, [
        [mx + o + d, my - 80],
        [mx + o + d, h.y + 170 + Math.abs(o)],
        [header.x + d, h.y + 130],
      ]);
    }
  }
  for (let k = 0; k < 3; k++) {
    const x = h.x + 275 + k * 180;
    trace(p, [
      [mx - 90, my + 30 + k * 26],
      [x, h.y + h.h - 200],
      [x, h.y + h.h - 130],
    ]);
  }
  for (let k = 0; k < 4; k++) {
    const x = h.x + h.w - 300 + k * 40;
    trace(p, [
      [mx + 90, my + 20 + k * 26],
      [x, h.y + h.h - 220],
      [x, h.y + h.h - 150],
    ]);
  }
}

/** The board's name, its connectors' names and its channel count. */
function labels({ c, h, u, X, Y }: Print, channels: number): void {
  c.fillStyle = 'rgba(232,240,232,0.88)';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.font = `800 ${Math.round(44 * u)}px system-ui, sans-serif`;
  c.fillText('FAN HUB', X(h.x + 150), Y(h.y + 200));
  c.font = `600 ${Math.round(22 * u)}px system-ui, sans-serif`;
  c.fillText('FAN + LIGHTING', X(h.x + 150), Y(h.y + 250));
  c.fillText('CONTROLLER', X(h.x + 150), Y(h.y + 280));
  c.textAlign = 'center';
  for (let k = 0; k < 3; k++) {
    c.fillText(`ARGB${k + 1}`, X(h.x + 275 + k * 180), Y(h.y + h.h - 40));
  }
  c.fillText('USB 2.0', X(h.x + h.w - 240), Y(h.y + h.h - 176));
  c.fillText('12 V', X(h.x + 130), Y(HUB_POWER_Y));
  c.textAlign = 'right';
  c.font = `700 ${Math.round(26 * u)}px system-ui, sans-serif`;
  c.fillText(`${channels} CH`, X(h.x + h.w - 60), Y(h.y + h.h - 44));
}

/** The pads of the corner screws. */
function screwPads({ c, h, u, X, Y }: Print): void {
  c.fillStyle = 'rgba(214,180,100,0.8)';
  for (const [x, y] of hubCorners(h)) {
    c.beginPath();
    c.arc(X(x), Y(y), 44 * u, 0, Math.PI * 2);
    c.fill();
  }
}

/** The hub board's printed side: its labels and the copper traces under the mask, drawn over the board's green. */
export function silk(h: geometryTypes.RectLike, headers: readonly { x: number }[]): ReturnType<typeof tex> {
  const height = Math.round((1024 * h.h) / h.w);
  return tex(`hub-${headers.length}`, 1024, height, (c, w, ch) => {
    const u = w / h.w,
      print: Print = { c, h, u, X: (x) => (x - h.x) * u, Y: (y) => (y - h.y) * u };
    c.fillStyle = '#12281f';
    c.fillRect(0, 0, w, ch);
    traces(print, headers);
    labels(print, headers.length);
    screwPads(print);
  });
}
