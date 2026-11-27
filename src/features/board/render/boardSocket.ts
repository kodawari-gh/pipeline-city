/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The CPU socket frame on the board drawing (empty-socket look; the package covers it when a CPU is installed).

import { box, disc } from '@/core/render/ink';
import * as scene from './boardScene';
import * as layout from './layout/layout';
import { PKG_PIN, PKG_ROW } from './layout/pins';

type Scene = scene.Scene;

function frame({ g, T, P }: Scene): void {
  const k = layout.PKG,
    e = layout.SOCKET_E;
  box(g, k.x - e, k.y - e, k.w + 2 * e, k.h + 2 * e, 90, { fill: P.dark, stroke: T.pin, lw: 10, fa: 0.8, sa: 0.55 });
  for (const [x, y] of [
    [k.x - e + 30, k.y - e + 30],
    [k.x + k.w + e - 30, k.y - e + 30],
    [k.x - e + 30, k.y + k.h + e - 30],
    [k.x + k.w + e - 30, k.y + k.h + e - 30],
  ] as const) {
    disc(g, x, y, 28, { fill: P.panel });
    g.moveTo(x - 15, y)
      .lineTo(x + 15, y)
      .moveTo(x, y - 15)
      .lineTo(x, y + 15)
      .stroke({ width: 5, color: T.pin, alpha: 0.7 });
  }
}

function lands({ g, T, solid }: Scene): void {
  const k = layout.PKG;
  for (let x = k.x + 90; x < k.x + k.w - 80; x += 36) {
    for (let y = k.y + 90; y < k.y + k.h - 80; y += 36) {
      g.rect(x, y, 14, 14);
      solid?.({ kind: 'lga', x: x + 7, y: y + 7, s: 12 });
    }
  }
  g.fill({ color: T.pin, alpha: 0.25 });
}

/** The socket's contact rows round the edge, where the package's pins land (and the lanes leave from: `pkgPads`). */
function contactRows({ g, T }: Scene): void {
  const k = layout.PKG;
  for (let r = 0; r < 3; r++) {
    const o = PKG_ROW + r * PKG_PIN;
    for (let x = k.x + 70; x <= k.x + k.w - 70; x += PKG_PIN) {
      g.rect(x - 5, k.y + o - 5, 10, 10);
      g.rect(x - 5, k.y + k.h - o - 5, 10, 10);
    }
    for (let y = k.y + 70; y <= k.y + k.h - 70; y += PKG_PIN) {
      g.rect(k.x + o - 5, y - 5, 10, 10);
      g.rect(k.x + k.w - o - 5, y - 5, 10, 10);
    }
  }
  g.fill({ color: T.pin, alpha: 0.4 });
}

/** Silkscreen corner brackets round the socket's keep-out, as a real board prints it (the arms stop short of the crystal under the south-west corner). */
function keepOut({ g, P }: Scene): void {
  const k = layout.PKG,
    d = layout.SOCKET_E + layout.SOCKET_KEEP;
  const kx0 = k.x - d,
    ky0 = k.y - d,
    kx1 = k.x + k.w + d,
    ky1 = k.y + k.h + d,
    bl = 100;
  for (const [bx, by, sx, sy] of [
    [kx0, ky0, 1, 1],
    [kx1, ky0, -1, 1],
    [kx0, ky1, 1, -1],
    [kx1, ky1, -1, -1],
  ] as const) {
    g.moveTo(bx + sx * bl, by)
      .lineTo(bx, by)
      .lineTo(bx, by + sy * bl);
  }
  g.stroke({ width: 7, color: P.silkHi, alpha: 0.45, join: 'round', cap: 'round' });
}

export function drawSocket(sc: Scene): void {
  const k = layout.PKG,
    e = layout.SOCKET_E;
  frame(sc);
  lands(sc);
  contactRows(sc);
  keepOut(sc);
  scene.silkText(sc, 'CPU_SOCKET · LGA-1337', { x: k.x - e, y: k.y - e - 36 });
}
