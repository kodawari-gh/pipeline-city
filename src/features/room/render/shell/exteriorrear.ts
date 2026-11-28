/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The exterior's rear I/O plate (west): a panel with the external connectors cut into it, and the vents of what is inside.
import type { Graphics } from 'pixi.js';
import { IO_PORTS, IO_X } from '@/features/board/render/layout/boardlayout';
import { portProfile, shieldSheet } from '@/features/board/render/layout/ports';
import { box, label, lgrad } from '@/core/render/ink';
import * as layout from '@/features/board/render/layout/layout';
import { brush, exteriorTones } from './exteriorkit';
import { dimInk } from './exteriorbody';
import type * as kitTypes from './exteriorkit';
import type * as exteriorTypes from './exterior';

/** True if this board has the connector `id`. */
function fitted(f: exteriorTypes.ExteriorOpts['features'], id: string): boolean {
  if (id === 'eth') {
    return f.ethernetMbps > 0;
  }
  if (id === 'dp') {
    return f.displayPorts >= 2;
  }
  return id.startsWith('usb') ? Number(id.slice(3)) < f.usbPorts : true;
}

/** The two lights beside a network jack. */
function jackLights(g: Graphics, xs: number[], at: { y: number; edge: string }): void {
  for (const lx of xs) {
    g.circle(lx, at.y, 11).fill({ color: '#05070c' }).stroke({ width: 3, color: at.edge, alpha: 0.7 });
  }
}

const wall = () => ({ wallX: IO_X, wallW: layout.WALL_T, depth: layout.WALL_T - 24 });

/**
 * The rear panel from outside, in the same side profile as inside the case (ports.ts): the wall's sheet at the case's west edge and
 * each connector passing through it (only the part that sits in the wall shows, the glass hides the rest). Audio, ethernet (if the
 * board has it), HDMI, DisplayPort (if it has a second output), USB, and the jack of every NIC card.
 */
function rearIo({ g, T }: kitTypes.Art, o: exteriorTypes.ExteriorOpts) {
  const c = exteriorTones(T),
    f = o.features,
    q = layout.BR.io;
  shieldSheet(g, T, { x: IO_X + 14, y: q.y + 20, w: layout.WALL_T - 28, h: q.h - 40 });
  for (const p of IO_PORTS) {
    portProfile(g, T, { port: p, fitted: fitted(f, p.id), ...wall() });
  }
  const eth = IO_PORTS.find((p) => p.id === 'eth');
  if (f.ethernetMbps > 0 && eth) {
    jackLights(g, [eth.x + 50, eth.x + 110], { y: eth.y + eth.h / 2 + 36, edge: c.edge });
  }
  // NIC cards: their jack comes out of the rear wall at the height of the card's slot
  for (const i of o.nics ?? []) {
    const j = layout.nicJack(i);
    portProfile(g, T, {
      port: { id: `nic${i}`, kind: 'rj45', x: j.x, y: layout.nicY(i), w: j.w, h: j.h },
      fitted: true,
      ...wall(),
    });
    jackLights(g, [j.x + 50, j.x + 112], { y: j.y + j.h + 30, edge: c.edge });
  }
  // graphics cards: an HDMI port at the height of the card's slot
  for (const i of o.gpus ?? []) {
    const p = layout.gpuPort(i);
    portProfile(g, T, {
      port: { id: `gpu${i}`, kind: 'hdmi', x: p.x, y: p.y + p.h / 2, w: p.w, h: p.h },
      fitted: true,
      ...wall(),
    });
  }
}

/** The vents on the plate: the PSU's exhaust grille (the cases above the Mini), then the rear fan, slot covers and top fans inside. */
function vents({ g, c }: kitTypes.Art, x: number): void {
  if (layout.PSU_REAR_FAN) {
    for (let k = 0; k < 7; k++) {
      box(g, x, layout.PSU_REAR_FAN.y + 50 + k * 90, 120, 26, 13, { fill: c.cut, fa: 0.75 });
    }
  }
  for (let k = 0; k < Math.min(5, Math.floor((layout.REAR_FAN.h - 40) / 70)); k++) {
    box(g, x, layout.REAR_FAN.y + 60 + k * 70, 120, 26, 13, { fill: c.cut, fa: 0.75 });
  }
}

export function rearPlate(a: kitTypes.Art, o: exteriorTypes.ExteriorOpts): void {
  const { root, g, c, kind } = a,
    c0 = layout.CASE;
  const io = {
    x: c0.x + 30,
    y: layout.CASE_IN.y,
    w: layout.BR.io.x + layout.BR.io.w + 60 - (c0.x + 30),
    h: layout.CASE_GLASS.h,
  };
  if (kind !== 'matte') {
    g.roundRect(io.x, io.y, io.w, io.h, 30).fill(lgrad(c.mid, c.lo)).stroke({ width: 6, color: c.edge, alpha: 0.7 });
    brush(g, { x: io.x + 10, y: io.y + 10, w: io.w - 20, h: io.h - 20 }, { step: 40 });
  }
  rearIo(a, o);
  root.addChild(label('REAR I/O', io.x + 24, io.y + 70, 56, dimInk(kind), { head: true, a: 0.6 }));
  vents(a, io.x + 40);
}
