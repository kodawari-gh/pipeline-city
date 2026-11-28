// The monitor's plain picture (`propMonitor.ts`): off, the live text, or the standby card.
import { BRANDS, drawMark } from '@/core/render/brands';

export interface Screen {
  installed: boolean;
  powered: boolean;
  live: boolean;
  text: string;
}

type Size = readonly [number, number];

/** The text rows of a running machine. */
function liveText(c: CanvasRenderingContext2D, text: string): void {
  c.fillStyle = '#dff4ff';
  c.font = '30px "JetBrains Mono", Consolas, monospace';
  c.textBaseline = 'top';
  const rows = (text === '' ? '_' : text).split('\n').slice(-16);
  for (const [i, l] of rows.entries()) {
    c.fillText(l.slice(0, 70), 48, 40 + i * 40);
  }
}

/** The standby card's small chart, its line moving with the hour. */
function chart(c: CanvasRenderingContext2D, h: number, hour: number): void {
  c.strokeStyle = '#3a4653';
  c.lineWidth = 2;
  c.strokeRect(60, h - 230, 330, 170);
  c.strokeStyle = '#5fd0ff';
  c.lineWidth = 3;
  c.beginPath();
  for (let i = 0; i <= 24; i++) {
    const x = 70 + i * 13,
      y = h - 90 - (Math.sin(i * 0.9 + hour) * 0.5 + 0.5) * 70 - i * 2;
    if (i === 0) {
      c.moveTo(x, y);
    } else {
      c.lineTo(x, y);
    }
  }
  c.stroke();
}

/** Standby: the city's mark and name (`brands/pipeline.ts`), a progress line, a small chart (the reference's standby card). */
function standby(c: CanvasRenderingContext2D, [w, h]: Size, hour: number): void {
  const mh = h * 0.13;
  const x = w / 2 - (mh * BRANDS.pipeline.aspect) / 2;
  drawMark(c, 'pipeline', { x, y: h * 0.37 - mh, h: mh, ink: '#c9d3de' });
  c.fillStyle = '#c9d3de';
  c.font = '600 46px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText('PIPELINE CITY', w / 2, h * 0.47);
  c.fillStyle = '#3a4653';
  c.fillRect(w / 2 - 200, h * 0.52, 400, 6);
  c.fillStyle = '#5fd0ff';
  c.fillRect(w / 2 - 200, h * 0.52, 130, 6);
  c.fillStyle = '#8795a3';
  c.font = '20px system-ui, sans-serif';
  c.fillText('STANDBY', w / 2, h * 0.58);
  c.textAlign = 'left';
  chart(c, h, hour);
}

/** Off: a faint slanted glare. */
function glare(c: CanvasRenderingContext2D, [w, h]: Size): void {
  c.fillStyle = 'rgba(255,255,255,0.03)';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(w * 0.5, 0);
  c.lineTo(w * 0.25, h);
  c.lineTo(0, h);
  c.fill();
}

/** The screen `s` at the game's `hour`, over a canvas of `size`. */
export function paintScreen(c: CanvasRenderingContext2D, size: Size, { s, hour }: { s: Screen; hour: number }): void {
  const [w, h] = size;
  const gr = c.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, s.powered ? '#2c3540' : '#101317');
  gr.addColorStop(1, s.powered ? '#1a2027' : '#08090b');
  c.fillStyle = gr;
  c.fillRect(0, 0, w, h);
  if (s.live) {
    liveText(c, s.text);
  } else if (s.powered) {
    standby(c, size, hour);
  } else {
    glare(c, size);
  }
}
