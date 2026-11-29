/* oxlint-disable unicorn/no-array-fill-with-reference-type -- a typed array takes a number, the part's code */
// The cars' geometries (`cars.ts`): a hatchback, a saloon and an estate, and the far box. A model is one geometry whose vertices know their
// part, which `carMaterial` paints. In a car's frame x runs along it (its front at +x), y up, z across.
import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEG } from '@/core/render/three/geometry';
import { attribute, must } from './carInstances';
import { MODELS } from './traffic';

/** A wheel's radius and its arch's, the sill's height (m). */
const WHEEL = 0.32,
  ARCH = 0.39,
  SILL = 0.2;
/** A car's width, and its belt line's height (m). */
const WIDTH = 1.78,
  BELT = 0.94;

type Tail = (typeof MODELS)[number]['tail'];
/** By a model's tail: its height, and how far ahead of its rear end its roof ends (m). */
const HEIGHT: Record<Tail, number> = { hatch: 1.47, boot: 1.43, estate: 1.5 },
  ROOF_BACK: Record<Tail, number> = { hatch: 0.5, boot: 1.32, estate: 0.24 };

enum Part {
  Paint = 0,
  Glass = 1,
  Tyre = 2,
  Rim = 3,
  Head = 4,
  Tail = 5,
  Plate = 6,
  Trim = 7,
}

type Piece = [threeTypes.BufferGeometry, Part];
type Point = readonly [number, number];
type Corner = readonly [number, number, number];

/** What a model's pieces are placed by: its tail, half its length, its height, and its bonnet's length. */
interface Body {
  tail: Tail;
  half: number;
  height: number;
  hood: number;
}

/** A shape of (x, y) points, extruded `w` wide across z about the middle, its edges rounded by `round`. */
function extrude(pts: readonly Point[], w: number, round: number): threeTypes.BufferGeometry {
  const g = new ExtrudeGeometry(new Shape(pts.map(([x, y]) => new Vector2(x, y))), {
    depth: w - 2 * round,
    bevelEnabled: true,
    bevelThickness: round,
    bevelSize: round,
    bevelOffset: -round,
    bevelSegments: SEG.carBevel,
    curveSegments: SEG.carCurve,
  });
  return g.translate(0, 0, -(w - 2 * round) / 2);
}

/** A box between two corners. */
const box = ([x0, y0, z0]: Corner, [x1, y1, z1]: Corner): threeTypes.BufferGeometry =>
  new BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate(
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    (z0 + z1) / 2,
  );

/** The arc over a wheel at x, from its back to its front (the body's lower edge runs that way). */
function arch(x: number): [number, number][] {
  const out: [number, number][] = [[x - ARCH, SILL]];
  for (let i = 0; i <= SEG.wheelArch; i++) {
    const a = Math.PI - (i / SEG.wheelArch) * Math.PI;
    out.push([x + Math.cos(a) * ARCH, WHEEL + Math.sin(a) * ARCH]);
  }
  out.push([x + ARCH, SILL]);
  return out;
}

/** Pieces into one geometry, each vertex's part in `part`. */
function merge(pieces: Piece[]): threeTypes.BufferGeometry {
  return must(
    mergeGeometries(
      pieces.map(([g, p]) => {
        const n = g.index ? g.toNonIndexed() : g;
        n.deleteAttribute('uv');
        n.clearGroups();
        const parts = new Float32Array(attribute(n, 'position').count).fill(p);
        return n.setAttribute('part', new Float32BufferAttribute(parts, 1));
      }),
    ),
  );
}

/** The axles' x: front and back. */
const axles = ({ tail, half }: Body): [number, number] => [half - 0.86, -half + (tail === 'estate' ? 0.92 : 0.8)];

/** The body to the belt line: the nose, the bonnet, the boot (a saloon's deck stands a little higher), the tail, the sills over the wheels. */
function shell(b: Body): Piece {
  const { half, hood } = b,
    [xf, xr] = axles(b);
  const deck: [number, number][] =
    b.tail === 'boot'
      ? [
          [-half + 1, BELT + 0.03],
          [-half + 0.16, BELT + 0.01],
        ]
      : [[-half + 0.2, BELT]];
  const side: Point[] = [
    [half - 0.2, SILL],
    [half - 0.02, 0.3],
    [half, 0.5],
    [half - 0.07, 0.68],
    [half - 0.45, 0.8],
    [half - hood, BELT + 0.02],
    ...deck,
    [-half + 0.03, BELT - 0.12],
    [-half, 0.5],
    [-half + 0.05, 0.3],
    [-half + 0.22, SILL],
    ...arch(xr),
    ...arch(xf),
  ];
  return [extrude(side, WIDTH, 0.06), Part.Paint];
}

/** The glasshouse, set in from the sides (the windscreen, the roof's line, the rear screen or the tailgate), the roof, the pillar, the mirrors. */
function glasshouse({ tail, half, height: H, hood }: Body): Piece[] {
  const fx = half - hood + 0.04,
    rf = fx - (tail === 'hatch' ? 0.72 : 0.8),
    rb = -half + ROOF_BACK[tail];
  const rear = tail === 'estate' ? 0.07 : 0.12;
  const back: [number, number][] = tail === 'boot' ? [[-half + 1.02, BELT + 0.03]] : [[-half + rear, BELT + 0.08]];
  const Wc = WIDTH - 0.24;
  const glass: Point[] = [[fx, BELT], [rf, H - 0.04], [rb, H - 0.05], ...back, [fx - 0.2, BELT]];
  const bx = (rf + rb) / 2 + 0.12;
  // the roof in the paint over the glass, the pillar between the doors, the mirrors
  const out: Piece[] = [
    [extrude(glass, Wc, 0.05), Part.Glass],
    [box([rf - 0.1, H - 0.07, -Wc / 2 - 0.02], [rb + 0.06, H + 0.005, Wc / 2 + 0.02]), Part.Paint],
    [box([bx - 0.06, BELT, -Wc / 2 - 0.012], [bx + 0.06, H - 0.06, Wc / 2 + 0.012]), Part.Trim],
  ];
  for (const s of [-1, 1]) {
    const mirror = box(
      [fx - 0.2, BELT + 0.06, s * (WIDTH / 2 - 0.02)],
      [fx - 0.06, BELT + 0.17, s * (WIDTH / 2 + 0.13)],
    );
    out.push([mirror, Part.Paint]);
  }
  return out;
}

/** The wheels: a tyre and its rim at each corner. */
function wheels(b: Body): Piece[] {
  const out: Piece[] = [];
  for (const x of axles(b)) {
    for (const s of [-1, 1]) {
      const z = s * (WIDTH / 2 - 0.15);
      out.push(
        [new CylinderGeometry(WHEEL, WHEEL, 0.21, SEG.roundCap).rotateX(Math.PI / 2).translate(x, WHEEL, z), Part.Tyre],
        [new CylinderGeometry(0.2, 0.2, 0.216, SEG.part).rotateX(Math.PI / 2).translate(x, WHEEL, z), Part.Rim],
      );
    }
  }
  return out;
}

/** The front's lamps, grille and plate; the tail's lamps and plate. */
function ends({ half }: Body): Piece[] {
  const out: Piece[] = [];
  for (const s of [-1, 1]) {
    out.push(
      [box([half - 0.14, 0.58, s * (WIDTH / 2 - 0.44)], [half - 0.02, 0.68, s * (WIDTH / 2 - 0.1)]), Part.Head],
      [box([-half - 0.004, 0.74, s * (WIDTH / 2 - 0.4)], [-half + 0.1, 0.87, s * (WIDTH / 2 - 0.09)]), Part.Tail],
    );
  }
  out.push(
    [box([half - 0.06, 0.4, -0.42], [half + 0.006, 0.56, 0.42]), Part.Trim],
    [box([half - 0.01, 0.29, -0.26], [half + 0.014, 0.4, 0.26]), Part.Plate],
    [box([-half - 0.012, 0.46, -0.26], [-half + 0.03, 0.57, 0.26]), Part.Plate],
  );
  return out;
}

/** A model's geometry (`MODELS`), in its frame, on the road at y = 0. */
export function carGeometry(model: number): threeTypes.BufferGeometry {
  const { tail, len } = must(MODELS[model]);
  const body: Body = { tail, half: len / 2, height: HEIGHT[tail], hood: tail === 'hatch' ? 0.98 : 1.12 };
  return merge([shell(body), ...glasshouse(body), ...wheels(body), ...ends(body)]);
}

/** The far model: the body and the glasshouse as boxes, the lamps as plates on its ends (a car of 4.5 m). */
export function farGeometry(): threeTypes.BufferGeometry {
  const h = 2.25;
  const out: Piece[] = [
    [box([-h, 0.2, -WIDTH / 2], [h, 0.92, WIDTH / 2]), Part.Paint],
    [box([-h + 0.6, 0.92, -WIDTH / 2 + 0.1], [h - 1.1, 1.42, WIDTH / 2 - 0.1]), Part.Glass],
  ];
  for (const s of [-1, 1]) {
    out.push(
      [box([h, 0.56, s * 0.85 - 0.18], [h + 0.02, 0.7, s * 0.85 + 0.18]), Part.Head],
      [box([-h - 0.02, 0.72, s * 0.8 - 0.2], [-h, 0.86, s * 0.8 + 0.2]), Part.Tail],
    );
  }
  return merge(out);
}
