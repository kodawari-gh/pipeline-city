import type { GpuSnap } from '@/worker/game/types';
import { gpuGlyphArea } from '../glyph';
import { dramCellRect, gpuLensRows, gpuMemLive } from '../gpumem';
import type { GpuBlock } from '../plan/gpuplan';
import type { GpuStep } from '../../sim/isa/ref';
import { kindColor } from './base';
import { light, textsOf } from './litpass';
import type { CardView } from './state';
import type { Pass } from './types';

// What the instruction on show moves through the memory parts of a card.

type SmTicks = CardView['tick']['sms'];

/** The last traced load or store of SM `sm` (null: of any SM). */
const memStepOf = (s: GpuSnap, sm: number | null): GpuStep | null =>
  s.trace.findLast((x) => Boolean(x.mem) && (sm === null || (x.sm ?? 0) === sm)) ?? null;

/** The card memory and the L2 serve every SM: they show the first one that moves data. */
const isShared = (b: GpuBlock): boolean => b.kind === 'dram' || b.kind === 'l2';

/** Which SM a memory part shows. */
function smOfPart(c: CardView, b: GpuBlock, sms: SmTicks): number {
  if (isShared(b)) {
    return sms.find((x) => x.step?.mem)?.sm ?? sms[0]?.sm ?? 0;
  }
  return b.sm !== undefined && c.plan.die.input.sms > 1 ? b.sm : 0;
}

/** The snapshot's cache that a memory part draws, if it is one. */
function cacheOf(s: GpuSnap, kind: GpuBlock['kind'], sm: number) {
  if (kind === 'l1') {
    return s.caches?.find((x) => x.level === 'L1' && (x.sm ?? 0) === sm);
  }
  return kind === 'l2' ? s.caches?.find((x) => x.level === 'L2') : undefined;
}

interface DramShown {
  b: GpuBlock;
  area: GpuBlock['rect'];
  step: GpuStep | null;
  /** The zoom the card is seen at. */
  seen: number;
}

/** The one magnifier: the words around the address the last load or store touched, beside its cell. */
function showLens({ T, c }: Pass, s: GpuSnap, { b, area, step, seen }: DramShown): void {
  const ms = step?.mem ? step : memStepOf(s, null),
    lens = gpuLensRows(ms);
  if (lens && ms && b.bytes !== undefined && b.bytes !== 0) {
    c.lens.set({
      T,
      lens,
      cell: dramCellRect(area, b.bytes, lens.addr),
      block: b.rect,
      zoom: seen,
      color: kindColor(T, ms.kind),
      fresh: ms === step,
    });
  } else {
    c.lens.hide();
  }
}

/** One memory part: what the instruction moves through it, in it. */
function lightMemPart(pass: Pass, b: GpuBlock, { s, seen }: { s: GpuSnap; seen: number }): void {
  const { c } = pass;
  const a = gpuGlyphArea({ kind: b.kind, rect: b.rect });
  if (!a) {
    return;
  }
  const sm = smOfPart(c, b, c.tick.sms),
    tk = c.tick.sms.find((x) => x.sm === sm);
  const step = tk?.step ?? null;
  const live = gpuMemLive(b, a, {
    step,
    memStep: step?.mem ? step : memStepOf(s, isShared(b) ? null : sm),
    sm,
    perSm: c.plan.perSm,
    banks: c.plan.die.input.banks,
    lineWords: c.plan.die.input.lineWords,
    cache: cacheOf(s, b.kind, sm),
    round: tk?.round ?? 0,
  });
  if (b.kind === 'dram') {
    showLens(pass, s, { b, area: a, step, seen });
  }
  light(pass, live.lit);
  const ct = textsOf(pass, b.id);
  const { T } = pass;
  for (const [n, x] of live.texts.entries()) {
    const ink = x.ink === true ? T.ink : T.on;
    if (x.small === true) {
      ct.line(n, { text: x.top, rect: x.rect, color: ink, fit: x.fit });
    } else {
      ct.set(n, { top: x.top, bottom: x.bottom, rect: x.rect, color: ink });
    }
  }
  ct.hideFrom(live.texts.length);
}

/** The memory parts: what the instruction moves through them, in them. */
export function lightMemory(pass: Pass, seen: number): void {
  const { c } = pass,
    s = c.snap;
  if (!s) {
    c.lens.hide();
    return;
  }
  for (const b of c.memParts) {
    lightMemPart(pass, b, { s, seen });
  }
}
