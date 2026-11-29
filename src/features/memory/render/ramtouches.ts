// The reaches the CPU made in the last moments, over the RAM map (ramview.ts): the cell of each lit and fading, a thread from the last one to the
// magnifier, and a bubble per resource the cores of a multicore die reach for.
/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import type * as pixiTypes from 'pixi.js';
import { coreColor } from '../../cpu/render/core/coretiles';
import type { RamMap } from '../../cpu/sim/pipesnap';
import { bubblesOf, coresText } from './rambubbles';
import type * as rambubblesTypes from './rambubbles';
import type { ChipSlot } from './ramlayout';
import { pageSpot, slotAt } from './ramspot';
import type * as ramspotTypes from './ramspot';
import { label } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';

type Text = pixiTypes.Text;
type Bubble = rambubblesTypes.Bubble;

export const TOUCH_MS = 700,
  MAX_TOUCHES = 8,
  MAX_CORE_TOUCHES = 48;
const MAX_BUBBLES = 6;

/** `core`: the logical core that reached for the address, on a multicore die (a single core has none: the cell lights, no bubble). */
export interface Touch {
  addr: number;
  kind: string;
  color: string;
  t: number;
  core?: number | undefined;
}

/** What a frame of the touches is drawn from. */
export interface TouchScene {
  T: Theme | null;
  map: RamMap | null;
  chips: ChipSlot[];
  touches: Touch[];
  /** The newest reach, and where the magnifier's thread meets it (null: no magnifier shows). */
  last: Touch | null;
  lensAt: { x: number; y: number } | null;
  zoom: number;
  /** Past the band zoom the bubbles say which cores and which resource. */
  words: boolean;
  wall: number;
}

/** A bubble's place over its spot: its middle, its radius, the foot of its stem and how strong it is (it fades with the age of its newest touch). */
interface Disc {
  cx: number;
  cy: number;
  r: number;
  foot: number;
  a: number;
}

/** The cell of a reach, outlined in its colour and fading; the last one is joined to the magnifier. */
function drawTouch(g: Graphics, s: TouchScene, t: Touch): void {
  const slot = slotAt(s.chips, t.addr);
  if (!slot) {
    return;
  }
  const a = 1 - (s.wall - t.t) / TOUCH_MS;
  const sp = pageSpot(slot, t.addr);
  g.rect(sp.x + 0.3, sp.y + 0.3, sp.sx - 0.6, sp.sy - 0.6)
    .fill({ color: t.color, alpha: 0.55 * a })
    .stroke({ width: Math.max(0.5, 1.4 / s.zoom), color: t.color, alpha: a });
  if (s.lensAt && t === s.last) {
    g.moveTo(sp.x + sp.sx / 2, sp.y + sp.sy)
      .lineTo(s.lensAt.x, s.lensAt.y)
      .stroke({ width: Math.max(0.4, 1.1 / s.zoom), color: t.color, alpha: 0.7 * a });
  }
}

/** Bigger for writes. */
function discOf(b: Bubble, spot: ramspotTypes.Spot, { zoom, wall }: TouchScene): Disc {
  const a = Math.max(0.3, 1 - (wall - b.t) / TOUCH_MS);
  const r = (7 / zoom) * (1 + Math.min(3, b.writes) * 0.12);
  return { cx: spot.x + spot.sx / 2, cy: spot.y - r * 1.7, r, foot: spot.y, a };
}

/** The ring of a bubble: the colour of each core on it (a split ring when several). */
function drawRing(g: Graphics, cores: Bubble['cores'], { cx, cy, r, a, width }: Disc & { width: number }): void {
  const n = cores.length;
  for (const [j, k] of cores.entries()) {
    const style = { width, color: coreColor(k.core), alpha: a };
    if (n === 1) {
      g.circle(cx, cy, r).stroke(style);
    } else {
      const a0 = -Math.PI / 2 + (j * 2 * Math.PI) / n,
        a1 = a0 + (2 * Math.PI) / n - 0.14;
      g.moveTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0))
        .arc(cx, cy, r, a0, a1)
        .stroke(style);
    }
  }
}

/** A bubble on its stem: ringed in the cores' colours, with a red outer ring when more than one core shares it. */
function drawBubble(
  g: Graphics,
  { T, zoom }: { T: Theme; zoom: number },
  { b, disc }: { b: Bubble; disc: Disc },
): void {
  const { cx, cy, r, foot, a } = disc;
  g.moveTo(cx, cy + r)
    .lineTo(cx, foot)
    .stroke({ width: Math.max(0.3, 1 / zoom), color: T.ink, alpha: 0.5 * a });
  g.circle(cx, cy, r).fill({ color: T.die, alpha: 0.92 * a });
  drawRing(g, b.cores, { ...disc, width: 2.4 / zoom });
  if (b.contended) {
    g.circle(cx, cy, r * 1.4).stroke({ width: Math.max(0.3, 1.2 / zoom), color: T.br, alpha: 0.85 * a });
  }
}

export class RamTouches {
  readonly g = new Graphics();
  /** The labels of the bubbles (pooled: a bubble's text is set while it lives). */
  readonly layer = new Container();
  private texts: Text[] = [];
  private drawn = false;

  /** For a new scene. */
  reset(): void {
    for (const t of this.texts) {
      t.destroy();
    }
    this.texts = [];
    this.g.clear();
  }

  draw(s: TouchScene): void {
    if (s.touches.length === 0) {
      if (this.drawn) {
        this.g.clear();
        this.hideTexts(0);
        this.drawn = false;
      }
      return;
    }
    this.g.clear();
    this.drawn = true;
    for (const t of s.touches.slice(-MAX_TOUCHES)) {
      drawTouch(this.g, s, t);
    }
    this.hideTexts(this.drawBubbles(s));
  }

  /**
   * One bubble per resource (a region of RAM) the cores reached for in the last moments, above the spot of its newest touch.
   * Returns how many labels it used.
   */
  private drawBubbles(s: TouchScene): number {
    const { T, map, zoom } = s;
    const byCore = s.touches.flatMap((t) =>
      t.core === undefined ? [] : [{ addr: t.addr, core: t.core, write: t.kind === 'store', t: t.t }],
    );
    if (!T || !map || byCore.length === 0) {
      return 0;
    }
    let used = 0;
    for (const b of bubblesOf(byCore, map.regions, MAX_BUBBLES)) {
      const slot = slotAt(s.chips, b.addr);
      if (!slot) {
        continue;
      }
      const disc = discOf(b, pageSpot(slot, b.addr), s);
      drawBubble(this.g, { T, zoom }, { b, disc });
      if (!s.words) {
        continue;
      }
      const t = this.text(used++, T);
      t.text = `${coresText(b.cores)}  ${b.label}`;
      t.style.fill = T.ink;
      t.scale.set(1 / zoom);
      t.position.set(disc.cx + disc.r * 1.7, disc.cy);
      t.alpha = disc.a;
      t.visible = true;
    }
    return used;
  }

  private text(i: number, T: Theme): Text {
    let t = this.texts[i];
    if (!t) {
      t = label('', 0, 0, 9, T.ink, { minPx: 4, weight: '700' });
      this.layer.addChild(t);
      this.texts[i] = t;
    }
    return t;
  }

  private hideTexts(from: number): void {
    for (const t of this.texts.slice(from)) {
      t.visible = false;
    }
  }
}
