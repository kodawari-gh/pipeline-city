import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  clampView,
  distanceOf,
  eyeOf,
  fitHeight,
  fitRect,
  heightAt,
  lowerInBand,
  orbitBy,
  panBy,
  retarget,
  settled,
  stepView,
  zoomAt,
  zoomAbout,
  zoomOn,
} from './camera';
import type * as cameraTypes from './camera';
import { keepInside, keepWhole, reach, sight } from './sight';
import { turnReach } from './turnreach';

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

/** A point in the world. */
interface Point {
  x: number;
  y: number;
  z: number;
}
/** The screen point of a world point, on a screen 1 tall (y up, -0.5 to 0.5 at the target's distance), for a view looking down -z. */
const onScreen = (v: cameraTypes.OrbitView, p: Point) => {
  const e = eyeOf(v),
    s = (e.z - p.z) * 2 * Math.tan((v.fov * Math.PI) / 360);
  return { x: (p.x - e.x) / s, y: (p.y - e.y) / s };
};
const dot = (a: number[], b: number[]) => must(a[0]) * must(b[0]) + must(a[1]) * must(b[1]) + must(a[2]) * must(b[2]);
/** The screen point of a world point, on a screen 1 tall at the target's distance (y up), and its depth along the line of sight. */
const seen = (v: cameraTypes.OrbitView, p: Point) => {
  const e = eyeOf(v),
    c = Math.cos(v.pitch),
    tan = 2 * Math.tan((v.fov * Math.PI) / 360);
  const d = [p.x - e.x, p.y - e.y, p.z - e.z];
  const f = [-Math.sin(v.yaw) * c, -Math.sin(v.pitch), -Math.cos(v.yaw) * c],
    r = [Math.cos(v.yaw), 0, -Math.sin(v.yaw)];
  const u = [-Math.sin(v.pitch) * Math.sin(v.yaw), Math.cos(v.pitch), -Math.sin(v.pitch) * Math.cos(v.yaw)];
  const depth = dot(d, f);
  return { x: dot(d, r) / (depth * tan), y: dot(d, u) / (depth * tan), depth };
};
/** Whether the view's eye is within `gap` of the block `b`. */
const eyeNear = (v: cameraTypes.OrbitView, b: cameraTypes.Room, gap: number) => {
  const e = eyeOf(v);
  return (
    e.x > b.x0 - gap && e.x < b.x1 + gap && e.y > b.y0 - gap && e.y < b.y1 + gap && e.z > b.z0 - gap && e.z < b.z1 + gap
  );
};
/** The fit a turn is checked with: kept in the room `r` and out of its blocks, restoring the height. */
const fit =
  (r: cameraTypes.Room, blocks: cameraTypes.Room[] = []) =>
  (v: cameraTypes.OrbitView) =>
    keepInside(v, r, { restore: true, blocks });
/** Where a point is on a screen 900 px tall (px from the top), for a view looking straight on: its target is at the middle. */
const screenY = (v: cameraTypes.OrbitView, y: number) => 450 - (y - v.y) / (v.height / 900);

const V: cameraTypes.OrbitView = { x: 100, y: 200, z: 300, yaw: 0, pitch: 0, height: 1000, fov: 30 };

describe('3D camera', () => {
  it('keeps the shown height when the fov changes (a dolly zoom)', () => {
    const near = distanceOf({ height: 1000, fov: 40 }),
      far = distanceOf({ height: 1000, fov: 8 });
    expect(far).toBeGreaterThan(near * 4);
    expect(2 * far * Math.tan((8 * Math.PI) / 360)).toBeCloseTo(1000);
  });

  it('looks at the target from the front at yaw and pitch zero', () => {
    const e = eyeOf(V);
    expect(e.x).toBeCloseTo(100);
    expect(e.y).toBeCloseTo(200);
    expect(e.z).toBeCloseTo(300 + distanceOf(V));
  });

  it('fits by the tighter of width and height', () => {
    expect(fitHeight({ w: 1000, h: 100 }, 2, 1)).toBe(500);
    expect(fitHeight({ w: 100, h: 1000 }, 2, 1)).toBe(1000);
  });

  it('maps a layout rect (y down) to a world target (y up)', () => {
    const v = fitRect({ x: 0, y: 100, w: 200, h: 100 }, 50, { aspect: 2, from: V, margin: 1 });
    expect([v.x, v.y, v.z]).toStrictEqual([100, -150, 50]);
  });

  it('clamps the angles and the zoom', () => {
    expect(clampView({ ...V, yaw: 9, pitch: 9, height: 1 })).toMatchObject({
      yaw: LIMITS.yaw,
      pitch: LIMITS.pitchMax,
      height: LIMITS.heightMin,
    });
    expect(orbitBy(V, -9, -9)).toMatchObject({ yaw: -LIMITS.yaw, pitch: LIMITS.pitchMin });
  });

  it('zooms toward the pointer: the point under it stays there', () => {
    const aspect = 2,
      nx = 0.5,
      ny = -0.25,
      z = zoomAt(V, 0.5, { nx, ny, aspect });
    expect(z.height).toBe(500);
    // the world point under the pointer, before and after
    expect(V.x + nx * (V.height / 2) * aspect).toBeCloseTo(z.x + nx * (z.height / 2) * aspect);
    expect(V.y + ny * (V.height / 2)).toBeCloseTo(z.y + ny * (z.height / 2));
  });

  it('pans along the screen axes when the camera is turned', () => {
    const p = panBy({ ...V, yaw: Math.PI / 2 }, 10, 0);
    expect(p.x).toBeCloseTo(V.x);
    expect(p.z).toBeCloseTo(V.z - 10);
  });

  describe('the target on the surface the player looks at', () => {
    // the screen point of a world point, on a screen 1 tall (y up, -0.5 to 0.5 at the target's distance): `onScreen`

    it('reads the height a view shows on any plane, whatever its target', () => {
      expect(heightAt(V, V.z)).toBeCloseTo(V.height);
      // a plane further back shows more
      expect(heightAt(V, V.z - 500)).toBeCloseTo(V.height + 500 * 2 * Math.tan((V.fov * Math.PI) / 360));
      const turned = { ...V, yaw: 0.3, pitch: 0.2 };
      expect(heightAt(retarget(turned, -400), 1000)).toBeCloseTo(heightAt(turned, 1000));
    });

    it('slides the target onto a plane and keeps the picture', () => {
      for (const v of [V, { ...V, yaw: 0.4, pitch: 0.25 }]) {
        const r = retarget(v, -2000),
          a = eyeOf(v),
          b = eyeOf(r);
        expect(r.z).toBeCloseTo(-2000);
        expect([b.x, b.y, b.z].map((n, i) => n - must([a.x, a.y, a.z][i])).every((d) => Math.abs(d) < 1e-6)).toBe(true);
      }
    });

    it('zooms on the surface under the pointer: it stays there, and each notch takes the same share of the way', () => {
      // the target floats 2500 in front of the surface the pointer is on (the overview's, over the board)
      const v = { ...V, x: 0, y: 0, z: 5000, height: 4000, fov: 26 },
        p = { x: 300, y: -150, z: 2500 };
      let z = v;
      const gap = [heightAt(z, p.z)];
      for (let i = 0; i < 20; i++) {
        z = zoomOn(z, p, 0.8);
        gap.push(heightAt(z, p.z));
      }
      const a = onScreen(v, p),
        b = onScreen(z, p);
      expect(b.x).toBeCloseTo(a.x, 6);
      expect(b.y).toBeCloseTo(a.y, 6);
      expect(z.z).toBeCloseTo(p.z);
      for (let i = 1; i < 18; i++) {
        expect(must(gap[i]) / must(gap[i - 1])).toBeCloseTo(0.8);
      }
      // the closest look is reached at the surface, not short of it
      for (let i = 0; i < 60; i++) {
        z = zoomOn(z, p, 0.8);
      }
      expect(heightAt(z, p.z)).toBeCloseTo(LIMITS.heightMin);
    });
  });

  describe('a view that turns all the way round', () => {
    // the screen point of a world point, on a screen 1 tall at the target's distance (y up), and its depth along the line of sight: `seen`
    const LIM = { min: 5, max: 400 },
      W: cameraTypes.OrbitView = { x: 10, y: 20, z: 30, yaw: 0, pitch: 0.4, height: 100, fov: 28 },
      P = { x: 18, y: 31, z: 22 };

    it('keeps the point under the pointer where it is, from any side', () => {
      for (const yaw of [0, 0.9, 2.2, -3, 4.5]) {
        const v = { ...W, yaw },
          z = zoomAbout(v, P, { k: 0.5, lim: LIM }),
          a = seen(v, P),
          b = seen(z, P);
        expect(b.x).toBeCloseTo(a.x, 6);
        expect(b.y).toBeCloseTo(a.y, 6);
        expect(b.depth).toBeCloseTo(a.depth / 2, 6);
        expect(z.height).toBeCloseTo(a.depth * 2 * Math.tan((W.fov * Math.PI) / 360) * 0.5, 6);
      }
    });

    it('brings the target onto the plane through the point that faces the eye', () => {
      const z = zoomAbout({ ...W, yaw: 1.7 }, P, { k: 0.6, lim: LIM });
      expect(seen(z, { x: z.x, y: z.y, z: z.z }).depth).toBeCloseTo(seen(z, P).depth, 6);
    });

    it('never goes against the way asked, whatever side of the surface the limit lies', () => {
      // the target sits at the closest height; a point in front of its plane is closer than the limit: a zoom in holds, it does not back off
      const near = zoomAbout({ ...W, height: LIM.min }, { x: W.x, y: W.y, z: W.z + 10 }, { k: 0.8, lim: LIM });
      expect(near.height).toBeLessThanOrEqual(LIM.min + 1e-9);
      // and a point behind the target's plane, at the widest height: a zoom out holds, it does not close in
      const far = zoomAbout(
        { ...W, yaw: 0, pitch: 0, height: LIM.max },
        { x: W.x, y: W.y, z: W.z - 50 },
        { k: 1.25, lim: LIM },
      );
      expect(far.height).toBeGreaterThanOrEqual(LIM.max - 1e-9);
      // (the same for the board's camera)
      const board = { ...V, height: LIMITS.heightMin },
        front = zoomOn(board, { x: board.x, y: board.y, z: board.z + 40 }, 0.8);
      expect(front.height).toBeLessThanOrEqual(LIMITS.heightMin + 1e-9);
    });

    it('stops at its limits, at the surface under the pointer', () => {
      let z = { ...W, yaw: 2.6 };
      for (let i = 0; i < 80; i++) {
        z = zoomAbout(z, P, { k: 0.8, lim: LIM });
      }
      expect(seen(z, P).depth * 2 * Math.tan((W.fov * Math.PI) / 360)).toBeCloseTo(LIM.min, 6);
      for (let i = 0; i < 80; i++) {
        z = zoomAbout(z, P, { k: 1.25, lim: LIM });
      }
      expect(z.height).toBeCloseTo(LIM.max, 6);
    });
  });

  describe('kept inside a room', () => {
    const R: cameraTypes.Room = { x0: -5000, x1: 5000, y0: -2000, y1: 3000, z0: 500, z1: 8000 };
    const inside = (v: cameraTypes.OrbitView) => {
      const e = eyeOf(v);
      return e.x >= R.x0 - 1e-6 && e.x <= R.x1 + 1e-6 && e.y >= R.y0 - 1e-6 && e.y <= R.y1 + 1e-6 && e.z <= R.z1 + 1e-6;
    };

    it('leaves a view that fits as it is', () => {
      const v = { ...V, x: 0, y: 0, z: 1000, height: 1000, fov: 26 };
      expect(keepInside(v, R, { restore: true })).toStrictEqual(v);
    });

    it('widens a room view to keep its height, then shrinks the height', () => {
      const wide = keepInside({ ...V, x: 0, y: 0, z: 1000, height: 5000, fov: 26 }, R, { restore: true });
      expect(wide.height).toBeCloseTo(5000);
      expect(wide.fov).toBeGreaterThan(26);
      expect(inside(wide)).toBe(true);
      const huge = keepInside({ ...V, x: 0, y: 0, z: 1000, height: 30_000, fov: 26 }, R, { restore: true });
      expect(huge.fov).toBeCloseTo(40);
      expect(huge.height).toBeLessThan(30_000);
      expect(inside(huge)).toBe(true);
    });

    it('never widens a narrow (board) view', () => {
      const v = keepInside({ ...V, x: 0, y: 0, z: 1000, height: 5000, fov: 14 }, R, { restore: true });
      expect(v.fov).toBe(14);
      expect(inside(v)).toBe(true);
    });

    it('narrows a widened goal again once there is room, but not an eased view', () => {
      const v = { ...V, x: 0, y: 0, z: 1000, height: 1000, fov: 38 };
      expect(keepInside(v, R, { restore: true }).fov).toBe(26);
      expect(keepInside(v, R).fov).toBe(38);
    });

    it('holds the eye off the side walls when it orbits, and the target in the room', () => {
      const v = keepInside({ ...V, x: 4000, y: 0, z: 1000, yaw: 1.1, height: 4000, fov: 26 }, R, { restore: true });
      expect(inside(v)).toBe(true);
      const out = keepInside({ ...V, x: 90_000, y: -9000, z: -400, height: 500, fov: 26 }, R, { targetZ0: -1000 });
      expect([out.x, out.y, out.z]).toStrictEqual([5000, -2000, -400]);
    });

    it('measures the reach along the line of sight', () => {
      expect(reach({ ...V, x: 0, y: 0, z: 1000 }, R)).toBeCloseTo(7000);
      expect(reach({ ...V, x: 0, y: 0, z: 1000, yaw: Math.PI / 2 }, R)).toBeCloseTo(5000);
    });
  });

  describe('kept out of the furniture', () => {
    const R: cameraTypes.Room = { x0: -50_000, x1: 50_000, y0: -20_000, y1: 20_000, z0: 0, z1: 60_000 };
    // a cupboard in front of the target, between it and the eye
    const B: cameraTypes.Room = { x0: -2000, x1: 2000, y0: -20_000, y1: 0, z0: 10_000, z1: 14_000 };

    it('stops the eye short of a block on its line of sight', () => {
      const v = { ...V, x: 0, y: -5000, z: 2000, height: 20_000, fov: 26 };
      const t = reach(v, R, { blocks: [B] });
      expect(t).toBeLessThan(8000);
      expect(t).toBeGreaterThan(7000);
      const k = keepInside(v, R, { blocks: [B], restore: true });
      expect(eyeNear(k, B, 149)).toBe(false);
      expect(distanceOf(k)).toBeLessThanOrEqual(t + 1e-6);
    });

    it('lets the eye pass over a block it clears, with room for the near plane', () => {
      const v = { ...V, x: 0, y: 2000, z: 2000, pitch: 0.2, height: 8000, fov: 26 };
      expect(reach(v, R, { blocks: [B] })).toBeCloseTo(reach(v, R));
      // a line of sight that grazes the top: the near plane's lower edge would come down to it
      const graze = { ...v, y: 200, pitch: 0 };
      expect(reach(graze, R, { blocks: [B] })).toBeLessThan(reach(graze, R));
    });

    it('lets the eye off a block the target is at, but not into it', () => {
      // the target on the cupboard's top, the eye above it
      const top = { ...V, x: 0, y: 0, z: 12_000, pitch: 0.4, height: 8000, fov: 26 };
      expect(sight(top, R, { blocks: [B] })).toStrictEqual([0, reach(top, R)]);
      // the target just this side of it, or in it: the eye that would go into it goes on through and out of the far side, a close look
      // backs out
      for (const z of [9950, 12_000]) {
        const at = { ...V, x: 0, y: -5000, z, height: 1000, fov: 26 },
          [n, f] = sight(at, R, { blocks: [B] });
        expect(f).toBeCloseTo(reach(at, R));
        expect(n).toBeGreaterThan(14_150 - z);
        expect(n).toBeLessThan(14_150 - z + 400);
        const k = keepInside(at, R, { blocks: [B] });
        expect(eyeNear(k, B, 149)).toBe(false);
        expect(eyeOf(k).z).toBeGreaterThan(B.z1);
        // a view from far off is left as it is
        expect(keepInside({ ...at, height: 8000 }, R, { blocks: [B] }).height).toBe(8000);
      }
      // where the room ends first, it stops short of the face (from inside: it backs out to the wall)
      const short = { ...R, z1: 13_000 },
        back = { ...V, x: 0, y: -5000, z: 9950, height: 8000, fov: 26 };
      expect(sight(back, short, { blocks: [B] })).toStrictEqual([0, expect.closeTo(50)]);
      expect(sight({ ...back, z: 12_000 }, short, { blocks: [B] })).toStrictEqual([1000, 1000]);
    });

    describe('a turn that the room stops', () => {
      const walled: cameraTypes.Room = { x0: -5000, x1: 5000, y0: -2000, y1: 3000, z0: 500, z1: 8000 };

      it('goes all the way when the room leaves the eye its place', () => {
        const base = { ...V, x: 0, y: 0, z: 4000, height: 1000, fov: 26 };
        const got = turnReach(base, { from: { yaw: 0, pitch: 0 }, to: { yaw: 0.5, pitch: 0.3 } }, { fit: fit(walled) });
        expect(got).toStrictEqual({ yaw: 0.5, pitch: 0.3 });
      });

      it('stops at a wall the target is at, not shrinking the view into it', () => {
        // the target 500 east of the west wall: a turn that puts the eye west of the wall would shrink the view to nothing
        const base = { ...V, x: -4500, y: 0, z: 4000, height: 1000, fov: 26 },
          f = fit(walled),
          ref = f(base).height;
        const got = turnReach(base, { from: { yaw: 0, pitch: 0 }, to: { yaw: -1, pitch: 0 } }, { fit: f, ref });
        expect(got.yaw).toBeGreaterThan(-0.6);
        expect(got.yaw).toBeLessThan(-0.2);
        const k = f({ ...base, ...got });
        expect(k.height).toBeGreaterThan(ref * 0.79);
        expect(k.height).toBeLessThan(ref * 1.26);
        // the other way is free
        const free = turnReach(base, { from: { yaw: 0, pitch: 0 }, to: { yaw: 1, pitch: 0 } }, { fit: f, ref });
        expect(free.yaw).toBe(1);
      });

      it('slides along the stop: the pitch goes on when the yaw cannot', () => {
        const base = { ...V, x: -4500, y: 0, z: 4000, height: 1000, fov: 26 },
          f = fit(walled),
          ref = f(base).height;
        const stop = turnReach(base, { from: { yaw: 0, pitch: 0 }, to: { yaw: -1, pitch: 0 } }, { fit: f, ref });
        const got = turnReach(base, { from: stop, to: { yaw: stop.yaw - 0.5, pitch: 0.4 } }, { fit: f, ref });
        expect(got.pitch).toBeGreaterThan(0.2);
        expect(got.yaw).toBeGreaterThan(stop.yaw - 0.05);
      });

      it('never puts the eye on the far side of a block', () => {
        const wide: cameraTypes.Room = { x0: -50_000, x1: 50_000, y0: -20_000, y1: 20_000, z0: 0, z1: 60_000 };
        // the target on the near face of the cupboard, looked at from the south: a turn through the cupboard would throw the eye to its north
        const base = { ...V, x: 0, y: -5000, z: 9950, height: 1000, fov: 26 },
          f = fit(wide, [B]),
          ref = f(base).height;
        for (const yaw of [-1.1, -0.5, 0.5, 1.1]) {
          const got = turnReach(base, { from: { yaw: 0, pitch: 0 }, to: { yaw, pitch: 0 } }, { fit: f, ref }),
            k = f({ ...base, ...got });
          expect(k.height).toBeGreaterThan(ref * 0.79);
          expect(k.height).toBeLessThan(ref * 1.26);
        }
      });
    });

    it('sizes the near plane for a wide room view', () => {
      // beside a tall block, looking along its face: the wider the fov, the sooner its near plane would reach the face
      const tall: cameraTypes.Room = { ...B, y1: 20_000 },
        v = { ...V, x: 2400, y: 0, z: 2000, height: 8000, fov: 26 };
      expect(reach(v, R, { blocks: [tall], fov: 40 })).toBeLessThan(reach(v, R, { blocks: [tall], fov: 26 }));
    });

    describe('a view placed by fitting', () => {
      // a desk top over the target's line of sight, the eye above it: a target a little under the slab leaves the eye a few thousand units, then the slab
      const slab: cameraTypes.Room = { x0: -20_000, x1: 10_000, y0: -360, y1: 0, z0: 0, z1: 12_000 };
      const opts = { blocks: [slab], restore: true };
      const under = { ...V, x: -10_000, y: -800, z: 5000, yaw: 0, pitch: 0.09, fov: 40, height: 44_000 };
      const room = keepInside(under, R, { restore: true }).height;

      it('slides the target the least, along y only, where keepInside shrinks the view to a sliver', () => {
        expect(keepInside(under, R, opts).height, 'the premise: this target is in the slab shadow').toBeLessThan(
          room * 0.2,
        );
        const k = keepWhole(under, R, opts);
        expect(k.height).toBeGreaterThan(room * 0.6);
        expect(Math.abs(k.y - under.y)).toBeLessThan(800);
        expect([k.x, k.z, k.yaw, k.pitch]).toStrictEqual([under.x, under.z, under.yaw, under.pitch]);
      });

      it('slides toward the y a flight goes to, so a view on its way is not held back above the block', () => {
        // the slab's shadow reaches from 250 above the target to 450 below it: the shortest slide is up, a flight that goes down crosses it
        const shortest = keepWhole(under, R, opts),
          down = keepWhole(under, R, { ...opts, toward: -5000 }),
          up = keepWhole(under, R, { ...opts, toward: 5000 });
        expect(shortest.y).toBeGreaterThan(under.y);
        expect(down.y).toBeLessThan(under.y - 400);
        expect(up.y).toBeGreaterThan(under.y);
        for (const k of [shortest, down, up]) {
          expect(k.height).toBeGreaterThan(room * 0.6);
        }
      });

      it('leaves a view that keeps its height as keepInside has it', () => {
        const clear = { ...under, y: 2000 };
        expect(keepWhole(clear, R, opts)).toStrictEqual(keepInside(clear, R, opts));
        expect(keepWhole(under, R, { restore: true })).toStrictEqual(keepInside(under, R, { restore: true }));
      });

      it('keeps its height from any target height, the floor to the ceiling', () => {
        for (let y = -4000; y <= 4000; y += 50) {
          const v = { ...under, y };
          expect(keepWhole(v, R, opts).height, `the target at y ${y}`).toBeGreaterThan(room * 0.6);
        }
      });

      it('gives up on a room that is all block', () => {
        const all: cameraTypes.Room = { ...R, x0: -60_000, x1: 60_000, y0: -30_000, y1: 30_000 };
        expect(keepWhole(under, R, { blocks: [all], restore: true })).toStrictEqual(
          keepInside(under, R, { blocks: [all], restore: true }),
        );
      });
    });
  });

  describe('a small target low in the band the HUD leaves', () => {
    // a screen 900 px tall, the view 9000 units high: 10 units a pixel; the target (a key and its port) is the point at y 100
    const view = { ...V, height: 9000 },
      keyY = 100;
    // where a point is on the screen (px from the top), for a view looking straight on: its target is at the middle (`screenY`)
    // the view `inFree` gives: the key in the middle of the band the insets leave
    const framed = (inset: { top: number; bottom: number }): cameraTypes.OrbitView => ({
      ...view,
      y: keyY - (450 - (inset.top + 900 - inset.bottom) / 2) * 10,
    });

    it('goes to the middle of the screen when the band reaches it, not to the middle of the band', () => {
      const inset = { top: 55, bottom: 340 }; // the card takes the bottom third: the band is 55 to 560, its middle 307
      expect(screenY(framed(inset), keyY)).toBeCloseTo(307.5, 5);
      const lowered = lowerInBand(framed(inset), inset, { screen: 900, h: 400 });
      expect(screenY(lowered, keyY)).toBeCloseTo(450, 5);
    });

    it('stays at the lowest the band allows when the band ends above the middle', () => {
      const inset = { top: 55, bottom: 600 }; // the band is 55 to 300
      // the target's bottom edge (half its height plus the margin) rests on the band's bottom edge
      const lowered = lowerInBand(framed(inset), inset, { screen: 900, h: 400 });
      expect(screenY(lowered, keyY)).toBeCloseTo(300 - (400 / 10 / 2 + 24), 5);
    });

    it('does not move a view the HUD leaves alone', () => {
      const inset = { top: 0, bottom: 0 };
      expect(lowerInBand(framed(inset), inset, { screen: 900, h: 400 })).toStrictEqual(framed(inset));
    });

    it('rests a target taller than the band on the band bottom', () => {
      const inset = { top: 55, bottom: 600 },
        half = 6000 / 10 / 2 + 24; // 600 px tall: no band holds it
      const lowered = lowerInBand(framed(inset), inset, { screen: 900, h: 6000 });
      expect(screenY(lowered, keyY) + half).toBeCloseTo(300, 5);
    });
  });

  it('eases to the goal, the same way at any frame rate', () => {
    const goal = { ...V, x: 500, height: 4000, fov: 8 };
    let a = V,
      b = V;
    for (let i = 0; i < 60; i++) {
      a = stepView(a, goal, 1 / 60);
    }
    for (let i = 0; i < 20; i++) {
      b = stepView(b, goal, 1 / 20);
    }
    expect(a.x).toBeCloseTo(b.x, 3);
    expect(a.height).toBeCloseTo(b.height, 2);
    expect(a.x).toBeGreaterThan(495);
  });

  it('calls a view settled once the ease has as good as ended', () => {
    const goal = { ...V, x: 500, height: 4000 };
    let a = V;
    expect(settled(a, goal)).toBe(false);
    for (let i = 0; i < 60; i++) {
      a = stepView(a, goal, 1 / 60);
    }
    expect(settled(a, goal)).toBe(false);
    for (let i = 0; i < 120; i++) {
      a = stepView(a, goal, 1 / 60);
    }
    expect(settled(a, goal)).toBe(true);
  });
});
