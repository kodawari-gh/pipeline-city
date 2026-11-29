/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The static symbols of the secure module's engines: the hash and quote engines, the sealed storage, the bus master and the range guard (see
// `tpmglyph.ts`).
import { must } from '../../board/render/layout/geoBase';
import type { Rect } from '../../cpu/render/core/cpuplan';
import * as geom from './tpmgeomengines';
import * as tpmpen from './tpmpen';

/** The round unit: the steps of the serial module in a row, or the single one. */
function hashSteps({ opt, kit, panel, mid }: tpmpen.TpmPen, q: geom.HashGeom): void {
  for (const [k, r] of q.steps.entries()) {
    panel(r, kit.solid);
    mid(r, opt.stages > 1 ? (['h<<5', '+h', '^w', 'latch'][k] ?? '') : 'h * 33 ^ w', opt.stages > 1 ? 7 : 8);
    const next = q.steps[k + 1];
    if (next) {
      kit.stub(r.x + r.w, r.y + r.h / 2, next.x, r.y + r.h / 2);
    }
  }
}

/** The feedback: the accumulator goes back into the round unit. */
function hashFeedback({ g, kit, dot }: tpmpen.TpmPen, q: geom.HashGeom): void {
  const first = must(q.steps[0], 'TPM hash step'),
    x = q.acc.x + q.acc.w - 12,
    y = q.acc.y + q.acc.h;
  g.moveTo(x, y)
    .lineTo(x, q.loopY)
    .lineTo(q.x0 + 6, q.loopY)
    .lineTo(q.x0 + 6, first.y + first.h)
    .stroke({ width: 1, color: kit.line, alpha: 0.7 });
  dot(x, y);
}

export function drawHash(pen: tpmpen.TpmPen): void {
  const { a, opt, kit, lab, mid, tile, panel, arrow } = pen;
  const q = geom.hashGeom(a, opt.stages),
    my = q.word.y + q.rowH / 2;
  panel(q.word);
  lab('word from RAM', { x: q.word.x + 2, y: q.word.y - 6 });
  arrow(q.word.x + q.word.w + 1, my, q.x0 - 1);
  hashSteps(pen, q);
  arrow(q.x1 + 1, my, q.acc.x - 1);
  panel(q.acc);
  for (const d of q.accDigits) {
    tile(d, kit.solid);
  }
  lab('h', { x: q.acc.x + 2, y: q.acc.y - 6 });
  hashFeedback(pen, q);
  panel(q.seed);
  mid(q.seed, 'seed 0x1505', 7);
  panel(q.bar);
  panel(q.out);
}

/** The xor the nonce and the shift register meet in. */
function quoteXor({ g, kit }: tpmpen.TpmPen, q: geom.QuoteGeom, my: number): void {
  g.circle(q.xor.cx, q.xor.cy, q.xor.r).fill({ color: kit.soft }).stroke({ width: 1.3, color: kit.line });
  g.moveTo(q.xor.cx - q.xor.r * 0.5, q.xor.cy)
    .lineTo(q.xor.cx + q.xor.r * 0.5, q.xor.cy)
    .moveTo(q.xor.cx, q.xor.cy - q.xor.r * 0.5)
    .lineTo(q.xor.cx, q.xor.cy + q.xor.r * 0.5)
    .stroke({ width: 1.3, color: kit.line });
  kit.stub(q.nonce.x + q.nonce.w, my, q.xor.cx - q.xor.r, my);
  kit.stub(q.prng.x, my, q.xor.cx + q.xor.r, my);
}

/** The xor goes down, runs under the shift register and up into the first signing round; each round feeds the next, the last one the quote. */
function quoteRounds({ g, kit, mid, panel, arrow }: tpmpen.TpmPen, q: geom.QuoteGeom, my: number): void {
  const first = must(q.rounds[0], 'TPM signing round');
  g.moveTo(q.xor.cx, q.xor.cy + q.xor.r)
    .lineTo(q.xor.cx, q.wireY)
    .lineTo(first.x - 9, q.wireY)
    .lineTo(first.x - 9, my)
    .lineTo(first.x, my)
    .stroke({ width: 1, color: kit.line, alpha: 0.8 });
  for (const [k, r] of q.rounds.entries()) {
    panel(r, kit.solid);
    mid(r, `r${k + 1}`, 7);
    const next = q.rounds[k + 1];
    if (next) {
      kit.stub(r.x + r.w, my, next.x, my);
    }
  }
  const last = must(q.rounds.at(-1), 'TPM signing round');
  arrow(last.x + last.w + 1, my, q.quote.x - 1);
}

export function drawQuote(pen: tpmpen.TpmPen): void {
  const { a, opt, lab, outline, tile, panel } = pen;
  const q = geom.quoteGeom(a, opt.rounds),
    my = q.nonce.y + q.nonce.h / 2;
  panel(q.nonce);
  lab('nonce', { x: q.nonce.x + 2, y: q.nonce.y - 6 });
  quoteXor(pen, q, my);
  for (const r of q.cells) {
    tile(r);
  }
  outline(q.prng);
  quoteRounds(pen, q, my);
  panel(q.quote);
  lab('prng', { x: q.prng.x + 2, y: a.y + a.h - 3 });
}

export function drawVault({ g, T, a, opt, kit, lab, tile }: tpmpen.TpmPen): void {
  for (const [k, { slot, handle, value }] of geom.vaultGeom(a, opt.keys).entries()) {
    tile(slot, T.die);
    g.roundRect(slot.x, slot.y, slot.w, slot.h, 1.5).stroke({ width: 0.8, color: kit.line, alpha: 0.45 });
    lab(`k${k}`, { x: slot.x + 2, y: slot.y + slot.h / 2 });
    tile(handle);
    tile(value);
  }
}

export function drawRam({ a, put, kit, lab, mid, panel, lane }: tpmpen.TpmPen): void {
  const q = geom.ramGeom(a);
  for (const [r, t] of [
    [q.addr, 'addr'],
    [q.data, 'data'],
  ] satisfies [Rect, string][]) {
    panel(r);
    lab(t, { x: r.x, y: r.y - 5 });
  }
  for (const [r, t] of [
    [q.req, 'req'],
    [q.ack, 'ack'],
  ] satisfies [Rect, string][]) {
    panel(r);
    mid(r, t, 7);
  }
  // each latch drives its own bus
  for (const [latch, bus] of [
    [q.addr, q.busA],
    [q.data, q.busD],
  ] satisfies [Rect, geom.RamBus][]) {
    kit.stub(latch.x + latch.w, bus.cy, q.bx, bus.cy);
    lane(bus.lane, bus.cells);
  }
  put('to the RAM bus', q.bx + q.bw / 2, q.busD.cy + 17, 7);
}

/** The two comparators and the gate that lets an access pass, to ALLOW or to TRAP. */
function guardGate({ g, put, kit, mid, panel }: tpmpen.TpmPen, q: geom.GuardGeom): void {
  const { soft, line, stub } = kit;
  for (const m of [q.cmpLo, q.cmpHi]) {
    stub(q.lo.x + q.lo.w, m.cy, m.x, m.cy);
    g.poly([m.x, m.cy - 7, m.x + 16, m.cy, m.x, m.cy + 7])
      .fill({ color: soft })
      .stroke({ width: 1.2, color: line });
    stub(m.x + 16, m.cy, q.gate.x, q.gate.cy);
  }
  put('>=', q.cmpLo.x + 5, q.cmpLo.cy, 6);
  put('<', q.cmpHi.x + 5, q.cmpHi.cy, 6);
  g.roundRect(q.gate.x, q.gate.cy - 10, 18, 20, 5)
    .fill({ color: soft })
    .stroke({ width: 1.2, color: line });
  put('&', q.gate.x + 9, q.gate.cy, 8);
  stub(q.gate.x + 18, q.gate.cy, q.allow.x, q.allow.y + q.allow.h / 2);
  for (const [r, t] of [
    [q.allow, 'ALLOW'],
    [q.trap, 'TRAP'],
  ] satisfies [Rect, string][]) {
    panel(r);
    mid(r, t, 7);
  }
}

export function drawGuard(pen: tpmpen.TpmPen): void {
  const { g, T, a, kit, lab, panel } = pen;
  const q = geom.guardGeom(a);
  panel(q.ruler);
  for (let k = 1; k < 16; k++) {
    const x = q.ruler.x + (q.ruler.w * k) / 16;
    kit.stub(x, q.ruler.y + q.ruler.h - 5, x, q.ruler.y + q.ruler.h);
  }
  lab('RAM, first byte to last', { x: a.x, y: a.y + 6 });
  for (const [r, t] of [
    [q.lo, 'lo'],
    [q.hi, 'hi'],
  ] satisfies [Rect, string][]) {
    panel(r);
    lab(t, { x: a.x, y: r.y + r.h / 2 });
  }
  guardGate(pen, q);
  panel(q.sur);
  panel(q.cnt);
  tpmpen.padlock(g, q.lock, { closed: false, color: kit.line, fill: T.die });
}
