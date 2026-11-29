/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// M.2 2280 on the board drawing: the 3.3 V tie, the socket at the west end (its mouth keyed for an M-key stick), the stick's outline
// printed on the board with its name (a fitted stick covers them), threaded holes for 42 and 60 mm sticks, the standoff for an 80 mm one.

import { box, disc, label } from '@/core/render/ink';
import { shadow } from './boardParts';
import type { Scene } from './boardScene';
import { must } from './layout/geoBase';
import type { Rect } from './layout/layout';
import { m2Contacts, m2Socket, m2Standoffs, m2Stick, m2Tie } from './layout/pins';

const LENGTHS = ['2242', '2260', '2280'];

function socket(sc: Scene, m: Rect, n: number): void {
  const { g, P, labels } = sc;
  shadow(sc, m, { r: 12, off: 8, a: 0.2 });
  box(g, m.x, m.y, m.w, m.h, 12, { fill: P.sub, stroke: P.edge, lw: 5 });
  const so = m2Socket(m),
    st = m2Stick(m);
  box(g, so.x, so.y, so.w, so.h, 8, { fill: P.dark, stroke: P.edge, lw: 4 });
  box(g, so.x + 56, so.y + 22, 16, so.h - 44, 4, { fill: '#000000', fa: 0.55 }); // the mouth
  g.rect(so.x + 54, st.y + st.h * 0.74, 20, 30).fill({ color: P.edge }); // the M key's ridge
  for (const [cx, cy] of m2Contacts(m)) {
    g.rect(cx - 20, cy - 5, 70, 10);
  }
  g.fill({ color: P.via, alpha: 0.6 });
  box(g, st.x + 70, st.y, st.w - 70, st.h, 10, { stroke: P.silk, lw: 4, sa: 0.3 });
  labels.addChild(label(`M2_${n} · PCIe x4`, st.x + 160, m.y + m.h / 2, 38, P.silk, { anchor: [0, 0.5], a: 0.6 }));
}

function standoffs({ g, P, labels }: Scene, m: Rect): void {
  for (const [k, [sx, sy]] of m2Standoffs(m).entries()) {
    if (k < 2) {
      disc(g, sx, sy, 24, { fill: P.dark, stroke: P.pour, lw: 6 });
      disc(g, sx, sy, 10, { fill: '#000000', fa: 0.6 });
    } else {
      disc(g, sx, sy, 36, { fill: P.panel, stroke: P.edge, lw: 6 });
      disc(g, sx, sy, 14, { fill: P.dark });
    }
    const name = must(LENGTHS[k], 'stick length');
    labels.addChild(label(name, sx, sy + (k < 2 ? 56 : 64), 22, P.silk, { anchor: [0.5, 0.5], a: 0.6 }));
  }
}

/** The 3.3 V tie into the plane, west of the housing's north end. */
function tie({ g, P, labels }: Scene, m: Rect): void {
  const mt = m2Tie(m);
  box(g, mt.x, mt.y, mt.w, mt.h, 6, { fill: P.pour });
  for (let k = 0; k < 4; k++) {
    g.circle(mt.x + mt.w / 2, mt.y + 16 + k * 23, 5);
  }
  g.fill({ color: P.tent });
  labels.addChild(label('3V3', mt.x + mt.w / 2, mt.y + mt.h + 20, 20, P.silk, { anchor: [0.5, 0.5], a: 0.7 }));
}

export function drawM2(sc: Scene): void {
  for (const [i, m] of sc.geo.m2.entries()) {
    socket(sc, m, i + 1);
    standoffs(sc, m);
    tie(sc, m);
  }
}
