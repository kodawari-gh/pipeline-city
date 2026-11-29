import { describe, expect, it } from 'vitest';
import * as grid from './grid';
import * as solve from './solve';

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

/** Returns `value` when it is present, otherwise `fallback`. */
function or<T>(value: T, fallback: NonNullable<T>): NonNullable<T> {
  if (value === undefined || value === null) {
    return fallback;
  }
  return value;
}

const MIN: grid.V3 = [0, 0, 0],
  MAX: grid.V3 = [8000, 5000, 4000],
  Q = 2.1e11,
  R = 1400,
  KF = (2 * Math.PI * R) / 3;

const intake = (g: grid.AirGrid, at: grid.V3 = [8000, 2500, 2000]): solve.AirFanDef =>
  solve.wallFan(g, 'in', { wall: 1, centre: at, shape: { r: R }, into: true, q: Q, kf: KF });
const exhaust = (g: grid.AirGrid, at: grid.V3 = [0, 2500, 2000]): solve.AirFanDef =>
  solve.wallFan(g, 'out', { wall: 0, centre: at, shape: { r: R }, into: false, q: Q, kf: KF });

/** Total flux of the mixed field through the plane of cells at x index `i`, units cubed per second (positive toward +x). */
function fluxAcrossX(f: solve.AirField, i: number): number {
  const g = f.grid;
  let s = 0;
  for (let k = 0; k < g.n[2]; k++) {
    for (let j = 0; j < g.n[1]; j++) {
      const c = g.index(i, j, k);
      s += must(f.u[3 * c]) * must(g.open[0][c]) * g.h[1] * g.h[2];
    }
  }
  return s;
}

function solved(boxes: grid.AirBox[], mk: (g: grid.AirGrid) => solve.AirFanDef[], levels?: number[]): solve.AirField {
  const g = new grid.AirGrid(MIN, MAX, { boxes, cells: 6000 }),
    fans = mk(g),
    f = new solve.AirField(g, fans);
  expect(f.run(20_000)).toBe(true);
  for (const [i, _] of fans.entries()) {
    f.setLevel(i, or(levels?.[i], 1));
  }
  f.mix();
  return f;
}

function assert_carries_the_flow_of_an_intake_fan_on_one_wall_to(): void {
  const f = solved([], (g) => [intake(g), exhaust(g)]);
  const g = f.grid,
    mid = Math.floor(g.n[0] / 2),
    flux = fluxAcrossX(f, mid);
  // (it flows west: toward -x)
  expect(flux).toBeLessThan(0);
  // the intake's flow is its full flow less what the pressure took off (the stiffness): a fair share of it crosses the middle
  expect(Math.abs(flux)).toBeGreaterThan(0.5 * Q);
  expect(Math.abs(flux)).toBeLessThan(1.05 * Q);
  // the same flux crosses every plane between the fans: the air is conserved
  for (const i of [2, mid, g.n[0] - 3]) {
    expect(Math.abs(fluxAcrossX(f, i) - flux) / Math.abs(flux)).toBeLessThan(0.08);
  }
}

/** One intake fan and one exhaust fan on the grid. */
function pushPull(g: grid.AirGrid): solve.AirFanDef[] {
  return [intake(g), exhaust(g)];
}

function assert_is_linear_in_the_fans_half_the_speed_half_the_air(): void {
  const full = solved([], pushPull),
    half = solved([], pushPull, [0.5, 0.5]),
    i = Math.floor(full.grid.n[0] / 2);
  expect(fluxAcrossX(half, i) / fluxAcrossX(full, i)).toBeCloseTo(0.5, 2);
}

function assert_sends_the_air_through_the_gap_of_a_wall_across_th(): void {
  const wall: grid.AirBox = { id: 'wall', min: [3800, 0, 0], max: [4200, 5000, 4000], k: [0, 0, 0] };
  // a gap high on the wall: cut it into two boxes
  const gap = [
    { ...wall, id: 'low', max: [4200, 2000, 4000] as grid.V3 },
    { ...wall, id: 'high', min: [3800, 3200, 0] as grid.V3 },
  ];
  const f = solved(gap, (g) => [intake(g), exhaust(g)]),
    g = f.grid;
  const at = (x: number, y: number, z: number): number => must(f.u[3 * g.cellAt(x, y, z)]);
  // in the gap the air goes faster toward the west than in the open case away from the wall
  expect(at(4000, 2600, 2000)).toBeLessThan(0);
  expect(Math.abs(at(4000, 2600, 2000))).toBeGreaterThan(Math.abs(at(6500, 2600, 2000)));
  // inside the wall no air moves
  const cell = 3 * g.cellAt(4000, 1000, 2000);
  expect(Math.hypot(must(f.u[cell]), must(f.u[cell + 1]))).toBeLessThan(1);
}

function assert_keeps_every_speed_under_the_cap(): void {
  const f = solved([{ id: 'plate', min: [3800, 0, 0], max: [4200, 5000, 4000], k: [0.001, 0, 0] }], (g) => [
    intake(g),
    exhaust(g),
  ]);
  let top = 0;
  for (let c = 0; c < f.grid.cells; c++) {
    top = Math.max(top, Math.hypot(must(f.u[3 * c]), must(f.u[3 * c + 1]), must(f.u[3 * c + 2])));
  }
  expect(top).toBeLessThanOrEqual(solve.V_MAX * 1.0001);
}

describe('AirField', () => {
  it('carries the flow of an intake fan on one wall to an exhaust fan on the other', () => {
    expect.hasAssertions();
    assert_carries_the_flow_of_an_intake_fan_on_one_wall_to();
  });

  it('is linear in the fans: half the speed, half the air', () => {
    expect.hasAssertions();
    assert_is_linear_in_the_fans_half_the_speed_half_the_air();
  });

  it('sends the air through the gap of a wall across the case', () => {
    expect.hasAssertions();
    assert_sends_the_air_through_the_gap_of_a_wall_across_th();
  });

  it('draws the air in through a vent when a fan only blows out, and out when it only blows in', () => {
    const inOnly = solved([], (g) => {
      g.vent(0, [0, 2500, 2000], { r: 1500, open: 1 });
      return [intake(g)];
    });
    const outOnly = solved([], (g) => {
      g.vent(0, [0, 2500, 2000], { r: 1500, open: 1 });
      return [
        solve.wallFan(g, 'out', { wall: 1, centre: [8000, 2500, 2000], shape: { r: R }, into: false, q: Q, kf: KF }),
      ];
    });
    const i = Math.floor(inOnly.grid.n[0] / 2);
    expect(fluxAcrossX(inOnly, i)).toBeLessThan(0);
    // an exhaust at the east wall draws air in at the west vent: the flow goes east
    expect(fluxAcrossX(outOnly, i)).toBeGreaterThan(0);
  });

  it('runs an inner fan: the air goes through its plane and returns round it', () => {
    const f = solved([], (g) => [
        solve.innerFan(g, 'cooler', { at: [4000, 2500, 2000], axis: 0, dir: 1, shape: { r: 900 }, q: Q / 4 }),
      ]),
      g = f.grid;
    // on the fan's axis the air goes east, with the fan
    expect(must(f.u[3 * g.cellAt(4000, 2500, 2000)])).toBeGreaterThan(0);
    // far from the axis the air comes back west
    expect(must(f.u[3 * g.cellAt(4000, 4600, 2000)])).toBeLessThan(0);
  });

  it('runs an inner fan the other way when its direction is reversed', () => {
    const f = solved([], (g) => [
        solve.innerFan(g, 'cooler', { at: [4000, 2500, 2000], axis: 0, dir: -1, shape: { r: 900 }, q: Q / 4 }),
      ]),
      g = f.grid;
    expect(must(f.u[3 * g.cellAt(4000, 2500, 2000)])).toBeLessThan(0);
  });

  it('keeps every speed under the cap', () => {
    expect.hasAssertions();
    assert_keeps_every_speed_under_the_cap();
  });

  it('samples a point between cells and reads still air in a wall', () => {
    const f = solved([{ id: 'wall', min: [3000, 1000, 1000], max: [5000, 4000, 3000], k: [0, 0, 0] }], (g) => [
      intake(g),
      exhaust(g),
    ]);
    const out: grid.V3 = [0, 0, 0];
    f.sample([4000, 2500, 2000], out);
    expect(Math.hypot(...out)).toBeLessThan(1);
    f.sample([6500, 2500, 2000], out);
    expect(out[0]).toBeLessThan(0);
  });
});
