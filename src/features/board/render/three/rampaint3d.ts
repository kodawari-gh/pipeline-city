// The paint of a memory stick's PCB face (ramface3d.ts has its geometry and its cache): the copper under the mask, the vias and pads, the
// silkscreen and the finger row.
import type * as ramface3dTypes from './ramface3d';

/** The face's canvas and its scale: the PCB frame's `u` and `v` to pixels, and pixels to a unit. */
interface Brush {
  c: CanvasRenderingContext2D;
  px: (u: number) => number;
  py: (v: number) => number;
  k: number;
}

/** What to paint: the solder mask's colour, the PCB, its copper runs, the fingers' pitch and the silk marks. */
export interface FacePaint {
  color: string;
  a: ramface3dTypes.FaceIn;
  r: ramface3dTypes.Routes;
  pitch: number;
  marks: readonly string[];
}

/** The runs along the top edge, their stubs down into the gaps between the chips, and those gaps' places along the stick. */
interface TopBus {
  top: number;
  bus: ramface3dTypes.Pt[][];
  stubs: ramface3dTypes.Pt[][];
  gaps: number[];
}

const SILK = 'rgba(236,240,244,0.55)';

/** Mix a '#rrggbb' colour toward white (`t` 0 to 1). */
function lift(hex: string, t: number): string {
  const n = Number.parseInt(hex.slice(1), 16),
    c = (s: number): number => Math.round(((n >> s) & 255) * (1 - t) + 255 * t);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

function stroke(b: Brush, pts: readonly ramface3dTypes.Pt[], line: { w: number; dy: number }): void {
  const { c, px, py } = b;
  c.lineWidth = Math.max(1.2, line.w * b.k);
  c.beginPath();
  for (const [i, p] of pts.entries()) {
    const x = px(p[0]),
      y = py(p[1]) + line.dy;
    if (i) {
      c.lineTo(x, y);
    } else {
      c.moveTo(x, y);
    }
  }
  c.stroke();
}

function dot(b: Brush, p: ramface3dTypes.Pt, look: { rad: number; fill: string }): void {
  const { c } = b,
    x = b.px(p[0]),
    y = b.py(p[1]),
    rad = Math.max(1.4, look.rad * b.k);
  c.fillStyle = look.fill;
  c.beginPath();
  c.arc(x, y, rad, 0, Math.PI * 2);
  c.fill();
}

/** The top edge: the clock pair and the command run along the stick, with a stub down into each gap between two chips. */
function topBus(a: ramface3dTypes.FaceIn): TopBus {
  const top = a.H - 22,
    dram = a.foot.filter((f) => f.kind === 'dram').toSorted((p, q) => p.u0 - q.u0);
  const bus = [top, top - 9, top - 20].map((v): ramface3dTypes.Pt[] => [
    [26, v],
    [a.L - 26, v],
  ]);
  const gaps: number[] = [];
  for (const [i, f] of dram.slice(1).entries()) {
    const west = dram[i]?.u1 ?? f.u0;
    if (f.u0 - west < 80) {
      gaps.push((west + f.u0) / 2);
    }
  }
  const low = (dram[0]?.v0 ?? 0) + 8;
  const stubs = gaps.flatMap((g): ramface3dTypes.Pt[][] => [
    [
      [g - 4, top - 20],
      [g - 4, low],
    ],
    [
      [g + 4, top - 9],
      [g + 4, low],
    ],
  ]);
  return { top, bus, stubs, gaps };
}

/** The copper (a dark edge under each run), then the vias and the pads that end the runs: a ring of copper, a drill. */
function copperRuns(b: Brush, f: FacePaint): void {
  const { r } = f,
    { top, bus, stubs, gaps } = topBus(f.a),
    copper = lift(f.color, 0.2);
  for (const [paint, dy] of [
    ['rgba(0,0,0,0.38)', 1.4],
    [copper, 0],
  ] as const) {
    b.c.strokeStyle = paint;
    for (const p of r.lines) {
      stroke(b, p, { w: 3, dy });
    }
    for (const p of bus) {
      stroke(b, p, { w: 3.4, dy });
    }
    for (const p of stubs) {
      stroke(b, p, { w: 2.4, dy });
    }
  }
  for (const p of r.vias) {
    dot(b, p, { rad: 5, fill: copper });
    dot(b, p, { rad: 2.2, fill: 'rgba(0,0,0,0.7)' });
  }
  for (const p of r.pads) {
    dot(b, p, { rad: 3.2, fill: copper });
  }
  for (const g of gaps) {
    dot(b, [g - 4, top - 20], { rad: 3.4, fill: copper });
    dot(b, [g + 4, top - 9], { rad: 3.4, fill: copper });
  }
}

/** The silkscreen: a rim round every part, a pin-1 mark, test pads and the marks. */
function silkscreen(b: Brush, f: FacePaint): void {
  const { c, px, py, k } = b,
    { a } = f;
  c.strokeStyle = SILK;
  c.lineWidth = Math.max(1.2, 1.6 * k);
  for (const part of a.foot) {
    const x = px(part.u0 - 5),
      y = py(part.v1 + 5),
      rad = Math.max(1.6, 3.5 * k);
    c.strokeRect(x, y, (part.u1 - part.u0 + 10) * k, (part.v1 - part.v0 + 10) * k);
    c.fillStyle = SILK;
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.fill();
  }
  for (let u = 140; u < a.L - 100; u += 190) {
    dot(b, [u, a.H - 46], { rad: 3.6, fill: '#d4af5f' });
  }
  c.fillStyle = SILK;
  c.font = `${Math.round(30 * k)}px monospace`;
  c.textBaseline = 'middle';
  for (const [i, s] of f.marks.entries()) {
    const x = px(a.L * 0.085),
      y = py(a.H - 70 - i * 16);
    c.fillText(s, x, y);
  }
}

/** The finger row at the bottom, under a shadow line where the socket's mouth is. */
function fingerRow(b: Brush, f: FacePaint, W: number): void {
  const { c, px, py } = b,
    { sink } = f.a;
  const mouth = py(sink + 12);
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.fillRect(0, mouth, W, 3);
  c.fillStyle = '#d4af5f';
  const y = py(sink + 3),
    w = px(f.pitch * 0.64),
    h = py(4) - y;
  for (const u of f.r.fingers) {
    c.fillRect(px(u - f.pitch * 0.32), y, w, h);
  }
}

/** The whole face on a `W` x `H` canvas. */
export function paintFace(c: CanvasRenderingContext2D, size: { W: number; H: number }, f: FacePaint): void {
  const { W, H } = size,
    { a } = f;
  const b: Brush = { c, px: (u) => (u / a.L) * W, py: (v) => H - (v / a.H) * H, k: W / a.L };
  c.fillStyle = f.color;
  c.fillRect(0, 0, W, H);
  c.lineJoin = 'round';
  c.lineCap = 'butt';
  copperRuns(b, f);
  silkscreen(b, f);
  fingerRow(b, f, W);
}
