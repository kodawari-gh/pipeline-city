import { afterAll, describe, expect, it } from 'vitest';
import { lengthOf } from '@/core/render/three/rope';
import { LAYOUT_TIER, setLayoutTier } from '../layout/layout';
import { TIER_GEO } from '../layout/boardlayout';
import { looseState, reelAt, rigBuild } from './cablerig3d';
import { PANEL_IDS, isPanelId, leadHole, panelId, panelRigs } from './casetray3d';

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

// The case's front-panel leads as rigs (Build my PC's hand runs them out and plugs them when the board goes in): one per header a board has.

const was = LAYOUT_TIER;
afterAll(() => {
  setLayoutTier(was);
});

const tiers = Object.keys(TIER_GEO).map(Number);
const env = { planes: [], solids: [] };
/** No rest the lead came to: a loose lead that has not settled yet. */
const NO_REST: Parameters<typeof rigBuild>[2] = undefined;

function assert_has_a_rig_for_each_header_the_board_has_west_to_(): void {
  for (const t of tiers) {
    setLayoutTier(t);
    const rigs = panelRigs(env);
    expect(
      rigs.map((r) => r.id),
      `tier ${t}`,
    ).toStrictEqual(expect.arrayContaining([panelId('F_PANEL'), panelId('USB_2')]));
    expect(
      rigs.some((r) => r.id === panelId('USB_3')),
      `tier ${t} USB 3`,
    ).toBe(t >= 2);
    expect(
      rigs.some((r) => r.id === panelId('ARGB')),
      `tier ${t} ARGB`,
    ).toBe(t >= 3);
    const xs = rigs.map((r) => r.seat.at[0]);
    expect(xs, `tier ${t} order`).toStrictEqual([...xs].toSorted((a, b) => a - b));
    for (const r of rigs) {
      expect(isPanelId(r.id) && PANEL_IDS.includes(r.id)).toBe(true);
    }
  }
}

function assert_is_the_case_s_not_the_game_s_nothing_to_pick_no_(): void {
  setLayoutTier(must(tiers.at(-1)));
  for (const r of panelRigs(env)) {
    expect(r.inert).toBe(true);
    expect(r.power).toBeUndefined();
    expect(isPanelId(r.id)).toBe(true);
  }
  expect(isPanelId('atx')).toBe(false);
  expect(isPanelId('fan:fan0')).toBe(false);
}

function assert_runs_each_strand_from_its_share_of_the_hole_to_i(): void {
  for (const t of tiers) {
    setLayoutTier(t);
    const hole = leadHole(),
      strands = new Set<string>();
    let total = 0;
    for (const r of panelRigs(env)) {
      const ex = r.model().strands,
        seated = r.seated(ex);
      expect(seated).toHaveLength(r.fixed.length);
      expect(ex).toHaveLength(r.fixed.length);
      expect(r.looks?.length).toBe(r.fixed.length);
      for (const [i, s] of seated.entries()) {
        // (the hole lies under the board's south edge: each strand leaves it, and none shares a place with another's)
        const f = must(r.fixed[i]).at;
        expect(f[0]).toBeGreaterThanOrEqual(hole.x);
        expect(f[0]).toBeLessThanOrEqual(hole.x + hole.w);
        expect(lengthOf(s)).toBeGreaterThan(300);
        strands.add(f.join(','));
        total++;
      }
    }
    expect(strands.size, `tier ${t}: every strand has a place of its own in the hole`).toBe(total);
  }
}

function assert_builds_seated_and_loose_the_case_s_leads_with_th(): void {
  setLayoutTier(must(tiers.at(-1)));
  for (const r of panelRigs(env)) {
    const on = rigBuild(r, true, NO_REST),
      off = rigBuild(r, false, NO_REST);
    expect(on.seated).toBe(true);
    expect(off.seated).toBe(false);
    expect(on.strands).toHaveLength(r.fixed.length);
    expect(off.strands).toHaveLength(r.fixed.length);
    expect(on.group.userData['rig']).toBe(true);
  }
}

function assert_can_be_run_out_of_the_hole_and_taken_back_like_a(): void {
  setLayoutTier(must(tiers.at(-1)));
  for (const r of panelRigs(env)) {
    const model = r.model(),
      path = r.seated(model.strands),
      end = {
        at: [...r.seat.at] as [number, number, number],
        q: looseState(r, model.strands, NO_REST).rest.pose.q,
      };
    const start = reelAt(r, model.strands, { strands: path, end: { at: end.at, q: end.q.clone().identity() }, f: 0 }),
      done = reelAt(r, model.strands, { strands: path, end: { at: end.at, q: end.q.clone().identity() }, f: 1 });
    // (at the start the plug is a speck at the hole, at the end it is whole at its header)
    expect(start.size).toBeLessThan(0.1);
    expect(done.size).toBeCloseTo(1, 5);
    expect(done.pose.at[0]).toBeCloseTo(r.seat.at[0], 0);
    expect(done.pose.at[1]).toBeCloseTo(r.seat.at[1], 0);
  }
}

describe("the case's front-panel leads", () => {
  it('has a rig for each header the board has, west to east', () => {
    expect.hasAssertions();
    assert_has_a_rig_for_each_header_the_board_has_west_to_();
  });

  it("is the case's, not the game's: nothing to pick, no run of the power lens, and no id the sim knows", () => {
    expect.hasAssertions();
    assert_is_the_case_s_not_the_game_s_nothing_to_pick_no_();
  });

  it('runs each strand from its share of the hole to its plug, one strand for each wire the lead has', () => {
    expect.hasAssertions();
    assert_runs_each_strand_from_its_share_of_the_hole_to_i();
  });

  it("builds seated and loose, the case's leads with their own look for each wire", () => {
    expect.hasAssertions();
    assert_builds_seated_and_loose_the_case_s_leads_with_th();
  });

  it('can be run out of the hole and taken back like any cable', () => {
    expect.hasAssertions();
    assert_can_be_run_out_of_the_hole_and_taken_back_like_a();
  });
});
