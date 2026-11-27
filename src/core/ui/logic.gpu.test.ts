// The UI text and stats of the graphics cards (the other UI logic: logic.test.ts).
import { assert, describe, expect, it } from 'vitest';
import { describeId } from './logic';
import { getSpec } from '../../features/board/sim/specs';
import { dev, snap } from './testdata';
import { gpuIds } from '../../features/gpu/render/gpulayout';
import { isGpuId } from '../../features/gpu/ui/gpudesc';
import { statsOf } from '../../features/economy/ui/shop/picker';
import { STAT_HELP } from '../../features/economy/ui/shop/stathelp';

const gpuSnap = (slot: string, lanes: number, banks: number): NonNullable<ReturnType<typeof snap>['gpus']>[number] => ({
  slot,
  lanes,
  banks,
  memBytes: 8192,
  phase: 'run',
  mask: 0b101,
  stack: [1],
  pc: 8,
  regs: [],
  launches: 2,
  error: false,
  frame: [],
  trace: [],
  stats: { instructions: 10, idleLaneSlots: 3, conflictCycles: 4, cycles: 14 },
});

/** The GPU settings of a graphics card's spec. */
function gpuOf(id: string) {
  const spec = getSpec(id);
  assert(spec?.kind === 'gpu', `${id} is a graphics card`);
  assert.exists(spec.gpu);
  return spec.gpu;
}

/** The value of one stat of a card, as the picker compares it. */
function statValue(id: string, statKey: string) {
  const found = statsOf(id).find((x) => x.key === statKey);
  assert.exists(found);
  return found.value;
}

describe('graphics card ids', () => {
  it('every part the board draws on a graphics card has a description, with and without a snapshot', () => {
    for (const [spec, visual] of [
      ['gpu1', 'gpu-1'],
      ['gpu2', 'gpu-2'],
      ['gpu3', 'gpu-3'],
    ] as const) {
      const { lanes, banks } = gpuOf(spec);
      const s = snap({
        devices: [dev({ id: 'g1', spec, kind: 'gpu', slot: 'pcie1', tempC: 61 })],
        gpus: [gpuSnap('pcie1', lanes, banks)],
      });
      const ids = gpuIds(visual, 'pcie1');
      expect(ids.length, `the ids of ${visual}`).toBeGreaterThan(lanes + banks);
      for (const id of ids) {
        for (const d of [describeId(id, s), describeId(id)]) {
          expect(d, `${visual} ${id}`).not.toBeNull();
          assert.exists(d);
          expect(d.title.length, `${id} title`).toBeGreaterThan(2);
          expect(d.plain.length, `${id} plain`).toBeGreaterThan(10);
          expect(d.nerd.length, `${id} nerd`).toBeGreaterThan(10);
        }
      }
    }
  });

  it('says what a lane, bank and fan are doing now, and ignores ids that are not card parts', () => {
    const s = snap({
      devices: [dev({ id: 'g1', spec: 'gpu2', kind: 'gpu', slot: 'pcie0', tempC: 72 })],
      gpus: [gpuSnap('pcie0', 16, 2)],
    });
    const pcie0Lane0Info = describeId('pcie0.lane0', s);
    assert.exists(pcie0Lane0Info);
    expect(pcie0Lane0Info.nerd).toMatch(/lane 0 of 16 \| on/u);
    const pcie0Lane1Info = describeId('pcie0.lane1', s);
    assert.exists(pcie0Lane1Info);
    expect(pcie0Lane1Info.nerd).toMatch(/off under the mask/u);
    const pcie0Bank1Info = describeId('pcie0.bank1', s);
    assert.exists(pcie0Bank1Info);
    expect(pcie0Bank1Info.nerd).toMatch(/bank 1 of 2.*4 cycles lost/u);
    const pcie0Fan1Info = describeId('pcie0.fan1', s);
    assert.exists(pcie0Fan1Info);
    expect(pcie0Fan1Info.nerd).toMatch(/72 C now.*fan 2/u);
    const pcie0MaskstackInfo = describeId('pcie0.maskstack', s);
    assert.exists(pcie0MaskstackInfo);
    expect(pcie0MaskstackInfo.nerd).toBe('depth 1 of 8');
    expect(describeId('pcie0.lane99')).not.toBeNull(); // any lane number reads as a lane; the board only writes the ones that exist
    expect(describeId('pcie0.unknown', s)).toBeNull();
    const pcie0Sm1LanesInfo = describeId('pcie0.sm1.lanes');
    assert.exists(pcie0Sm1LanesInfo);
    expect(pcie0Sm1LanesInfo.nerd).toMatch(/SM 1/u);
    const pcie0Warp3Info = describeId('pcie0.warp3');
    assert.exists(pcie0Warp3Info);
    expect(pcie0Warp3Info.title).toBe('Warp 3');
    const pcie0L2Info = describeId('pcie0.l2');
    assert.exists(pcie0L2Info);
    expect(pcie0L2Info.title).toBe('L2 cache');
    expect(isGpuId('pcie0.sm1.nonsense')).toBe(false);
    expect(isGpuId('pcie2.mem')).toBe(true);
    expect(isGpuId('pcie2')).toBe(false);
  });
});

describe('graphics card stats in the picker', () => {
  it('compares SMs, warps, lanes, L2, memory, clock and power, each with a tooltip', () => {
    for (const id of ['gpu1', 'gpu2', 'gpu3']) {
      const keys = statsOf(id).map((x) => x.key);
      expect(keys, `the stats of ${id}`).toStrictEqual(['sms', 'warps', 'lanes', 'l2', 'cardclk', 'cardmem', 'power']);
      for (const k of keys) {
        expect(Boolean(STAT_HELP[k]), `a tooltip for ${id} ${k}`).toBe(true);
      }
    }
    expect([1, 2, 3].map((n) => statValue(`gpu${n}`, 'sms'))).toStrictEqual([1, 1, 2]);
    expect([1, 2, 3].map((n) => statValue(`gpu${n}`, 'warps'))).toStrictEqual([1, 2, 2]);
    expect(statValue('gpu1', 'l2')).toBe(0);
    expect(statValue('gpu3', 'l2')).toBeGreaterThan(0);
  });
});
