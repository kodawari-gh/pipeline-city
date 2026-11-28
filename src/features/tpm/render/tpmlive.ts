// The live layer of the secure module's symbols: what each block shows now. Here: the link to the chipset, the registers and the sequencer; the
// engines are in `tpmliveengines.ts`.
import { must } from '../../board/render/layout/geoBase';
import type { Rect } from '../../cpu/render/core/cpuplan';
import * as tpmgeom from './tpmgeom';
import { liveGuard, liveHash, liveQuote, liveRam, liveVault } from './tpmliveengines';
import type { TpmBlock } from './tpmplan';
import * as tpmshow from './tpmshow';

const CMD_NAMES = ['', 'MEASURE', 'ATTEST', 'SEAL', 'UNSEAL', 'PROTECT', 'UNPROTECT'] as const;
const FAULT_NAMES = ['', 'BAD COMMAND', 'BAD RANGE', 'NO SUCH KEY', 'VIOLATION'] as const;

/** Signal `k` of the link: the clock ticks, `frame` grows while a command goes in, `rst` is held high while the module runs, the data lanes shimmer. */
function liveSignal({ s, out }: tpmshow.TpmLiveDraw, p: tpmgeom.LpcPin, k: number): void {
  const moving = s.phase === 'in' || s.phase === 'out';
  if (p.name === 'clk') {
    for (const [j, rect] of p.cells.entries()) {
      if ((j + Math.floor(s.ms / 160)) % 2 === 0) {
        out.lit.push({ rect, color: 'alu', a: s.busy ? 0.7 : 0.28 });
      }
    }
  } else if (p.name === 'frame') {
    if (moving) {
      out.lit.push({
        rect: { ...p.lane, w: p.lane.w * (s.phase === 'in' ? s.progress : 1) },
        color: 'alu',
        a: 0.5,
      });
    }
  } else if (p.name === 'rst') {
    if (s.busy || s.done) {
      out.lit.push({ rect: p.lane, color: 'alu', a: 0.18 });
    }
  } else if (moving) {
    for (const [j, rect] of p.cells.entries()) {
      const jj = s.phase === 'in' ? j : 9 - j;
      if (Math.floor(tpmshow.wave(s.ms, jj + k) * 3) === 2) {
        out.lit.push({ rect, color: 'mul', a: 0.8 });
      }
    }
  }
}

function liveLpc(d: tpmshow.TpmLiveDraw): void {
  const { a, s, out } = d;
  const q = tpmgeom.lpcGeom(a);
  for (const [k, p] of q.pins.entries()) {
    liveSignal(d, p, k);
  }
  if (s.phase === 'in' || s.phase === 'out') {
    out.lit.push({ rect: { ...q.meter, w: q.meter.w * s.progress }, color: 'mul', a: 0.75 });
  }
  const restState = s.busy ? 'working' : 'idle';
  out.texts.push({
    rect: { x: q.meter.x, y: q.note.y + 8, w: q.meter.w, h: 14 },
    top: { in: 'command in', out: 'answer out', work: restState, idle: restState }[s.phase],
    small: true,
    ink: true,
    fit: 14,
  });
}

/** The status flags that are set. */
function liveFlags({ s, out }: tpmshow.TpmLiveDraw, chips: Rect[]): void {
  const on = [s.busy, s.error, true, s.done, Boolean(s.range)];
  for (const [j, rect] of chips.entries()) {
    if (on[j] === true) {
      out.lit.push({ rect, color: j === 1 || j === 4 ? 'bad' : 'st', a: 0.7 });
    }
  }
}

function liveRegs(d: tpmshow.TpmLiveDraw): void {
  const { a, s, out } = d;
  const word = [0, s.cmd, s.arg0, s.arg1, s.result, s.fault];
  for (const [k, row] of tpmgeom.regsGeom(a).rows.entries()) {
    if (k === 0) {
      liveFlags(d, row.chips);
      continue;
    }
    const written =
      (k >= 1 && k <= 3 && s.phase === 'in') || (k === 4 && s.phase === 'out') || (k === 5 && s.fault !== 0);
    if (written) {
      out.lit.push({ rect: row.value, color: k === 5 ? 'bad' : 'st', a: 0.25 + 0.2 * tpmshow.wave(s.ms, k) });
    }
    const n = must(word[k], 'TPM register');
    tpmshow.writeHex(out, row.digits, { n, ink: n !== 0 });
  }
}

function liveSeq({ a, s, out }: tpmshow.TpmLiveDraw): void {
  const q = tpmgeom.seqGeom(a),
    at = { idle: 0, in: 1, work: 2, out: 3 }[s.phase];
  out.lit.push({ rect: must(q.states[at], 'TPM state'), color: 'br', a: s.phase === 'idle' ? 0.4 : 0.75 });
  if (s.phase !== 'idle') {
    out.lit.push({ rect: { ...q.bar, w: q.bar.w * s.progress }, color: 'br', a: 0.85 });
  }
  const name = CMD_NAMES[s.cmd] ?? '',
    err = s.error && s.fault ? `  ${FAULT_NAMES[s.fault] ?? ''}` : '';
  if (name || err) {
    out.texts.push({ rect: q.cmd, top: `${name}${err}`.trim(), small: true, ink: true, fit: 18 });
  }
}

const LIVE: Record<TpmBlock['kind'], (d: tpmshow.TpmLiveDraw) => void> = {
  lpc: liveLpc,
  regs: liveRegs,
  seq: liveSeq,
  hash: liveHash,
  quote: liveQuote,
  vault: liveVault,
  ramport: liveRam,
  guard: liveGuard,
};

/** What a block shows now: the rectangles to light and the texts to put in them. `a` is its symbol's area. */
export function tpmLive(
  { b, a }: { b: Pick<TpmBlock, 'kind'>; a: Rect },
  s: tpmshow.TpmShow,
  opt: tpmgeom.TpmOpt,
): tpmshow.TpmLive {
  const out: tpmshow.TpmLive = { texts: [], lit: [] };
  LIVE[b.kind]({ a, s, opt, out });
  return out;
}
