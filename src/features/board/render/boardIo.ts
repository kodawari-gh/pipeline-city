/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The board drawing's edges: the SATA ports, the power connectors, the battery, the rear I/O and the chips behind it.

import { box, disc, label } from '@/core/render/ink';
import { BOARD_TIERS } from '../sim/specs';
import { chip } from './boardParts';
import * as scene from './boardScene';
import * as connectorParts from './connectorParts';
import { IO_PORTS, ioPort } from './layout/boardlayout';
import { must } from './layout/geoBase';
import { cap } from './passiveParts';

type Scene = scene.Scene;
type Features = (typeof BOARD_TIERS)[number]['features'];

/** SATA: ports on the east edge, mouths facing east (the drive cables come from the bay). */
function sata(sc: Scene): void {
  const { g, P, geo } = sc;
  const live = BOARD_TIERS[sc.tier]?.slots.sata ?? 0;
  // stacked ports share a housing (pairs), the way the real connectors come
  for (let i = 0; i + 1 < geo.sata.length; i += 2) {
    const a = must(geo.sata[i], 'SATA port'),
      b = must(geo.sata[i + 1], 'SATA port');
    box(g, a.x - 12, a.y - 12, a.w + 24, b.y + b.h - a.y + 24, 14, {
      fill: P.sub,
      fa: 0.5,
      stroke: P.edge,
      lw: 4,
      sa: 0.5,
    });
  }
  for (const [i, p] of geo.sata.entries()) {
    connectorParts.sataPortArt(sc, p, { i, live: i < live });
  }
}

function powerPlugs(sc: Scene): void {
  const { geo } = sc;
  connectorParts.powerConn(sc, geo.atx, { cols: 2, rows: 12, name: 'ATX 24-PIN', mouth: 'e' });
  // filter capacitors beside the 24-pin
  for (let k = 0; k < (sc.tier === 0 ? 2 : 3); k++) {
    cap(sc, { x: geo.atx.x - 140, y: geo.atx.y + 330 + k * 190, r: 62 });
  }
  connectorParts.powerConn(sc, geo.cpw, {
    cols: 4,
    rows: 2,
    name: 'CPU 8-PIN',
    mouth: 'n',
    nameAt: [geo.cpw.x, geo.cpw.y + geo.cpw.h + 44, 0],
  });
}

function battery({ g, P, labels, geo }: Scene): void {
  const b = geo.bat,
    cx = b.x + b.w / 2,
    cy = b.y + b.h / 2,
    r = b.w / 2;
  disc(g, cx + 8, cy + 12, r, { fill: '#000000', fa: 0.25 });
  disc(g, cx, cy, r, { fill: P.panel, stroke: P.edge, lw: 8 });
  disc(g, cx, cy, r * 0.62, { stroke: P.edge, lw: 6 });
  labels.addChild(label('CR2032', cx, cy, r < 130 ? 34 : 44, P.silk, { anchor: [0.5, 0.5], weight: '700' }));
}

/** Whether the tier has the port. */
function fitted(id: string, feat: Features): boolean {
  if (id === 'eth') {
    return feat.ethernetMbps > 0;
  }
  if (id === 'dp') {
    return feat.displayPorts >= 2;
  }
  return !id.startsWith('usb') || Number(id.slice(3)) < feat.usbPorts;
}

function portNames({ P, labels }: Scene, feat: Features): void {
  const tag = (t: string, id: string, a = 0.7): void => {
    const p = ioPort(id);
    labels.addChild(label(t, p.x + p.w / 2, p.y, 28, P.silkHi, { anchor: [0.5, 0.5], a }));
  };
  tag('HDMI', 'hdmi', 0.85);
  if (feat.displayPorts >= 2) {
    tag('DP', 'dp');
  }
  for (const [i, p] of IO_PORTS.filter((o) => o.kind === 'usb').entries()) {
    if (i < feat.usbPorts) {
      labels.addChild(
        label(`USB ${i + 1}`, p.x + p.w / 2 - 40, p.y + 30, 24, P.silkHi, { anchor: [0.5, 0.5], a: 0.6 }),
      );
    }
  }
}

function ethernet({ g, P, labels }: Scene, feat: Features): void {
  const eth = ioPort('eth');
  if (feat.ethernetMbps <= 0) {
    labels.addChild(label('ETH · none', eth.x + 40, eth.y, 30, P.silk, { anchor: [0, 0.5], a: 0.6 }));
    return;
  }
  // link / activity wells, lit live (net.ts)
  for (const lx of [eth.x + 50, eth.x + 112]) {
    disc(g, lx, eth.y + eth.h / 2 + 30, 11, { fill: P.dark, stroke: P.edge, lw: 3 });
  }
  const name = feat.ethernetMbps >= 1000 ? 'ETH 1G' : `ETH ${feat.ethernetMbps}M`;
  labels.addChild(label(name, eth.x + 150, eth.y + eth.h / 2 + 30, 28, P.silkHi, { anchor: [0, 0.5] }));
}

/** Rear I/O (west edge): the shield plate flush with the case's rear panel, the connectors on it with their mouths facing west. */
function rearIo(sc: Scene): void {
  const q = sc.geo.io;
  const feat = BOARD_TIERS[sc.tier]?.features ?? { ethernetMbps: 0, usbPorts: 1, displayPorts: 1 };
  for (const p of IO_PORTS) {
    connectorParts.ioConnector(sc, p, fitted(p.id, feat));
  }
  portNames(sc, feat);
  ethernet(sc, feat);
  scene.silkText(sc, 'REAR I/O', { x: q.x + 6, y: q.y - 36 });
}

/** The audio codec (seven legs: the jacks' lanes leave from the 1st, 4th and 7th), the USB hub and the PHY, all with their legs on the lanes. */
function ioChips(sc: Scene): void {
  const { T, geo } = sc;
  chip(sc, geo.codec, { legs: 7, pitch: 26, text: 'CODEC', size: 36, accent: T.mul });
  // the audio capacitors above the codec
  for (let k = 0; k < 3; k++) {
    cap(sc, { x: geo.codec.x + 50 + k * 66, y: geo.codec.y - 90, r: 26 }, T.ld);
  }
  chip(sc, geo.hub, { legs: 8, pitch: 26, text: 'I/O HUB', size: 34, accent: T.mul });
  if (geo.phy) {
    chip(sc, geo.phy, { legs: 8, pitch: 26, text: 'PHY', size: 40, accent: T.mul });
  }
}

export function drawIo(sc: Scene): void {
  sata(sc);
  powerPlugs(sc);
  battery(sc);
  rearIo(sc);
  ioChips(sc);
}
