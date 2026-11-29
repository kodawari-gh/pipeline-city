// The magnifier beside the address the CPU touched last (ramview.ts): the words around it, as code (the instructions) or data (words and text).
/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { Container, Graphics } from 'pixi.js';
import type * as pixiTypes from 'pixi.js';
import { opClass } from '../../cpu/render/die/diemotion';
import type * as diemotionTypes from '../../cpu/render/die/diemotion';
import type { RamMap } from '../../cpu/sim/pipesnap';
import { lensRows } from './ramlayout';
import type * as ramlayoutTypes from './ramlayout';
import { pageSpot, slotAt } from './ramspot';
import { vmNote, vmSig } from './ramtext';
import type { Touch } from './ramtouches';
import { label, mix } from '@/core/render/ink';
import type { Theme } from '@/core/render/theme';
import { DEVICE_LOD, SHOWN, bandAlpha, onBand } from '@/core/render/lod/lod';

type Text = pixiTypes.Text;
type ChipSlot = ramlayoutTypes.ChipSlot;
type LensRow = ramlayoutTypes.LensRow;

const LENS_ROWS = 9,
  LINE = 11,
  NOTE_LINES = 2,
  NOTE_Y = 16 + LENS_ROWS * LINE + 8;
export const LENS_W = 310,
  LENS_H = NOTE_Y + NOTE_LINES * 9 + 14;
const OP_CLASSES: diemotionTypes.OpClass[] = ['alu', 'ld', 'st', 'mul', 'br', 'sys'];

const classColors = (T: Theme): Record<diemotionTypes.OpClass, string> => ({
  alu: T.alu,
  ld: T.ld,
  st: T.st,
  mul: T.mul,
  br: T.br,
  sys: T.mute,
});

/** What a frame of the magnifier is drawn from. */
export interface LensScene {
  T: Theme | null;
  map: RamMap | null;
  chips: ChipSlot[];
  /** The newest reach (null: none yet). */
  last: Touch | null;
  zoom: number;
  /** The zoom the sticks are seen at. */
  seen: number;
  /** Changes whenever the memory or its regions do. */
  memSig: string;
  wall: number;
}

/** What the magnifier reads: the address, as which kind of reach and in which colour. */
interface LensView {
  T: Theme;
  map: RamMap;
  addr: number;
  color: string;
  kind: string;
}

/** What the magnifier reads with no recent reach: the app's first byte, else the first region's. */
const restAddr = (map: RamMap): number => map.regions.find((r) => r.kind === 'app')?.lo ?? map.regions[0]?.lo ?? 0;

export class RamLens {
  readonly root = new Container();
  /** Where the magnifier's thread meets it (world). */
  at: { x: number; y: number } | null = null;
  private readonly g = new Graphics();
  private rows: Text[] = [];
  private title: Text | null = null;
  private tag: Text | null = null;
  private note: Text | null = null;
  private key: Text[] = [];
  private sig = '';

  constructor() {
    this.root.addChild(this.g);
  }

  /** For a new scene. */
  reset(): void {
    for (const t of [...this.rows, this.title, this.tag, this.note, ...this.key]) {
      t?.destroy();
    }
    this.rows = [];
    this.title = null;
    this.tag = null;
    this.note = null;
    this.key = [];
    this.sig = '';
    this.g.clear();
    this.root.visible = false;
  }

  draw(s: LensScene): void {
    const { T, map } = s;
    const fade = bandAlpha(s.seen, onBand(DEVICE_LOD.ram.lens));
    this.root.visible = T !== null && map !== null && fade > SHOWN;
    this.root.alpha = fade;
    if (!this.root.visible || !T || !map) {
      return;
    }
    const focus = s.last && s.wall - s.last.t < 9000 ? s.last : null;
    const addr = focus?.addr ?? restAddr(map);
    const slot = slotAt(s.chips, addr);
    if (!slot) {
      this.root.visible = false;
      return;
    }
    const color = focus?.color ?? T.alu;
    this.place(slot, addr, s.zoom);
    const sig = `${addr}|${s.memSig}|${color}|${focus?.kind ?? ''}|${vmSig(map)}`;
    if (sig === this.sig) {
      return;
    }
    this.sig = sig;
    this.paint({ T, map, addr, color, kind: focus?.kind ?? 'program' });
  }

  /** Sized so its text stays about 14 px on the screen, beside the line it reads: below it when the line is in the upper half of its chip, else above. */
  private place(slot: ChipSlot, addr: number, z: number): void {
    const k = Math.min(1.05, 1.75 / z);
    const sp = pageSpot(slot, addr);
    const rc = slot.rect;
    const below = sp.y < rc.y + rc.h / 2;
    const gap = 6 + 8 / z,
      top = below ? sp.y + sp.sy + gap : sp.y - gap - LENS_H * k;
    const cx = rc.x + rc.w / 2;
    this.root.scale.set(k);
    this.root.position.set(cx - (LENS_W * k) / 2, top);
    this.at = { x: cx, y: below ? top : top + LENS_H * k };
  }

  private paint(v: LensView): void {
    const rows = lensRows(v.map.image, v.map.regions, { addr: v.addr, count: LENS_ROWS });
    this.g.clear();
    this.g
      .roundRect(0, 0, LENS_W, LENS_H, 5)
      .fill({ color: mix(v.T.die, v.T.bg, 0.35), alpha: 0.97 })
      .stroke({ width: 1.4, color: v.color, alpha: 0.95 });
    this.paintHead(v, rows.find((x) => x.current)?.region ?? null);
    this.paintKey(v.T);
    for (const [i, row] of rows.entries()) {
      this.paintRow(v, row, i);
    }
    for (const t of this.rows.slice(rows.length)) {
      t.visible = false;
    }
  }

  private add(t: Text): Text {
    this.root.addChild(t);
    return t;
  }

  /** The text at `i` of a pool, made the first time it is asked for. */
  private pooled(pool: Text[], i: number, make: () => Text): Text {
    const found = pool[i];
    if (found) {
      return found;
    }
    const t = this.add(make());
    pool[i] = t;
    return t;
  }

  /** The name of the region, the kind of reach and its address, and what the page tables say. */
  private paintHead({ T, map, addr, color, kind }: LensView, region: LensRow['region']): void {
    this.title ??= this.add(label('', 8, 8, 9, T.ink, { minPx: 4, weight: '700' }));
    this.tag ??= this.add(label('', LENS_W - 8, 8, 8, color, { minPx: 4, anchor: [1, 0.5], weight: '700' }));
    this.title.text = region ? region.name : 'RAM';
    this.title.style.fill = T.ink;
    this.tag.text = `${kind.toUpperCase()}  @0x${(addr & ~3).toString(16).padStart(4, '0')}`;
    this.tag.style.fill = color;
    this.note ??= this.add(label('', 8, NOTE_Y, 7, T.mute, { minPx: 4, anchor: [0, 0], align: 'left' }));
    this.note.position.set(8, NOTE_Y);
    this.note.text = vmNote(map, addr);
    this.note.style.fill = T.mute;
  }

  /** The key to the pills: what kind of instruction each colour is. */
  private paintKey(T: Theme): void {
    const colors = classColors(T);
    for (const [i, cls] of OP_CLASSES.entries()) {
      const t = this.pooled(this.key, i, () => label('', 0, 0, 7, T.mute, { minPx: 4, anchor: [0, 0.5] }));
      t.text = '';
      t.style.fill = colors[cls];
      this.g.roundRect(8 + 18 * i, LENS_H - 11, 12, 5, 2).fill({ color: colors[cls] });
    }
  }

  private paintRow({ T, color }: LensView, row: LensRow, i: number): void {
    const y = 16 + i * LINE;
    if (row.current) {
      this.g.rect(3, y, LENS_W - 6, LINE).fill({ color, alpha: 0.3 });
    }
    // a pill per instruction: its class, so a code area reads at a glance as mostly arithmetic, loads, branches...
    if (row.code && row.text) {
      const [op = ''] = row.text.split(' ');
      this.g.roundRect(6, y + 2, 8, LINE - 4, 3).fill({ color: classColors(T)[opClass(op)] });
    }
    const t = this.pooled(this.rows, i, () => label('', 20, y + LINE / 2, 8, T.ink, { minPx: 4 }));
    t.position.set(20, y + LINE / 2);
    t.text = `${row.addr.toString(16).padStart(4, '0')}  ${row.hex}  ${row.text}`;
    t.style.fill = row.code || row.current ? T.ink : T.mute;
    t.visible = true;
  }
}
