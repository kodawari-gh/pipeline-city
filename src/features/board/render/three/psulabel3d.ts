// The power supply's prints (psu3d.ts): the rating label, the maker's badge, the modular sockets' faces and the warning sticker.
import { drawLockup } from '@/core/render/brands';
import { tex } from './casekit3d';

const SANS = '"Segoe UI", system-ui, sans-serif';

/** The letter after the model's number: its line and, on the big ones, its efficiency. */
function modelSuffix(visual: string, watts: number): string {
  if (visual === 'psu-big') {
    return watts >= 1000 ? 'P' : 'G';
  }
  return visual === 'psu-mid' ? 'B' : 'S';
}

/** The label's head: the maker's band with the model, the form and the AC input. */
function labelHead(
  c: CanvasRenderingContext2D,
  { visual, watts, w }: { visual: string; watts: number; w: number },
): void {
  c.fillStyle = '#15161a';
  c.fillRect(0, 0, w, 92);
  drawLockup(c, 'raiden', { x: 30, y: 46, h: 60, ink: '#e9ebee' });
  c.fillStyle = '#e9ebee';
  c.textBaseline = 'middle';
  c.textAlign = 'right';
  c.font = `600 36px ${SANS}`;
  c.fillText(`RD-${watts}${modelSuffix(visual, watts)}`, w - 30, 48);
  c.textAlign = 'left';
  c.fillStyle = '#17181c';
  c.font = `600 26px ${SANS}`;
  c.fillText(`${visual === 'psu-big' ? 'ATX12V' : 'SFX12V'} SWITCHING POWER SUPPLY`, 30, 130);
  c.fillText(`AC INPUT: 100-240V~  50/60Hz  ${watts >= 500 ? '12-6A' : '4-2A'}`, 30, 170);
}

/** The DC output's table. */
function outputTable(c: CanvasRenderingContext2D, watts: number, w: number): void {
  const big = watts >= 500,
    cols = ['DC OUTPUT', '+3.3V', '+5V', '+12V', '-12V', '+5Vsb'],
    low = big ? '20A' : '12A',
    amps = ['MAX LOAD', low, low, `${Math.round(((watts * 0.98) / 12) * 10) / 10}A`, '0.3A', big ? '3A' : '2A'];
  const x0 = 30,
    y0 = 200,
    cw = (w - 60) / cols.length,
    rh = 52;
  c.strokeStyle = '#17181c';
  c.lineWidth = 3;
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < cols.length; k++) {
      c.strokeRect(x0 + k * cw, y0 + r * rh, cw, rh);
    }
  }
  c.font = `600 22px ${SANS}`;
  c.textAlign = 'center';
  for (const [k, s] of cols.entries()) {
    c.fillText(s, x0 + (k + 0.5) * cw, y0 + rh / 2);
  }
  for (const [k, s] of amps.entries()) {
    c.fillText(s, x0 + (k + 0.5) * cw, y0 + rh * 1.5);
  }
  c.fillText('MAX COMBINED', x0 + 0.5 * cw, y0 + rh * 2.5);
  c.fillText(`${big ? 110 : 60}W`, x0 + 2 * cw, y0 + rh * 2.5);
  c.fillText(`${Math.round(watts * 0.98)}W`, x0 + 3.5 * cw, y0 + rh * 2.5);
  c.fillText(`TOTAL ${watts}W`, x0 + 5 * cw, y0 + rh * 2.5);
}

/** The marks (plain outlines), squares and circles in turn, and the warning beside them. */
function labelMarks(c: CanvasRenderingContext2D): void {
  c.textAlign = 'left';
  c.lineWidth = 4;
  for (let k = 0; k < 5; k++) {
    const x = 30 + k * 96;
    if (k % 2 === 1) {
      c.beginPath();
      c.arc(x + 38, 420, 34, 0, Math.PI * 2);
      c.stroke();
    } else {
      c.strokeRect(x + 4, 386, 68, 68);
    }
  }
  c.font = `700 20px ${SANS}`;
  c.fillText('CAUTION: HAZARDOUS VOLTAGE INSIDE.', 520, 398);
  c.fillText('NO USER SERVICEABLE PARTS.', 520, 428);
}

/** The barcode, the same for the same supply, and the serial under it. */
function labelSerial(
  c: CanvasRenderingContext2D,
  { visual, watts, w }: { visual: string; watts: number; w: number },
): void {
  let s = watts * 7 + visual.length;
  const rnd = (): number => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
  for (let x = 30; x < w - 340;) {
    const bw = 3 + Math.floor(rnd() * 3) * 3;
    if (rnd() > 0.4) {
      c.fillRect(x, 500, bw, 130);
    }
    x += bw + 3 + Math.floor(rnd() * 3) * 3;
  }
  c.font = '600 26px "Consolas", "DejaVu Sans Mono", monospace';
  c.fillText(`S/N RD${watts}2245A${(watts * 13) % 9973}`, 30, 670);
  c.fillText('MADE IN PIPELINE CITY', w - 330, 670);
}

/** The rating label on the top: the model, the AC input, the DC output's table, the marks, the barcode. */
export function ratingLabel(visual: string, watts: number): ReturnType<typeof tex> {
  return tex(`psu-label:${visual}:${watts}`, 1024, 720, (c, w, h) => {
    c.fillStyle = '#d9dcdf';
    c.fillRect(0, 0, w, h);
    labelHead(c, { visual, watts, w });
    outputTable(c, watts, w);
    labelMarks(c);
    labelSerial(c, { visual, watts, w });
  });
}

/** The efficiency rating each supply carries (none on the plain 40 W unit), its name and its colour. */
const RATING: Record<string, (watts: number) => [string, string] | null> = {
  'psu-basic': () => null,
  'psu-mid': () => ['BRONZE', '#b07a48'],
  'psu-big': (w) => (w >= 1000 ? ['PLATINUM', '#c9ced6'] : ['GOLD', '#c9a14a']),
};

/** The efficiency medallion: a dark disc of radius `R`, a ring in the rating's colour, "80 PLUS" and the rating. */
function medallion(
  c: CanvasRenderingContext2D,
  [badge, color]: [string, string],
  { cx, cy, R }: { cx: number; cy: number; R: number },
): void {
  c.fillStyle = '#0b0c0f';
  c.beginPath();
  c.arc(cx, cy, R, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = color;
  c.lineWidth = R * 0.12;
  c.beginPath();
  c.arc(cx, cy, R * 0.9, 0, Math.PI * 2);
  c.stroke();
  c.fillStyle = color;
  c.textAlign = 'center';
  c.font = `800 ${Math.round(R * 0.42)}px ${SANS}`;
  c.fillText('80', cx, cy - R * 0.28);
  c.font = `700 ${Math.round(R * 0.22)}px ${SANS}`;
  c.fillText('PLUS', cx, cy + R * 0.08);
  c.fillText(badge, cx, cy + R * 0.42);
}

/** The maker's badge on the glass side: the mark and the name, the wattage, the efficiency medallion (cut out of a clear ground). */
export function sideBadge(
  { visual, watts }: { visual: string; watts: number },
  { wpx, hpx }: { wpx: number; hpx: number },
): ReturnType<typeof tex> {
  return tex(`psu-side:${visual}:${watts}`, wpx, hpx, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    drawLockup(c, 'raiden', { x: w * 0.09, y: h * 0.2 + w * 0.0625, h: w * 0.085, ink: '#e6e8ec' });
    c.fillStyle = '#e6e8ec';
    c.textBaseline = 'middle';
    c.font = `700 ${Math.round(h * 0.2)}px ${SANS}`;
    c.fillText(`${watts}W`, w * 0.09, h * 0.62);
    c.font = `600 ${Math.round(h * 0.075)}px ${SANS}`;
    c.fillStyle = '#8d939c';
    c.fillText(visual === 'psu-big' ? 'FULLY MODULAR  ·  ATX 3.0' : 'FULLY MODULAR  ·  SFX', w * 0.09, h * 0.8);
    const rating = RATING[visual]?.(watts);
    if (rating) {
      medallion(c, rating, { cx: w * 0.8, cy: h * 0.5, R: h * 0.3 });
    }
  });
}

/** One cavity of a socket's face, `s` across, its corner at (x, y): rounded at the top, or square with its corners cut. */
function cavity(c: CanvasRenderingContext2D, { x, y, s }: { x: number; y: number; s: number }, round: boolean): void {
  c.beginPath();
  if (round) {
    c.roundRect(x, y, s, s, [s * 0.45, s * 0.45, 4, 4]);
  } else {
    c.moveTo(x + 10, y);
    c.lineTo(x + s - 10, y);
    c.lineTo(x + s, y + 10);
    c.lineTo(x + s, y + s);
    c.lineTo(x, y + s);
    c.lineTo(x, y + 10);
    c.closePath();
  }
  c.fill();
}

/** A Mini-Fit socket's face: two rows of cavities at the 4.2 mm pitch, square and rounded in turn (the keying). */
export function socketFace(cols: number): ReturnType<typeof tex> {
  return tex(`psu-sock:${cols}`, cols * 64 + 26, 2 * 64 + 26, (c, w, h) => {
    c.fillStyle = '#17181c';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#030304';
    for (let r = 0; r < 2; r++) {
      for (let k = 0; k < cols; k++) {
        cavity(c, { x: 13 + k * 64 + 9, y: 13 + r * 64 + 9, s: 46 }, (k + r) % 2 === 1);
      }
    }
  });
}

/** The warning sticker under the modular sockets. */
export function warningSticker(): ReturnType<typeof tex> {
  return tex('psu-warn', 640, 150, (c, w, h) => {
    c.fillStyle = '#e2b93b';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#17181c';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = `700 34px ${SANS}`;
    c.fillText('USE ONLY THE MODULAR CABLES', w / 2, h * 0.32);
    c.fillText('SUPPLIED WITH THIS UNIT', w / 2, h * 0.7);
  });
}
