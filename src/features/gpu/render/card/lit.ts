import { box } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import * as diepulse from '../../../cpu/render/die/diepulse';
import { gpuGlyphArea, gpuGlyphLive, gpuHostLive } from '../glyph';
import { lightMemory } from './litmem';
import { light, textsOf } from './litpass';
import type { CardView } from './state';
import type { Pass } from './types';

// What the instruction on show lights in the symbols of a card (front end, host side, memory parts), then the paint of the lit layers.

/** Milliseconds an instruction takes to settle into a block's symbol. */
const WIPE_MS = 320;

/** The symbols of the front end: the program counter's digits, the word fetched, the decoded word and the control lines it raises. */
function lightFront(pass: Pass): void {
  const { c } = pass,
    { tick: t, snap: s } = c;
  const wall = performance.now(),
    born = new Map<string, number>();
  for (const b of c.plan.blocks) {
    if (b.kind !== 'pc' && b.kind !== 'fetch' && b.kind !== 'decode') {
      continue;
    }
    const a = gpuGlyphArea({ kind: b.kind, rect: b.rect });
    const sm = t.sms.find((x) => x.sm === (b.sm ?? 0));
    if (!a || !sm?.step || !s) {
      continue;
    }
    const k = `${b.id}:${s.launches}:${sm.index}`,
      at = c.born.get(k) ?? wall;
    born.set(k, at);
    const u = Math.min(1, (wall - at) / WIPE_MS),
      prog = u * u * (3 - 2 * u);
    const live = gpuGlyphLive(
      { id: b.id, kind: b.kind, label: b.kind === 'fetch' ? 'FETCH' : b.kind.toUpperCase(), rect: b.rect },
      a,
      { step: sm.step, prog },
    );
    light(pass, live.lit);
    const ct = textsOf(pass, b.id);
    for (const [n, x] of live.texts.entries()) {
      ct.set(n, { top: x.top, bottom: x.bottom, rect: x.rect, color: pass.T.on });
    }
    ct.hideFrom(live.texts.length);
  }
  c.born = born;
}

/** The host side: the link and the launch registers move while a launch crosses the link and the kernel runs. */
function lightHost(pass: Pass, now: number): void {
  const s = pass.c.snap;
  for (const b of pass.c.plan.blocks) {
    if (b.kind !== 'pcie' && b.kind !== 'launch') {
      continue;
    }
    const a = gpuGlyphArea({ kind: b.kind, rect: b.rect });
    if (!a || !s) {
      continue;
    }
    const live = gpuHostLive(b.kind, a, { phase: s.phase, lanes: s.lanes, launches: s.launches, ms: now });
    light(pass, live.lit);
    const ct = textsOf(pass, b.id);
    for (const [n, x] of live.texts.entries()) {
      ct.set(n, { top: x.top, bottom: x.bottom, rect: x.rect, color: pass.T.on });
    }
    ct.hideFrom(live.texts.length);
  }
}

/** The glow of the blocks, the lit cells, the wires and the packets. Nothing is drawn while all of them are still. */
function paintLit({ T, c, lit }: Pass, now: number): void {
  const busy = c.packets.length > 0 || c.glow.size > 0 || c.trails.size > 0 || lit.length > 0 || c.animating;
  if (!busy) {
    return;
  }
  c.animating = c.packets.length > 0 || c.glow.size > 0 || c.trails.size > 0;
  const byId = new Map(c.plan.blocks.map((b) => [b.id, b]));
  const gg = c.glowG;
  gg.clear();
  for (const [id, g] of c.glow) {
    const b = byId.get(id);
    if (b) {
      box(gg, b.rect.x, b.rect.y, b.rect.w, b.rect.h, 3, {
        fill: g.color,
        fa: 0.16 * g.v,
        stroke: g.color,
        lw: 2.5,
        sa: 0.55 * g.v,
      });
    }
  }
  c.litG.clear();
  for (const l of lit) {
    box(c.litG, l.rect.x, l.rect.y, l.rect.w, l.rect.h, 1.5, { fill: l.color, fa: l.a });
  }
  diepulse.drawTrails(c.trailG, c.trails, { now, zoom: 1 });
  c.packets = diepulse.drawPackets(c.packetG, c.packets, { now, zoom: 1, ink: T.ink });
}

/** The live symbols and lit layers of a card. `now`: the replay's clock; `seen`: the zoom the card is seen at. */
export function lightCard(T: Theme, c: CardView, { now, seen }: { now: number; seen: number }): void {
  const pass: Pass = { T, c, lit: [], used: new Set() };
  lightFront(pass);
  lightHost(pass, now);
  lightMemory(pass, seen);
  for (const [id, ct] of c.cellTexts) {
    if (!pass.used.has(id)) {
      ct.hideFrom(0);
    }
  }
  paintLit(pass, now);
}
