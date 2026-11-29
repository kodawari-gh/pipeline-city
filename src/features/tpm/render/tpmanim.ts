// What moves on a module of the board's secure modules (`tpmview.ts`): the packets on the wires, the glow and the lit symbols (the padlocks are in
// `tpmlock.ts`).
import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as diepulse from '../../cpu/render/die/diepulse';
import { must } from '../../board/render/layout/geoBase';
import { TPM_KIND_COLOR } from './tpmart';
import { tpmLive } from './tpmlive';
import { REPLAY_HOP_MS } from './tpmplayer';
import { tpmRoute } from './tpmroute';
import * as tpmshow from './tpmshow';
import type { ModuleView } from './tpmbuild';

/** How long a hop of a live command's packet takes (ms): the module's own phases are far shorter than a frame. */
const LIVE_HOP_MS = 420;

/** What a frame is painted with: the theme and the replay's clock (ms). */
export interface Paint {
  T: Theme;
  now: number;
}

type Lit = Omit<tpmshow.TpmLive['lit'][number], 'color'> & { color: string };

/** What the symbols and the digits of a module show, as one string: it is redrawn only when this changes. */
export function frameSig(show: tpmshow.TpmShow | null, now: number, text: { text: boolean; detail: boolean }): string {
  const state = show
    ? [
        show.phase,
        Math.round(show.progress * 40),
        show.cmd,
        show.hashed,
        show.result,
        show.fault,
        show.range ? `${show.range.lo}-${show.range.hi}` : '-',
        show.sealed.length,
        show.guardedAccesses,
        show.done ? 1 : 0,
      ].join('|')
    : '-';
  const tick = Math.floor(now / (show?.busy === true ? 70 : 160));
  return `${state}|${tick}|${text.text ? 1 : 0}${text.detail ? 1 : 0}`;
}

/** Send the phase the command has reached along its route: a packet on each wire in turn, in the colour of the phase (once per phase). */
function fly(m: ModuleView, show: tpmshow.TpmShow, { T, now }: Paint): void {
  const { phase } = show;
  if (phase === 'idle') {
    m.sent = '';
    return;
  }
  const key = `${m.player.token}:${phase}`;
  if (m.sent === key) {
    return;
  }
  m.sent = key;
  const route = tpmRoute(m.geo.plan, show.cmd, phase);
  if (route.length === 0) {
    return;
  }
  const engine = tpmshow.ENGINE_OF[show.cmd],
    kind = engine === undefined ? undefined : m.geo.plan.blocks.find((b) => b.id === engine)?.kind;
  const phaseColors = { in: T.alu, out: T.st, work: T[TPM_KIND_COLOR[kind ?? 'seq']] };
  const color = phaseColors[phase];
  const total = show.replay ? REPLAY_HOP_MS : LIVE_HOP_MS,
    sp = (total * 0.9) / route.length,
    dur = Math.max(sp * 1.1, 200);
  for (const [i, h] of route.entries()) {
    const o = { id: h.link.id, lanes: h.link.lanes, pts: h.link.pts };
    const { packet, trail } = diepulse.packetOn(o, { reverse: h.reverse, t0: now + i * sp, dur, color });
    m.packets.push(packet);
    m.trails.set(h.link.id, trail);
  }
}

/** The blocks the command is in right now. */
function active(show: tpmshow.TpmShow | null): Map<string, number> {
  const out = new Map<string, number>();
  if (!show || show.phase === 'idle') {
    return out;
  }
  const engine = tpmshow.ENGINE_OF[show.cmd];
  if (show.phase === 'in' || show.phase === 'out') {
    out.set('lpc', 1);
    out.set('regs', 1);
    if (show.phase === 'out' && engine !== undefined) {
      out.set(engine, 0.5);
    }
  }
  out.set('seq', 1);
  if (show.phase === 'work' && engine !== undefined) {
    out.set(engine, 1);
    if (engine === 'hash') {
      out.set('ramport', 1);
    }
  }
  return out;
}

/** The blocks the command is in light up; the others fade. */
function stepGlow(T: Theme, m: ModuleView, show: tpmshow.TpmShow | null): void {
  const want = active(show);
  for (const [id, k] of want) {
    const block = must(
      m.geo.plan.blocks.find((b) => b.id === id),
      `TPM block ${id}`,
    );
    m.glow.set(id, { v: Math.min(1, (m.glow.get(id)?.v ?? 0) + 0.25 * k), color: T[TPM_KIND_COLOR[block.kind]] });
  }
  for (const [id, g] of m.glow) {
    if (!want.has(id)) {
      g.v *= 0.9;
      if (g.v < 0.02) {
        m.glow.delete(id);
      }
    }
  }
}

/** The digits of the symbols, written; the parts of them to light are returned. */
function liveSymbols(T: Theme, m: ModuleView, show: tpmshow.TpmShow | null): Lit[] {
  const lit: Lit[] = [],
    used = new Set<string>();
  if (show) {
    for (const { b, a } of m.areas) {
      const live = tpmLive({ b, a }, show, m.opt);
      for (const l of live.lit) {
        lit.push({ rect: l.rect, color: T[l.color], a: l.a });
      }
      const ct = m.cellTexts.get(b.id) ?? new diepulse.CellTexts(m.texts);
      m.cellTexts.set(b.id, ct);
      used.add(b.id);
      for (const [n, x] of live.texts.entries()) {
        ct.line(n, { text: x.top, rect: x.rect, color: x.ink === true ? T.ink : T.on, fit: x.fit });
      }
      ct.hideFrom(live.texts.length);
    }
  }
  for (const [id, ct] of m.cellTexts) {
    if (!used.has(id)) {
      ct.hideFrom(0);
    }
  }
  return lit;
}

function drawGlow(m: ModuleView): void {
  const byId = new Map(m.geo.plan.blocks.map((b) => [b.id, b]));
  const gg = m.glowG;
  gg.clear();
  for (const [id, g] of m.glow) {
    const b = byId.get(id);
    if (b) {
      box(gg, b.rect.x, b.rect.y, b.rect.w, b.rect.h, 3, {
        fill: g.color,
        fa: 0.14 * g.v,
        stroke: g.color,
        lw: 2.5,
        sa: 0.55 * g.v,
      });
    }
  }
}

/** The moving parts: packets on the wires, the glow of the blocks the command is in, the lit parts and digits of the symbols. */
export function animate(m: ModuleView, show: tpmshow.TpmShow | null, paint: Paint): void {
  const { T, now } = paint;
  if (show) {
    fly(m, show, paint);
  } else {
    m.packets = [];
    m.trails.clear();
    m.sent = '';
  }
  stepGlow(T, m, show);
  const lit = liveSymbols(T, m, show);
  drawGlow(m);
  m.litG.clear();
  for (const l of lit) {
    box(m.litG, l.rect.x, l.rect.y, l.rect.w, l.rect.h, 1.5, { fill: l.color, fa: l.a });
  }
  diepulse.drawTrails(m.trailG, m.trails, { now, zoom: 1 });
  m.packets = diepulse.drawPackets(m.packetG, m.packets, { now, zoom: 1, ink: T.ink });
}
