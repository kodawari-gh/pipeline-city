// The live layer of the secure module's engines: the hash and quote engines, the sealed storage, the bus master and the range guard (see
// `tpmlive.ts`).
import { must } from '../../board/render/layout/geoBase';
import * as geom from './tpmgeomengines';
import * as tpmshow from './tpmshow';

/** The round unit at work: the step the word is in, the words done and, on a live command, the hash so far. */
function liveHashing({ s, opt, out }: tpmshow.TpmLiveDraw, q: geom.HashGeom): void {
  const n = Math.max(1, s.arg1);
  out.lit.push({ rect: q.word, color: 'ld', a: 0.45 }, { rect: q.acc, color: 'mul', a: 0.22 });
  if (opt.stages > 1) {
    const f = s.progress * n - Math.floor(s.progress * n),
      at = Math.min(opt.stages - 1, Math.floor(f * opt.stages));
    out.lit.push({ rect: must(q.steps[at], 'TPM hash step'), color: 'mul', a: 0.8 });
  } else {
    out.lit.push({ rect: must(q.steps[0], 'TPM hash step'), color: 'mul', a: 0.5 + 0.3 * tpmshow.wave(s.ms, 0) });
  }
  out.lit.push({ rect: { ...q.bar, w: q.bar.w * Math.min(1, s.hashed / n) }, color: 'mul', a: 0.8 });
  out.texts.push(tpmshow.note(q.word, `w[${s.hashed}]`, 8));
  // a replay does not know the words, only the answer
  if (!s.replay) {
    tpmshow.writeHex(out, q.accDigits, { n: s.partial, ink: true });
  }
}

export function liveHash(d: tpmshow.TpmLiveDraw): void {
  const { a, s, opt, out } = d;
  const q = geom.hashGeom(a, opt.stages),
    working = s.phase === 'work';
  if (tpmshow.ENGINE_OF[s.cmd] === 'hash' && working) {
    liveHashing(d, q);
  } else if (s.cmd === 1 && s.done) {
    tpmshow.writeHex(out, q.accDigits, { n: s.result, ink: true });
    out.lit.push({ rect: q.out, color: 'mul', a: 0.5 });
  }
  if (s.cmd === 1 && (working || s.done)) {
    out.texts.push(tpmshow.note(q.bar, working ? `${s.hashed} / ${s.arg1} words` : `${s.arg1} words`, 16));
    if (s.done || s.hashed >= s.arg1) {
      out.texts.push(tpmshow.note(q.out, `0x${tpmshow.hex(s.result)}`, 10));
    }
  }
}

/** The shift register running and the signing rounds done so far. */
function liveSigning({ s, opt, out }: tpmshow.TpmLiveDraw, q: geom.QuoteGeom): void {
  out.lit.push({ rect: q.nonce, color: 'ld', a: 0.5 });
  for (const [j, rect] of q.cells.entries()) {
    if (Math.floor(tpmshow.wave(s.ms, j, 1.6) * 2) === 1) {
      out.lit.push({ rect, color: 'mul', a: 0.75 });
    }
  }
  const at = Math.min(opt.rounds - 1, Math.floor(s.progress * opt.rounds));
  for (const [k, rect] of q.rounds.entries()) {
    if (k <= at) {
      out.lit.push({ rect, color: 'mul', a: k === at ? 0.85 : 0.45 });
    }
  }
  out.texts.push(tpmshow.note(q.nonce, `0x${tpmshow.hex(s.arg0, 4)}`, 8));
}

export function liveQuote(d: tpmshow.TpmLiveDraw): void {
  const { a, s, opt, out } = d;
  const q = geom.quoteGeom(a, opt.rounds),
    working = s.phase === 'work';
  if (tpmshow.ENGINE_OF[s.cmd] === 'quote' && working) {
    liveSigning(d, q);
  } else if (s.cmd === 2 && s.done) {
    out.lit.push({ rect: q.quote, color: 'mul', a: 0.5 });
  }
  if (s.cmd === 2 && (s.done || (working && s.progress > 0.95))) {
    out.texts.push(tpmshow.note(q.quote, `0x${tpmshow.hex(s.result)}`, 10));
  }
}

export function liveVault({ a, s, opt, out }: tpmshow.TpmLiveDraw): void {
  const working = s.phase === 'work',
    touched = (s.cmd === 3 || s.cmd === 4) && (working || s.done || s.phase === 'out') ? s.arg0 : -1;
  for (const [k, q] of geom.vaultGeom(a, opt.keys).entries()) {
    const e = s.sealed[k];
    if (!e) {
      continue;
    }
    const hot = e.handle === touched;
    out.lit.push(
      { rect: q.slot, color: 'ld', a: hot ? 0.3 + 0.25 * tpmshow.wave(s.ms, 0) : 0.12 },
      { rect: q.handle, color: 'ld', a: 0.3 },
      { rect: q.value, color: 'ld', a: 0.3 },
    );
    out.texts.push(
      tpmshow.note(q.handle, `0x${tpmshow.hex(e.handle, 4)}`, 6),
      tpmshow.note(q.value, `0x${tpmshow.hex(e.value)}`, 10),
    );
  }
}

/** A word on its way from RAM: the latches, the handshake and the bits on both buses. */
function liveTransfer({ s, out }: tpmshow.TpmLiveDraw, q: geom.RamGeom): void {
  const addr = (s.arg0 + 4 * s.hashed) >>> 0,
    tick = Math.floor(s.ms / 120) % 2 === 0;
  out.lit.push(
    { rect: q.addr, color: 'ld', a: 0.4 },
    { rect: q.data, color: 'ld', a: 0.3 },
    { rect: tick ? q.req : q.ack, color: 'ld', a: 0.85 },
  );
  for (const bus of [q.busA, q.busD]) {
    for (const [j, rect] of bus.cells.entries()) {
      if (Math.floor(tpmshow.wave(s.ms, bus === q.busA ? j : 9 - j) * 3) === 2) {
        out.lit.push({ rect, color: 'ld', a: 0.8 });
      }
    }
  }
  out.texts.push(tpmshow.note(q.addr, `0x${tpmshow.hex(addr)}`, 10));
}

export function liveRam(d: tpmshow.TpmLiveDraw): void {
  const { a, s, out } = d;
  const q = geom.ramGeom(a);
  if (tpmshow.ENGINE_OF[s.cmd] === 'hash' && s.phase === 'work') {
    liveTransfer(d, q);
  }
  if (s.measuredWords > 0) {
    out.texts.push(tpmshow.note(q.count, `${s.measuredWords} words read since power-on`, 30));
  }
}

/** The window the protected range `r` cuts out, its bounds and what it costs. */
function liveWindow({ s, out }: tpmshow.TpmLiveDraw, q: geom.GuardGeom, r: { lo: number; hi: number }): void {
  out.lit.push(
    { rect: geom.guardWindow(q.ruler, r, s.ram), color: 'bad', a: 0.5 },
    { rect: q.lo, color: 'bad', a: 0.2 },
    { rect: q.hi, color: 'bad', a: 0.2 },
  );
  if (s.fault !== 4) {
    out.lit.push({ rect: q.allow, color: 'st', a: 0.35 });
  }
  out.texts.push(
    tpmshow.note(q.lo, `0x${tpmshow.hex(r.lo)}`, 10),
    tpmshow.note(q.hi, `0x${tpmshow.hex(r.hi)}`, 10),
    tpmshow.note(q.sur, `+${s.surcharge} cycles per access`, 22),
    tpmshow.note(q.cnt, `${s.guardedAccesses} guarded`, 14),
  );
}

/** An access the guard stopped: the trap lamp and where on the ruler it was. */
function liveTrap({ s, out }: tpmshow.TpmLiveDraw, q: geom.GuardGeom): void {
  out.lit.push({ rect: q.trap, color: 'bad', a: 0.85 });
  if (s.lastViolation >= 0 && s.ram > 0) {
    out.lit.push({
      rect: {
        x: q.ruler.x + Math.min(1, s.lastViolation / s.ram) * q.ruler.w - 1.5,
        y: q.ruler.y - 3,
        w: 3,
        h: q.ruler.h + 6,
      },
      color: 'bad',
      a: 0.95,
    });
  }
}

export function liveGuard(d: tpmshow.TpmLiveDraw): void {
  const { a, s, out } = d;
  const q = geom.guardGeom(a);
  if (s.range) {
    liveWindow(d, q, s.range);
  } else {
    out.texts.push(tpmshow.note(q.sur, 'off: RAM open to every job', 26));
  }
  if (s.fault === 4) {
    liveTrap(d, q);
  }
  if (tpmshow.ENGINE_OF[s.cmd] === 'guard' && s.phase === 'work') {
    out.lit.push({
      rect: { x: q.gate.x, y: q.gate.cy - 10, w: 18, h: 20 },
      color: 'bad',
      a: 0.5 + 0.3 * tpmshow.wave(s.ms, 0),
    });
  }
}
