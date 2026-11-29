import { describe, expect, it, test } from 'vitest';
import { BR, setLayoutTier } from '../layout/layout';
import { legsOf } from '../layout/pins';
import { buildBuses, mkLane } from './routes';
import { chipLegOf, legGlow, ledOf, pchLedAt } from './pchlive';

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

describe('chipLegOf', () => {
  it('finds the leg a lane ends on, and which way a packet arrives', () => {
    setLayoutTier(2);
    const { chip } = BR,
      [x, y] = must(legsOf(chip, 'n')[2]);
    const into = chipLegOf(
      chip,
      mkLane([
        [x, y - 300],
        [x, y],
      ]),
    );
    expect(into).toMatchObject({ side: 'n', x, y, arrives: 1 });
    const out = chipLegOf(
      chip,
      mkLane([
        [x, y],
        [x, y - 300],
      ]),
    );
    expect(out).toMatchObject({ side: 'n', arrives: -1 });
  });

  it('ignores a lane that does not land on the chip', () => {
    setLayoutTier(2);
    expect(
      chipLegOf(
        BR.chip,
        mkLane([
          [-1000, -1000],
          [-900, -1000],
        ]),
      ),
    ).toBeNull();
  });

  it.each([0, 1, 2, 3])('tier %i: the chipset buses land on its legs, the CPU buses do not', (tier) => {
    setLayoutTier(tier);
    const buses = new Map(buildBuses().map((b) => [b.id, b]));
    // DMI, SATA, SPI and LPC all end on the chipset
    for (const id of ['dmi', 'sata', 'spi', 'lpc'] as const) {
      const lanes = or(buses.get(id)?.lanes, []);
      expect(lanes.length).toBeGreaterThan(0);
      for (const l of lanes) {
        expect(chipLegOf(BR.chip, l)).not.toBeNull();
      }
    }
    // memory runs CPU to DIMMs
    for (const l of or(buses.get('mem')?.lanes, [])) {
      expect(chipLegOf(BR.chip, l)).toBeNull();
    }
  });
});

describe('legGlow', () => {
  it('rises before the packet gets there and dies away after', () => {
    expect(legGlow({ at: 1000 }, 800)).toBe(0);
    expect(legGlow({ at: 1000 }, 970)).toBeGreaterThan(0.3);
    expect(legGlow({ at: 1000 }, 1000)).toBeCloseTo(1);
    expect(legGlow({ at: 1000 }, 1160)).toBeLessThan(legGlow({ at: 1000 }, 1050));
    expect(legGlow({ at: 1000 }, 1900)).toBeLessThan(0.01);
  });
});

const at = (phase: string, keyActivity = 'none', now = 0) => ledOf({ powered: true, phase, keyActivity }, now);

describe('ledOf', () => {
  it('is dark without power', () => {
    expect(ledOf({ powered: false, phase: 'posting', keyActivity: 'none' }, 0)).toBeNull();
  });
  it('shows POST amber, idle green, an error red', () => {
    expect(at('posting')).toMatchObject({ tone: 'ld', on: true });
    expect(at('idle-os')).toMatchObject({ tone: 'st', on: true });
    expect(at('error')).toMatchObject({ tone: 'bad' });
  });
  it('blinks while the key moves', () => {
    expect(must(at('idle-os', 'ingesting')).on).not.toBe(must(at('idle-os', 'ingesting', 130)).on);
    expect(at('loading')).toMatchObject({ tone: 'st' });
  });
});

test('the LED sits on the face of the package, well in from the east edge and clear of the label', () => {
  for (const tier of [0, 1, 2, 3]) {
    setLayoutTier(tier);
    const c = BR.chip,
      p = pchLedAt(c);
    expect(p.x).toBeLessThanOrEqual(c.x + c.w - 60);
    expect(p.x).toBeGreaterThan(c.x + c.w * 0.7);
  }
});
