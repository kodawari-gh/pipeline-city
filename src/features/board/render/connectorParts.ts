/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
import { box, label } from '@/core/render/ink';
import * as layout from './layout/layout';
import { IO_X } from './layout/boardlayout';
import { portProfile } from './layout/ports';
import * as pins from './layout/pins';
import { skinOf } from './skins';
import * as boardParts from './boardParts';

// The board's connectors: DIMM sockets, PCIe slots, power connectors, pin headers, SATA ports and the rear I/O. Same drawing rules as
// boardParts.ts.

/**
 * A DIMM socket: housing, centre slot with a key, and its two rows of solder joints down its length; the memory lanes come in from the CPU's
 * side and land on the west row (`dimmPinX`, `dimmPads`: the pads themselves are drawn over the lane ends). A latch at each end, the north one
 * beside the memory-voltage pad.
 */
export function dimmSocket(c: boardParts.Ctx, r: layout.Rect, n: number): void {
  const { g, P } = c,
    cx = r.x + r.w / 2,
    rows = Math.floor((r.h - 40) / 22);
  const joints = () => {
    for (let k = 0; k < rows; k++) {
      g.rect(cx - 50, r.y + 20 + k * 22, 10, 12).rect(cx + 40, r.y + 20 + k * 22, 10, 12);
    }
    g.fill({ color: P.via, alpha: 0.7 });
  };
  if (c.solid) {
    // the 3D view builds the housing, the stick stands in it (ram3d.ts): only what is on the board stays, the solder rows
    joints();
    c.labels.addChild(label(`DIMM_${n + 1}`, r.x + r.w, r.y - 62, 34, c.P.silk, { anchor: [1, 0.5] }));
    return;
  }
  const skin = skinOf(c.tier);
  joints();
  boardParts.shadow(c, { x: cx - 38, y: r.y, w: 76, h: r.h }, { r: 10, off: 8, a: 0.25 });
  box(g, cx - 38, r.y, 76, r.h, 10, { fill: skin.slot, stroke: P.edge, lw: 5 });
  box(g, cx - 10, r.y + 30, 20, r.h - 60, 4, { fill: P.dark });
  g.rect(cx - 12, r.y + r.h * 0.4 - 6, 24, 12).fill({ color: skin.slot }); // the key: a bar across the slot, off centre
  // the latches past each end, the north one clear of the memory-voltage pad (r.x + 36)
  for (const fy of [r.y - 24, r.y + r.h - 2]) {
    box(g, cx - 34, fy, 68, 26, 8, { fill: skin.latch, stroke: P.edge, lw: 4 });
    g.rect(cx - 22, fy + 10, 44, 6).fill({ color: P.silk, alpha: 0.4 });
  }
  c.labels.addChild(label(`DIMM_${n + 1}`, r.x + r.w, r.y - 62, 34, c.P.silk, { anchor: [1, 0.5] }));
}

/** A PCIe slot: housing, slot opening with a key, pins, a retention latch at the end, and the staggered SMT pads along both long edges. */
export function pcieSlot(c: boardParts.Ctx, r: layout.Rect, o: { name: string; armor: boolean; big: boolean }): void {
  const { g, P } = c,
    { name, armor, big } = o,
    skin = skinOf(c.tier);
  boardParts.shadow(c, r, { r: 10, off: 8, a: 0.25 });
  // (the steel armour round a slot: a bright rim, as the 3D builds it)
  box(g, r.x, r.y, r.w, r.h, 10, {
    fill: skin.slot,
    stroke: armor ? '#9aa3ae' : P.edge,
    lw: armor ? 6 : 5,
    sa: armor ? 0.8 : 1,
  });
  g.rect(r.x + 40, r.y + 16, r.w - 90, 26).fill({ color: P.dark });
  const keyX = r.x + Math.min(r.w * 0.2, 700);
  g.rect(keyX, r.y + 12, 18, 34).fill({ color: skin.slot });
  for (let k = 0; k < Math.floor((r.w - 110) / 20); k++) {
    g.rect(r.x + 52 + k * 20 - 4, r.y + 20, 8, 18);
  }
  g.fill({ color: P.via, alpha: 0.5 });
  // the pads: top row every 40 from x + 20, bottom row offset by 20 (the pins alternate sides); lanes land on the top ones
  for (let k = 0; k <= pins.pciePadMax(r); k++) {
    const x = pins.pciePadX(r, k);
    g.rect(x - 7, r.y - 11, 14, 24).rect(x + 13, r.y + r.h - 13, 14, 24);
  }
  g.fill({ color: P.via, alpha: 0.5 });
  box(g, r.x + r.w - 6, r.y + 6, 50, r.h - 12, 8, { fill: skin.latch, stroke: P.edge, lw: 4 });
  if (armor) {
    g.rect(r.x + 14, r.y + 4, r.w - 28, 4).fill({ color: '#ffffff', alpha: 0.12 });
  }
  c.labels.addChild(label(name, r.x, r.y - 36, big ? 38 : 34, P.silk));
}

/**
 * A slot's release button: a raised thumb tab on the latch (it rocks the hook out of the card's notch), with grip ridges and a shadow on the
 * board. Drawn after the slot's power tab, over it: the tab is a pad on the board, the button stands above.
 */
export function pcieRelease(c: boardParts.Ctx, r: layout.Rect): void {
  const { g, P } = c,
    bx = r.x + r.w + 2,
    by = r.y + r.h / 2 - 12,
    w = 40,
    h = 52;
  boardParts.shadow(c, { x: bx, y: by, w, h }, { r: 10, off: 9, a: 0.4 });
  box(g, bx, by, w, h, 10, { fill: skinOf(c.tier).latch, stroke: P.edge, lw: 4 });
  g.rect(bx + 5, by + 4, w - 10, 5).fill({ color: P.silkHi, alpha: 0.35 }); // the lit top edge
  for (let k = 0; k < 3; k++) {
    g.rect(bx + 9, by + 21 + k * 9, w - 18, 4);
  }
  g.fill({ color: P.silk, alpha: 0.4 });
}

interface PowerConnSpec {
  cols: number;
  rows: number;
  name: string;
  mouth: 'e' | 'n';
  a?: number;
  /** Where the name goes: x, y, x anchor. */
  nameAt?: [number, number, number];
}

/** Queue the cavities of a power connector; the caller fills. */
function powerCavities(c: boardParts.Ctx, r: layout.Rect, o: PowerConnSpec) {
  const { g } = c,
    { cols, rows } = o,
    horizontal = o.mouth === 'n'; // 8-pin: cavities in `cols` along x and `rows` along y
  // every cavity is the same size on both connectors (a real EPS plug has the 24-pin's pitch and cavities), centred in its cell
  const pw = 70,
    ph = horizontal ? Math.min(60, (r.h - 60) / rows - 14) : Math.min(60, (r.h - 60) / cols - 18);
  if (horizontal) {
    const cw = (r.w - 80) / cols,
      ch = (r.h - 60) / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        g.rect(r.x + 40 + (i + 0.5) * cw - pw / 2, r.y + 38 + (j + 0.5) * ch - ph / 2, pw, ph);
      }
    }
    return;
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      g.rect(r.x + 40 + j * 110, r.y + 30 + i * ((r.h - 60) / rows) + 6, pw, ph);
    }
  }
}

/** A power connector: housing with a grid of cavities, a latch ridge on the open side. */
export function powerConn(c: boardParts.Ctx, r: layout.Rect, o: PowerConnSpec): void {
  const { g, P } = c,
    a = o.a ?? 1;
  boardParts.shadow(c, r, { r: 14, off: 10, a: 0.28 });
  box(g, r.x, r.y, r.w, r.h, 14, { fill: P.sub, stroke: P.via, lw: 6, fa: a, sa: a * 0.8 });
  powerCavities(c, r, o);
  g.fill({ color: P.via, alpha: 0.8 * a });
  // latch ridge
  if (o.mouth === 'n') {
    g.rect(r.x + 20, r.y + 8, r.w - 40, 8).fill({ color: P.silkHi, alpha: 0.4 * a });
  } else {
    g.rect(r.x + r.w - 20, r.y + 20, 8, r.h - 40).fill({ color: P.silkHi, alpha: 0.4 * a });
  }
  const at = o.nameAt ?? [r.x + r.w, r.y - 34, 1];
  c.labels.addChild(label(o.name, at[0], at[1], 32, P.silk, { a, anchor: [at[2], 0.5] }));
}

/** A pin header (cols x rows, 0.1 inch pitch): body, gold pins (but the `key` pin), a pin-1 mark, its name above. */
export function header(
  c: boardParts.Ctx,
  o: { x: number; y: number; cols: number; rows: number; name: string; key?: readonly [number, number] },
): layout.Rect {
  const { g, P } = c,
    { x, y, cols, rows, name, key } = o,
    pitch = pins.HDR_PITCH,
    w = cols * pitch + 24,
    h = rows * pitch + 24;
  box(g, x, y, w, h, 8, { fill: P.dark, stroke: P.edge, lw: 4 });
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (i !== key?.[0] || j !== key[1]) {
        g.rect(x + 12 + i * pitch + 10, y + 12 + j * pitch + 10, 28, 28);
        c.solid?.({ kind: 'pin', x: x + 12 + i * pitch + 24, y: y + 12 + j * pitch + 24, s: 12 });
      }
    }
  }
  g.fill({ color: c.T.pin, alpha: 0.75 });
  g.poly([x + 4, y - 12, x + 22, y - 12, x + 4, y - 30]).fill({ color: P.silkHi, alpha: 0.6 });
  c.labels.addChild(label(name, x, y - 46, 28, P.silk, { anchor: [0, 0.5] }));
  return { x, y, w, h };
}

/** A SATA port (mouth east): housing, the L-shaped opening with its key, the pin row, a latch lip. */
export function sataPortArt(c: boardParts.Ctx, p: layout.Rect, o: { i: number; live: boolean }): void {
  const { g, P } = c,
    a = o.live ? 1 : 0.35;
  boardParts.shadow(c, p, { r: 10, off: 8, a: 0.25 * a });
  box(g, p.x, p.y, p.w, p.h, 10, { fill: P.sub, stroke: P.edge, lw: 5, fa: a, sa: a });
  g.poly([
    p.x + 150,
    p.y + 20,
    p.x + p.w - 20,
    p.y + 20,
    p.x + p.w - 20,
    p.y + p.h - 20,
    p.x + 150,
    p.y + p.h - 20,
    p.x + 150,
    p.y + p.h - 52,
    p.x + 210,
    p.y + p.h - 52,
    p.x + 210,
    p.y + 52,
    p.x + 150,
    p.y + 52,
  ]).fill({ color: P.dark, alpha: a });
  for (let k = 0; k < 7; k++) {
    g.rect(p.x + 56 + k * 12, p.y + 20, 6, 20);
  }
  g.fill({ color: P.via, alpha: 0.55 * a });
  g.rect(p.x + p.w - 8, p.y + 14, 10, p.h - 28).fill({ color: P.silk, alpha: 0.35 * a });
  // the solder tails on the west edge (the three signal lanes land on them; the housing's own pins sit behind)
  for (const dy of [-26, 0, 26]) {
    g.rect(p.x - 12, p.y + p.h / 2 + dy - 8, 30, 16);
  }
  g.fill({ color: P.via, alpha: 0.7 * a });
  c.labels.addChild(label(`SATA${o.i}`, p.x + p.w / 2, p.y - 24, 30, P.silk, { anchor: [0.5, 0.5], a }));
}

/**
 * A rear I/O connector in side profile (ports.ts): mouth facing west at the wall's outer face, the body running east through the
 * wall's opening into the case. A connector the board does not carry is an empty, covered opening.
 */
export function ioConnector(c: boardParts.Ctx, p: pins.IoPort, fitted: boolean): void {
  portProfile(c.g, c.T, { port: p, fitted, wallX: IO_X, wallW: layout.WALL_T });
}
