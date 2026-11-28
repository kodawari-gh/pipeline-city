import { assert, describe, expect, it, vi } from 'vitest';
import { Graphics } from 'pixi.js';
import { cardLeads, specsOfKind } from '../../features/board/sim/specs';
import {
  PLUG_BLOCK,
  cardArt,
  cardOrigin,
  cardPlugs,
  cardRect,
  CARD_LEN,
  gpuCover,
  headerRect,
  tpmHeader,
  tpmRect,
} from './accelart';
import { tpmArt } from '../../features/tpm/render/moduleArt';
import { CARD_TOP, gpuPlan, GPU_H } from '../../features/gpu/render/gpulayout';
import { setLayoutTier } from '../../features/board/render/layout/layout';
import type { Theme } from './theme';

// Labels are bare Pixi Text objects here, never measured or drawn (as in art.test.ts).
vi.mock(import('./ink'), async (orig) => {
  const pixi = await import('pixi.js');
  return { ...(await orig()), label: (str: string) => new pixi.Text({ text: str }) };
});

/** Returns `value`, or fails the test with a clear message when it is missing. */
function must<T>(value: T): NonNullable<T> {
  if (value === undefined || value === null) {
    throw new Error('expected a value, got nothing');
  }
  return value;
}

/** The count of drawing instructions a Graphics holds (a fan is circle paths: more fans, more instructions). */
function instructionsOf(g: unknown): number {
  assert.instanceOf(g, Graphics);
  return g.context.instructions.length;
}
/** Whether a socket at `x` sits on a card of length `len`, its whole block on it. */
const onCard = (x: number, len: number) => x > 0 && x + PLUG_BLOCK.w / 2 < len;

const DARK: Theme = {
  bg: '#04060f',
  board: '#081628',
  trace: '#1e4270',
  sub: '#0d1636',
  die: '#111b46',
  pin: '#d4af5f',
  tile: '#18245c',
  ink: '#e2eaff',
  mute: '#8a97c2',
  line: '#2a366a',
  dot: '#18214a',
  on: '#08102a',
  alu: '#3be3ff',
  mul: '#a68bff',
  ld: '#ffc247',
  st: '#6dffa6',
  br: '#ff55dc',
  bad: '#ff5a78',
};
/** The drawing instructions of the card's first layer, the one with its fans. */
const size = (v: string) => instructionsOf(cardArt(DARK, v, { slot: 0 }).children[0]);

describe('accelerator art', () => {
  it('every card spec has a length, a rectangle on its slot and art in the dark palette', () => {
    for (const spec of [...specsOfKind('gpu'), ...specsOfKind('npu')]) {
      expect(CARD_LEN[spec.visual], `${spec.id}: length`).toBeGreaterThan(0);
      for (let slot = 0; slot < 4; slot++) {
        setLayoutTier(3, 3);
        const r = cardRect(slot, spec.visual);
        expect(r.w).toBeGreaterThan(must(CARD_LEN[spec.visual]));
        expect(r.h).toBeGreaterThan(150);
        expect(cardArt(DARK, spec.visual, { slot }).children.length, `${spec.id} ${slot}`).toBeGreaterThan(0);
      }
    }
  });

  it('every accelerator card hangs from its rail the same way: its north edge and its PCB corner are the same distance over the rail, whatever its size', () => {
    setLayoutTier(3, 3);
    const visuals = [...specsOfKind('gpu'), ...specsOfKind('npu')].map((s) => s.visual);
    for (const v of visuals) {
      expect(cardRect(0, v).h, `${v}: height`).toBeGreaterThan(CARD_TOP);
      expect(cardRect(0, v).y - cardRect(0, 'gpu-1').y, `${v}: north edge`).toBe(0);
      expect(cardOrigin(0, v).y - cardOrigin(0, 'gpu-1').y, `${v}: PCB corner`).toBe(0);
    }
  });

  it('better cards are longer, and a GPU draws one fan per tier', () => {
    expect(CARD_LEN['gpu-1']).toBeLessThan(must(CARD_LEN['gpu-2']));
    expect(CARD_LEN['gpu-2']).toBeLessThan(must(CARD_LEN['gpu-3']));
    expect(CARD_LEN['npu-1']).toBeLessThan(must(CARD_LEN['npu-2']));
    setLayoutTier(3, 3);
    // a Graphics holds every fan as circle paths: the bigger card has more instructions to draw
    expect(size('gpu-3')).toBeGreaterThan(size('gpu-1'));
    expect(size('npu-2')).toBeGreaterThanOrEqual(size('npu-1')); // (no power socket on either: both run on slot power)
  });

  it('a card has one power socket for each PCIe lead it takes, on its own length', () => {
    for (const s of [...specsOfKind('gpu'), ...specsOfKind('npu')]) {
      const plugs = cardPlugs(s.visual);
      expect(plugs, `${s.id}: sockets`).toHaveLength(cardLeads(s));
      for (const x of plugs) {
        expect(onCard(x, must(CARD_LEN[s.visual])), `${s.id} socket on the card`).toBe(true);
      }
    }
  });

  it('a GPU on the board leaves its cover and blades to the view; a still picture draws them in', () => {
    setLayoutTier(3, 3);
    for (const [v, fans] of [
      ['gpu-1', 1],
      ['gpu-2', 2],
      ['gpu-3', 3],
    ] as const) {
      const live = cardArt(DARK, v, { slot: 1, live: true }),
        still = cardArt(DARK, v, { slot: 1 });
      expect(still.children.length - live.children.length, `${v}: still parts`).toBe(2 + fans); // the die and its traces, plus one blade set per fan
      const o = cardOrigin(1, v),
        r = cardRect(1, v);
      expect(o.y).toBe(r.y); // the plan's origin is the card's top-left corner
      expect(gpuPlan(v).fans).toHaveLength(fans);
    }
    const cover = gpuCover(new Graphics(), DARK, gpuPlan('gpu-2'));
    expect(instructionsOf(cover)).toBeGreaterThan(0);
  });

  it('the fans stand along the top edge of the card rectangle', () => {
    setLayoutTier(3, 3);
    for (const v of ['gpu-1', 'gpu-2', 'gpu-3']) {
      const r = cardRect(0, v),
        o = cardOrigin(0, v),
        p = gpuPlan(v);
      for (const f of p.fans) {
        expect(o.y + f.y).toBeLessThan(r.y + 20);
        expect(o.y + f.y + f.h).toBeLessThan(r.y + r.h / 2);
        expect(f.w).toBeGreaterThan(f.h); // a module seen edge-on, long side along the card
      }
      expect(r.h).toBe(GPU_H[v]);
    }
  });

  it('the TPM header exists on Mainstream and Enthusiast boards only, and the module sits on it', () => {
    expect([0, 1, 2, 3].map((t) => tpmHeader(t) !== null)).toStrictEqual([false, false, true, true]);
    for (const tier of [2, 3]) {
      setLayoutTier(tier, tier);
      const h = must(tpmHeader(tier)),
        r = must(tpmRect(tier)),
        hr = headerRect(h);
      expect(r.x).toBeLessThan(hr.x);
      expect(r.x + r.w).toBeGreaterThan(hr.x + hr.w);
      for (const spec of specsOfKind('tpm')) {
        expect(tpmArt(DARK, spec.visual, h).children.length).toBeGreaterThan(0);
      }
    }
    expect(tpmRect(0)).toBeNull();
  });
});
