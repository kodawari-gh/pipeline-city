// The hoodie thrown over the desk chair, as a cloth bake (docs/render/cloth.md; `npm run bake:cloth -- src/features/room/render/three/hoodiecloth.ts`
// writes `public/models/hoodie.glb`). A pullover cut as a tailor cuts one: front, back, two sleeves, a hood in two halves, a rib hem and rib
// cuffs. It is sewn face up over the back's top bar; then it is let down: it folds over the bar, the body hangs low behind the back, the
// hood and the chest hang over the back's front (the seat side) and the sleeves fall to the sides. The chair's stand-in solids are in
// `hoodiechair.ts`. Millimetres in the chair's frame (y up from the floor, the sitter facing -z).
import type { ClothBake } from '@/core/render/three/cloth/bake';
import type * as patternTypes from '@/core/render/three/cloth/pattern';
import { curve, curve3, pointAt, polyLength } from '@/core/render/three/cloth/polyline';
import { CHAIR } from './hoodiechair';
import { BAND, F, HW, NK, PIT, R, SHO, TOP, cut, edgeOf, rib, smooth } from './hoodiecut';
import type * as cutTypes from './hoodiecut';
import { sleeve } from './hoodiesleeve';
import type * as sleeveTypes from './hoodiesleeve';

/** The body's top at `ax` off its middle: the shoulder line, and over the neck a line rising off it, so the neck stays open. */
const topAt = (ax: number) =>
  ax >= NK ? TOP + (SHO[1] - TOP) * Math.min(1, (ax - NK) / (SHO[0] - NK)) : TOP + 0.8 * (NK - ax);

/** The body's outline, with a neckline `drop` deep. */
const bodyEdges = (drop: number): patternTypes.Piece['edges'] => [
  {
    name: 'hem',
    pts: [
      [-HW, 0],
      [HW, 0],
    ],
  },
  {
    name: 'sideR',
    pts: [
      [HW, 0],
      [HW, PIT],
    ],
  },
  { name: 'armR', pts: curve([HW, PIT], [HW - 6, 590], SHO) },
  { name: 'shR', pts: [SHO, [NK, TOP]] },
  { name: 'neckR', pts: curve([NK, TOP], [NK * 0.9, TOP - drop], [0, TOP - drop]) },
  { name: 'neckL', pts: curve([0, TOP - drop], [-NK * 0.9, TOP - drop], [-NK, TOP]) },
  {
    name: 'shL',
    pts: [
      [-NK, TOP],
      [-SHO[0], SHO[1]],
    ],
  },
  { name: 'armL', pts: curve([-SHO[0], SHO[1]], [-(HW - 6), 590], [-HW, PIT]) },
  {
    name: 'sideL',
    pts: [
      [-HW, PIT],
      [-HW, 0],
    ],
  },
];

/** Front (side -1, toward the sitter) or back (+1): its neckline `drop` deep; the rib band along its hem. */
function body(name: string, side: -1 | 1, drop: number): cutTypes.Cut {
  return cut({ name, edges: bodyEdges(drop), ...rib(BAND) }, (x, y) => {
    // shallower toward the top, so front and back meet along the shoulders
    const ax = Math.abs(x),
      a = Math.max(0, (ax - F) / R),
      k = smooth((topAt(ax) - y) / 130);
    const px = ax > F ? Math.sign(x) * (F + R * Math.sin(a)) : x,
      pz = side * R * k * (ax > F ? Math.cos(a) : 1);
    return [px, y, pz];
  });
}

/** Where the hoodR half's neck is sewn at `x` from the face's edge: along the front's neckline to its side, the back's to its middle, then on back. */
function neckAt(x: number, { front, back }: sleeveTypes.Bodies): patternTypes.P3 {
  const fl = polyLength(edgeOf(front, 'neckR')),
    bl = polyLength(edgeOf(back, 'neckR'));
  if (x <= fl) {
    const [a, b] = pointAt(edgeOf(front, 'neckR'), 1 - x / fl);
    return front.local(a, b);
  }
  const [a, b] = pointAt(edgeOf(back, 'neckR'), (x - fl) / bl),
    p = back.local(a, b);
  return [p[0], p[1], p[2] + Math.max(0, x - fl - bl)];
}

/**
 * A hood half (`sx` its side): x from the face's edge back, y up from the neck; it rises off the neckline, leaning in to meet the other.
 * Its neck is as long as the front's and the back's necklines.
 */
function hood(name: string, sx: -1 | 1, bodies: sleeveTypes.Bodies): cutTypes.Cut {
  const fl = polyLength(edgeOf(bodies.front, 'neckR')),
    nb = fl + polyLength(edgeOf(bodies.back, 'neckR'));
  return cut(
    {
      name,
      edges: [
        {
          name: 'neckF',
          pts: [
            [0, 0],
            [fl, 4],
          ],
        },
        {
          name: 'neckB',
          pts: [
            [fl, 4],
            [nb, 12],
          ],
        },
        {
          name: 'crown',
          pts: curve3(
            [nb, 12],
            [
              [278, 175],
              [255, 362],
            ],
            [70, 368],
          ),
        },
        { name: 'face', pts: curve([70, 368], [24, 190], [0, 0]) },
      ],
    },
    (x, y) => {
      const n = neckAt(x, bodies);
      return [sx * Math.max(Math.abs(n[0]) * (1 - y / 400), 6), n[1] + 0.97 * y, n[2]];
    },
  );
}

const bodies: sleeveTypes.Bodies = { front: body('front', -1, 85), back: body('back', 1, 22) };
const pieces = [
  bodies.front,
  bodies.back,
  sleeve('sleeveR', 1, bodies),
  sleeve('sleeveL', -1, bodies),
  hood('hoodR', 1, bodies),
  hood('hoodL', -1, bodies),
];
/** One side of a seam: a piece and its edge. */
type Side = readonly [piece: string, edge: string];
/** Sew `a` to `b`; `flip` where the two edges run opposite ways round their pieces. */
const sew = (a: Side, b: Side, flip = false) => ({ a, b, flip });

export const HOODIE: patternTypes.Garment = {
  pieces,
  materials: ['knit', 'rib'],
  seams: [
    sew(['front', 'sideR'], ['back', 'sideR']),
    sew(['front', 'sideL'], ['back', 'sideL']),
    sew(['front', 'shR'], ['back', 'shR']),
    sew(['front', 'shL'], ['back', 'shL']),
    // armpit to shoulder on the body; underarm to cap top (capF) or back (capB) on the sleeve
    sew(['front', 'armR'], ['sleeveR', 'capF']),
    sew(['back', 'armR'], ['sleeveR', 'capB'], true),
    sew(['front', 'armL'], ['sleeveL', 'capF'], true),
    sew(['back', 'armL'], ['sleeveL', 'capB']),
    sew(['sleeveR', 'seamR'], ['sleeveR', 'seamL'], true),
    sew(['sleeveL', 'seamR'], ['sleeveL', 'seamL'], true),
    // the hood's neck: centre front to the neck's side (neckF), on to centre back (neckB)
    sew(['hoodR', 'neckF'], ['front', 'neckR'], true),
    sew(['hoodR', 'neckB'], ['back', 'neckR']),
    sew(['hoodL', 'neckF'], ['front', 'neckL']),
    sew(['hoodL', 'neckB'], ['back', 'neckL'], true),
    sew(['hoodL', 'crown'], ['hoodR', 'crown']),
  ],
};

const G = 9810;

export const bake: ClothBake = {
  name: 'hoodie',
  garment: HOODIE,
  h: 15,
  // the layers lie close (`self`), so they touch and do not look puffed; knit grips the chair's mesh, so the long side does not creep down
  params: { rate: 1500, thickness: 2, self: 8, stretch: 1e-7, bend: 2e-4, friction: [0.8, 0.6] },
  tile: 100,
  rim: 3.5,
  smooth: 3,
  ao: 60,
  phases: [
    // a short pull: the pieces start near their seams
    { label: 'sew', time: 1.5, gravity: 0, solid: CHAIR, sew: Infinity, keep: 0 },
    // let down onto the bar, slowly: it folds over it, a side falling each way
    { label: 'drop', time: 2.5, gravity: G, solid: CHAIR, sew: Infinity, keep: 0.005 },
    { label: 'hang', time: 2, gravity: G, solid: CHAIR, sew: Infinity, keep: 0.05 },
    { label: 'settle', time: 1, gravity: G, solid: CHAIR, sew: Infinity, keep: 0.01 },
  ],
};
