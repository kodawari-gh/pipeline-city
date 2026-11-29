import { describe, expect, it } from 'vitest';
import {
  cordShape,
  discShape,
  fieldShape,
  lazyShape,
  movedShape,
  pick,
  pickReach,
  rectShape,
  rectsShape,
  SHAPE_PAD,
} from './shape';
import type * as shapeTypes from './shape';

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

/** RGBA pixels (w by h) with alpha 255 where `on(x, y)` says so. */
const pixels = (w: number, h: number, on: (x: number, y: number) => boolean) => {
  const p = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (on(x, y)) {
        p[(y * w + x) * 4 + 3] = 255;
      }
    }
  }
  return p;
};
/** RGBA pixels (w by h) whose alpha is `alphaAt(x)` in every row. */
const columns = (w: number, h: number, alphaAt: (x: number) => number) => {
  const p = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      p[(y * w + x) * 4 + 3] = alphaAt(x);
    }
  }
  return p;
};
/** An edge at x = 105.3 at 10 world units a pixel: solid left of column 10, which is 53 percent covered, and clear after. */
const edgeAlpha = (x: number) => {
  if (x < 10) {
    return 255;
  }
  return x === 10 ? 135 : 0;
};
/** A solid left half, and a faint soft shadow right of it. */
const shadowAlpha = (x: number) => (x < 10 ? 255 : 30);
/** An L of cells (in a 40 by 40 frame): an upright and its foot. */
const lCells = (x: number, y: number) =>
  (x >= 5 && x < 10 && y >= 5 && y < 35) || (x >= 5 && x < 30 && y >= 30 && y < 35);
/** A thin stroke across a 60 by 60 frame. */
const strokeCells = (x: number, y: number) => y >= 28 && y < 31 && x > 5 && x < 55;
/** A block filling most of a 60 by 60 frame. */
const blockCells = (x: number, y: number) => x >= 5 && x < 55 && y >= 5 && y < 55;
/** A square with a one-cell hole, and a one-cell dot apart from it. */
const speckCells = (x: number, y: number) =>
  (x >= 10 && x < 40 && y >= 10 && y < 40 && !(x === 25 && y === 25)) || (x === 50 && y === 50);
/** Whether a ring point is clear of the top and bottom of a 300 high frame. */
const midHeight = ([, y]: readonly number[]) => must(y) > 60 && must(y) < 240;
/** A disc of radius `r` world units centred on (cx, cy), read at `cell` world units a pixel over a frame that starts at the origin. */
const disc = (cx: number, cy: number, r: number): shapeTypes.Shape => {
  const cell = 10,
    size = 40;
  const f = must(
    fieldShape(
      {
        rgba: pixels(size, size, (x, y) => Math.hypot((x + 0.5) * cell - cx, (y + 0.5) * cell - cy) <= r),
        w: size,
        h: size,
      },
      { x: 0, y: 0, w: size * cell, h: size * cell },
    ),
  );
  expect(f).not.toBeNull();
  return f;
};

describe('rectangles and discs', () => {
  it('a rectangle is 0 inside and the straight or corner distance outside', () => {
    const s = rectShape({ x: 0, y: 0, w: 100, h: 50 });
    expect(s.dist(50, 25)).toBe(0);
    expect(s.dist(130, 25)).toBe(30);
    expect(s.dist(103, 54)).toBe(5);
    expect(s.outline(10)).toBeNull();
  });
  it('a union of rectangles is the nearest of them', () => {
    const s = rectsShape([
      { x: 0, y: 0, w: 10, h: 100 },
      { x: 0, y: 90, w: 200, h: 10 },
    ]);
    expect(s.dist(5, 50)).toBe(0);
    expect(s.dist(100, 95)).toBe(0);
    expect(s.dist(100, 50)).toBe(40);
    expect(s.bounds).toStrictEqual({ x: 0, y: 0, w: 200, h: 100 });
  });
  it('a disc is a distance from its rim, and its ring is a circle of the grown radius', () => {
    const s = discShape(100, 100, 40);
    expect(s.dist(100, 100)).toBe(0);
    expect(s.dist(160, 100)).toBeCloseTo(20, 9);
    for (const [x, y] of must(must(s.outline(10))[0])) {
      expect(Math.hypot(x - 100, y - 100)).toBeCloseTo(50, 9);
    }
  });
  it('a shape drawn small and scaled into place answers at the scaled size (the monitor)', () => {
    const s = movedShape(discShape(0, 0, 40), { dx: 500, dy: 200, k: 3 });
    expect(s.dist(500, 200)).toBe(0);
    expect(s.dist(500 + 120, 200)).toBe(0);
    expect(s.dist(500 + 150, 200)).toBeCloseTo(30, 9);
    expect(s.bounds).toStrictEqual({ x: 380, y: 80, w: 240, h: 240 });
    for (const [x, y] of must(must(s.outline(0))[0])) {
      expect(Math.hypot(x - 500, y - 200)).toBeCloseTo(120, 9);
    }
  });
  it('a moved shape answers at the new place', () => {
    const s = movedShape(discShape(0, 0, 40), { dx: 500, dy: 200 });
    expect(s.dist(500, 200)).toBe(0);
    expect(s.dist(560, 200)).toBeCloseTo(20, 9);
    expect(s.bounds).toStrictEqual({ x: 460, y: 160, w: 80, h: 80 });
    for (const [x, y] of must(must(s.outline(0))[0])) {
      expect(Math.hypot(x - 500, y - 200)).toBeCloseTo(40, 9);
    }
  });
});

describe('a silhouette read from pixels', () => {
  it('is 0 on the thing and about the real distance off it', () => {
    const s = disc(200, 200, 100);
    expect(s.dist(200, 200)).toBe(0);
    expect(s.dist(250, 200)).toBe(0);
    for (const d of [20, 60, 150]) {
      expect(s.dist(300 + d, 200)).toBeGreaterThan(d - 8);
      expect(s.dist(300 + d, 200)).toBeLessThan(d + 8);
      expect(s.dist(200, 300 + d)).toBeGreaterThan(d - 8);
      expect(s.dist(200 - (100 + d) / Math.SQRT2, 200 - (100 + d) / Math.SQRT2)).toBeGreaterThan(d - 12);
    }
  });
  it('knows its box', () => {
    const b = disc(200, 200, 100).bounds;
    expect(b.x).toBeGreaterThanOrEqual(100 - 10);
    expect(b.x + b.w).toBeLessThanOrEqual(300 + 10);
    expect(b.y).toBeGreaterThanOrEqual(100 - 10);
    expect(b.y + b.h).toBeLessThanOrEqual(300 + 10);
  });
  it('traces a closed ring at the asked distance round the edge', () => {
    const s = disc(200, 200, 100);
    for (const e of [0, 12, 40]) {
      const rings = must(s.outline(e));
      expect(rings).toHaveLength(1);
      for (const [x, y] of must(rings[0])) {
        expect(Math.abs(Math.hypot(x - 200, y - 200) - (100 + e))).toBeLessThan(8);
      }
      expect(must(rings[0]).length).toBeGreaterThan(12);
    }
    expect(s.outline(12)).toBe(s.outline(12)); // the same ring again is not worked out again
  });
  it('follows a shape that is not a box: an L leaves its inner corner out', () => {
    const cell = 10,
      size = 40;
    const s = must(fieldShape({ rgba: pixels(size, size, lCells), w: size, h: size }, { x: 0, y: 0, w: 400, h: 400 }));
    expect(s.dist(70, 150)).toBe(0); // the upright
    expect(s.dist(200, 330)).toBe(0); // the foot
    expect(s.dist(200, 150)).toBeGreaterThan(90); // the empty corner of the box round them: 100 from the upright
    expect(cell).toBe(10);
  });
  it('places an anti-aliased edge to a fraction of a cell, not a whole one', () => {
    // 10 world units a pixel; the edge runs at x = 105.3 (a pixel column that is 53 percent covered), the same for every row
    const w = 30,
      h = 30,
      p = columns(w, h, edgeAlpha);
    const s = must(fieldShape({ rgba: p, w, h }, { x: 0, y: 0, w: 300, h: 300 }, { threshold: 128 }));
    expect(s.dist(105, 150)).toBeLessThan(1.5);
    expect(s.dist(125, 150)).toBeGreaterThan(18);
    expect(s.dist(125, 150)).toBeLessThan(21.5);
    expect(s.dist(95, 150)).toBe(0);
    const ring = must(s.outline(0))
      .flat()
      .filter((pt) => midHeight(pt));
    for (const [x] of ring) {
      expect(Math.abs(x - 105.3)).toBeLessThan(2);
    }
  });
  it('knows about how thick a thing is, and drops specks and pinholes from its ring', () => {
    const w = 60,
      h = 60,
      cell = 10;
    const stroke = must(
      fieldShape({ rgba: pixels(w, h, strokeCells), w, h }, { x: 0, y: 0, w: w * cell, h: h * cell }),
    );
    expect(must(stroke.thickness)).toBeGreaterThan(18);
    expect(must(stroke.thickness)).toBeLessThan(45);
    const block = must(fieldShape({ rgba: pixels(w, h, blockCells), w, h }, { x: 0, y: 0, w: w * cell, h: h * cell }));
    expect(must(block.thickness)).toBeGreaterThan(must(stroke.thickness) * 3);
    const speck = must(fieldShape({ rgba: pixels(w, h, speckCells), w, h }, { x: 0, y: 0, w: w * cell, h: h * cell }));
    expect(must(speck.outline(0))).toHaveLength(1); // the body only: no ring for the one-cell dot or the one-cell hole
  });
  it('is null for nothing, and far away it is at least the margin', () => {
    expect(fieldShape({ rgba: pixels(8, 8, () => false), w: 8, h: 8 }, { x: 0, y: 0, w: 80, h: 80 })).toBeNull();
    const s = disc(200, 200, 100);
    expect(s.dist(5000, 200)).toBeGreaterThan(SHAPE_PAD);
  });
  it('ignores faint pixels: the soft shadow under a thing is not the thing', () => {
    const p = columns(20, 20, shadowAlpha);
    const s = must(fieldShape({ rgba: p, w: 20, h: 20 }, { x: 0, y: 0, w: 200, h: 200 }));
    expect(s.dist(50, 100)).toBe(0);
    expect(s.dist(150, 100)).toBeGreaterThan(30);
  });
});

describe('a shape built on first use', () => {
  it('is not built for a point far from it, and is once the point is near', () => {
    let built = 0;
    const s = lazyShape({ x: 0, y: 0, w: 100, h: 100 }, () => {
      built++;
      return rectShape({ x: 0, y: 0, w: 100, h: 100 });
    });
    expect(s.dist(10_000, 10_000)).toBeGreaterThan(SHAPE_PAD);
    expect(built).toBe(0);
    expect(s.dist(50, 50)).toBe(0);
    expect(s.dist(150, 50)).toBe(50);
    expect(built).toBe(1);
  });
});

describe('picking', () => {
  const big: shapeTypes.Pickable = { id: 'big', rect: { x: 0, y: 0, w: 4000, h: 4000 } };
  const tiny: shapeTypes.Pickable = { id: 'tiny', rect: { x: 1000, y: 1000, w: 100, h: 100 } };
  const back: shapeTypes.Pickable = { id: 'back', rect: { x: -5000, y: -5000, w: 20_000, h: 20_000 }, base: true };

  it('a hit on a target wins, the front one first', () => {
    expect(pick([tiny, big, back], { x: 3000, y: 3000, z: 0.1 })).toBe('big');
    expect(pick([tiny, big, back], { x: 1050, y: 1050, z: 0.1 })).toBe('tiny');
    expect(pick([big, tiny, back], { x: 1050, y: 1050, z: 0.1 })).toBe('big');
    const a: shapeTypes.Pickable = { id: 'a', rect: { x: 0, y: 0, w: 4000, h: 4000 } },
      c: shapeTypes.Pickable = { id: 'c', rect: { x: 100, y: 100, w: 3000, h: 3000 } };
    expect(pick([a, c, back], { x: 500, y: 500, z: 0.1 })).toBe('a');
    expect(pick([c, a, back], { x: 500, y: 500, z: 0.1 })).toBe('c');
  });
  it('a small target found from a little way off beats the target under the pointer that it sits on and in front of (a key beside the rack it hangs on)', () => {
    expect(pick([tiny, big], { x: 1170, y: 1050, z: 0.1 })).toBe('tiny'); // 70 units off: inside its reach (10 px wide, grown to 30: 100 units each side)
    expect(pick([tiny, big], { x: 1300, y: 1050, z: 0.1 })).toBe('big'); // 200 off: out of reach
    expect(pick([big, tiny], { x: 1170, y: 1050, z: 0.1 })).toBe('big'); // behind the large one: it does not come through
    const beside: shapeTypes.Pickable = { id: 'beside', rect: { x: 5000, y: 1000, w: 100, h: 100 } };
    expect(pick([beside, big, back], { x: 3500, y: 1050, z: 0.1 })).toBe('big'); // not on the large one: the large one answers
  });
  it('a small target the pointer is on beats a nearer-looking miss on another small one', () => {
    const a: shapeTypes.Pickable = { id: 'a', rect: { x: 0, y: 0, w: 100, h: 100 } },
      b: shapeTypes.Pickable = { id: 'b', rect: { x: 130, y: 0, w: 100, h: 100 } };
    expect(pick([a, b], { x: 140, y: 50, z: 0.1 })).toBe('b');
    expect(pick([a, b], { x: 90, y: 50, z: 0.1 })).toBe('a');
  });
  it('a small target is found from a little way off, and the more it shrinks on screen the more it is grown', () => {
    // 100 units wide is 10 px at this zoom: grown to 30 px, so 100 units on each side
    expect(pickReach(tiny, 0.1)).toBeCloseTo(100, 9);
    expect(pick([tiny, back], { x: 1170, y: 1050, z: 0.1 })).toBe('tiny'); // 70 units off
    expect(pick([tiny, back], { x: 1250, y: 1050, z: 0.1 })).toBe('back'); // 150 units off
    expect(pickReach(tiny, 0.1)).toBeGreaterThan(pickReach(tiny, 0.2));
    expect(pickReach(big, 0.1)).toBe(0);
  });
  it('is not found from beyond its reach', () => {
    expect(pick([tiny, back], { x: 1300, y: 1050, z: 0.1 })).toBe('back');
    expect(pick([tiny], { x: 1300, y: 1050, z: 0.1 })).toBeNull();
  });
  it('the nearest of two small targets within reach wins', () => {
    const a: shapeTypes.Pickable = { id: 'a', rect: { x: 0, y: 0, w: 100, h: 100 } },
      b: shapeTypes.Pickable = { id: 'b', rect: { x: 300, y: 0, w: 100, h: 100 } };
    expect(pick([a, b], { x: 160, y: 50, z: 0.1 })).toBe('a'); // 60 from a, 140 from b (out of its reach)
    expect(pick([a, b], { x: 240, y: 50, z: 0.1 })).toBe('b'); // 60 from b
    expect(pick([a, b], { x: 200, y: 50, z: 0.1 })).toBe('a'); // 100 from both: the front one
    expect(pick([b, a], { x: 200, y: 50, z: 0.1 })).toBe('b');
  });
  it('a near miss on a small target beats the backdrop it sits on, but being on the backdrop beats nothing', () => {
    expect(pick([tiny, back], { x: 1150, y: 1050, z: 0.1 })).toBe('tiny');
    expect(pick([tiny, back], { x: 900, y: -3000, z: 0.1 })).toBe('back');
  });
  it('skips what does not count now', () => {
    expect(pick([tiny, back], { x: 1050, y: 1050, z: 0.1 }, (h) => h.id === 'tiny')).toBe('back');
  });
  it('picks by silhouette: the empty corner of a lamp-shaped box is not the lamp', () => {
    const L = must(fieldShape({ rgba: pixels(40, 40, lCells), w: 40, h: 40 }, { x: 0, y: 0, w: 4000, h: 4000 }));
    const lamp: shapeTypes.Pickable = { id: 'lamp', rect: { x: 0, y: 0, w: 4000, h: 4000 }, shape: L };
    expect(pick([lamp, back], { x: 750, y: 1500, z: 0.1 })).toBe('lamp');
    expect(pick([lamp, back], { x: 2500, y: 1500, z: 0.1 })).toBe('back');
  });
});

describe('pathShape / cordShape', () => {
  it('is 0 on the cord, grows off it, and the ring runs round the cord and its plug', () => {
    const s = cordShape(
      [
        [0, 0],
        [1000, 0],
      ],
      100,
      { x: 1000, y: -150, w: 300, h: 300 },
    );
    expect(s.dist(500, 0)).toBe(0);
    expect(s.dist(500, 50)).toBe(0);
    expect(s.dist(500, 150)).toBeCloseTo(100, 0);
    expect(s.dist(1150, 0)).toBe(0);
    const ring = must(s.outline(20));
    expect(ring).toHaveLength(1);
    // every ring point sits about 20 off the silhouette
    for (const [x, y] of must(ring[0])) {
      expect(Math.abs(s.dist(x, y) - 20)).toBeLessThan(25);
    }
  });
});
