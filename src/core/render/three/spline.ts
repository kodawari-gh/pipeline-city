import { CatmullRomCurve3, Vector3 } from 'three';
import { must } from '../must';
import { num } from './cloth/num';

/** The curve's point `i`. */
const point = (pts: readonly Vector3[], i: number): Vector3 => must(pts[i], 'curve point');

/** The four coefficients of one axis of a piece (x, y or z), written to `c` from `o`: three's `CubicPoly.initNonuniformCatmullRom`, step for step. */
function axis(
  { c, o }: { c: Float64Array; o: number },
  [x0, x1, x2, x3]: readonly [number, number, number, number],
  [dt0, dt1, dt2]: readonly [number, number, number],
): void {
  let t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
  let t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;
  t1 *= dt1;
  t2 *= dt1;
  c[o] = x1;
  c[o + 1] = t1;
  c[o + 2] = -3 * x1 + 3 * x2 - 2 * t1 - t2;
  c[o + 3] = 2 * x1 - 2 * x2 + t1 + t2;
}

/** The coefficients of the piece between points `at` and `at + 1` of an open centripetal curve: x in 0..3, y in 4..7, z in 8..11. */
function piece(pts: readonly Vector3[], at: number): Float64Array {
  const l = pts.length,
    p1 = point(pts, at),
    p2 = point(pts, at + 1);
  const p0 = at > 0 ? point(pts, at - 1) : new Vector3().subVectors(point(pts, 0), point(pts, 1)).add(point(pts, 0));
  const p3 =
    at + 2 < l
      ? point(pts, at + 2)
      : new Vector3().subVectors(point(pts, l - 1), point(pts, l - 2)).add(point(pts, l - 1));
  let dt0 = p0.distanceToSquared(p1) ** 0.25,
    dt1 = p1.distanceToSquared(p2) ** 0.25,
    dt2 = p2.distanceToSquared(p3) ** 0.25;
  if (dt1 < 1e-4) {
    dt1 = 1; // (repeated points, as three does)
  }
  if (dt0 < 1e-4) {
    dt0 = dt1;
  }
  if (dt2 < 1e-4) {
    dt2 = dt1;
  }
  const c = new Float64Array(12);
  const dt = [dt0, dt1, dt2] as const;
  axis({ c, o: 0 }, [p0.x, p1.x, p2.x, p3.x], dt);
  axis({ c, o: 4 }, [p0.y, p1.y, p2.y, p3.y], dt);
  axis({ c, o: 8 }, [p0.z, p1.z, p2.z, p3.z], dt);
  return c;
}

/**
 * An open centripetal Catmull-Rom curve through `points` that gives the same numbers as three's `CatmullRomCurve3` for less. Three works the
 * four coefficients of a piece out again at every `getPoint` (three `Math.pow`, three divisions' worth of set-up), and a tube asks for 200
 * points of it for the length table of each limb alone (`getLengths`). This one works each piece out once. The points must not move after the
 * first `getPoint`. A `t` outside 0..1, or a curve of one point, goes to three.
 */
export class Spline extends CatmullRomCurve3 {
  private readonly coef: (Float64Array | undefined)[] = [];

  constructor(points: Vector3[]) {
    super(points, false, 'centripetal');
  }

  override getPoint(t: number, target: Vector3 = new Vector3()): Vector3 {
    const pts = this.points,
      l = pts.length,
      p = (l - 1) * t;
    let at = Math.floor(p),
      w = p - at;
    if (w === 0 && at === l - 1) {
      at = l - 2;
      w = 1;
    }
    if (!(at >= 0 && at < l - 1)) {
      return super.getPoint(t, target);
    }
    const c = this.coef[at] ?? piece(pts, at),
      w2 = w * w,
      w3 = w2 * w;
    this.coef[at] = c;
    return target.set(
      num(c, 0) + num(c, 1) * w + num(c, 2) * w2 + num(c, 3) * w3,
      num(c, 4) + num(c, 5) * w + num(c, 6) * w2 + num(c, 7) * w3,
      num(c, 8) + num(c, 9) * w + num(c, 10) * w2 + num(c, 11) * w3,
    );
  }
}
