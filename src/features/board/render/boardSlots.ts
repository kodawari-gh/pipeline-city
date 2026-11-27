/* oxlint-disable unicorn/no-array-fill-with-reference-type -- Graphics.fill takes a fill style, it is not Array.fill */
// The board drawing's regulators, memory sockets and PCIe slots.

import { box, disc } from '@/core/render/ink';
import { BOARD_TIERS, pcieLabel } from '../sim/specs';
import { chip } from './boardParts';
import * as scene from './boardScene';
import * as connectorParts from './connectorParts';
import { must } from './layout/geoBase';
import type { Rect } from './layout/layout';
import { pcieFeed, slotLanding, slotTie } from './layout/pins';
import { dramPhaseArt, vrmPhaseArt } from './passiveParts';
import { slotArmour } from './skins';

type Scene = scene.Scene;

/** CPU VRM: PWM controller, the phases (a tier fills its own), power-good light. */
function cpuRegulator(sc: Scene): void {
  const { g, T, P, geo } = sc;
  const v = geo.vrm;
  chip(sc, geo.pwm, { legs: 6, pitch: 26, text: 'PWM', size: 46, accent: T.mul });
  disc(g, geo.vrmLed.x, geo.vrmLed.y, 20, { fill: P.dark, stroke: P.edge, lw: 5 }); // power-good light (lit by live.ts)
  for (const r of geo.vrmPhases) {
    vrmPhaseArt(sc, r, { empty: false, railY: geo.vrmRailY });
  }
  const phases = BOARD_TIERS[sc.tier]?.vrm.phases ?? 2;
  scene.silkText(sc, `VRM · CPU CORE · ${phases} PHASE`, { x: v.x + 440, y: v.y - 36 }); // east of the 8-pin's four runs
}

/** Memory VRM: a short row above the sockets. */
function memoryRegulator(sc: Scene): void {
  const v = sc.geo.dvrm;
  for (const r of sc.geo.dPhases) {
    dramPhaseArt(sc, r, sc.geo.dRailY);
  }
  const phases = BOARD_TIERS[sc.tier]?.ramVrm.phases ?? 2;
  scene.silkText(sc, `VRM · DRAM · ${phases} PHASE`, { x: v.x + 10, y: v.y - 36 });
}

/** The send pairs' coupling capacitors: a row of tiny pairs of parts across their traces, just short of the slot. */
function couplingCaps({ g }: Scene, r: Rect, pairs: number): void {
  for (const q of slotLanding(r, pairs, 'n').filter((p) => !p.far)) {
    for (const dx of [-3.2, 3.2]) {
      g.rect(q.x + dx - 2.6, r.y - 84, 5.2, 16).fill({ color: '#a98f6c' });
      g.rect(q.x + dx - 2.6, r.y - 84, 5.2, 3.5)
        .rect(q.x + dx - 2.6, r.y - 71.5, 5.2, 3.5)
        .fill({ color: '#d6d9dc' });
    }
  }
}

/** A slot's supply ties into the board's plane: a tab at its latch end, a stub to a patch of copper stitched with vias. */
function supplyTie({ g, P }: Scene, r: Rect, i: number): void {
  const f = pcieFeed(r),
    t = slotTie(r, i);
  g.moveTo(f[0] - 10, f[1]).lineTo(t.x, f[1]);
  g.stroke({ width: 18, color: P.pour, cap: 'butt' });
  box(g, t.x, t.y, t.w, t.h, 8, { fill: P.pour });
  for (let k = 0; k < 6; k++) {
    g.circle(t.x + 20 + (k % 3) * 35, t.y + 14 + Math.floor(k / 3) * 22, 5);
  }
  g.fill({ color: P.tent });
  box(g, f[0] - 22, f[1] - 14, 32, 28, 6, { fill: P.copper, fa: 0.9, stroke: P.edge, lw: 3, sa: 0.8 });
}

function pcieSlots(sc: Scene): void {
  const { g, P, geo } = sc;
  for (const [i, r] of geo.pcie.entries()) {
    const width = must(BOARD_TIERS[geo.tier]?.pcieWidths[i], 'slot width');
    connectorParts.pcieSlot(sc, r, {
      name: `PCIe ${pcieLabel(width)}${i === 0 ? ' · GPU' : ''}`,
      armor: slotArmour(geo.tier, i),
      big: i === 0,
    });
  }
  // (the CPU's slots only)
  for (const [i, r] of geo.pcie.entries()) {
    const link = must(geo.pcieLinks[i], 'slot link');
    if (link.cpu) {
      couplingCaps(sc, r, link.pairs);
    }
  }
  // every other slot's supply ties into the plane; the x16 slot's arrives on the rail `pwrpcie` from the 24-pin
  for (const [i, r] of geo.pcie.entries()) {
    if (i > 0) {
      supplyTie(sc, r, i);
    }
  }
  // the x16 slot's 12 V tab at its latch end, where the rail from the 24-pin arrives
  const [x16] = geo.pcie;
  if (x16) {
    const f = pcieFeed(x16);
    box(g, f[0] - 22, f[1] - 18, 44, 36, 8, { fill: P.copper, fa: 0.9, stroke: P.edge, lw: 4, sa: 0.8 });
  }
  // after the power tabs: the button stands above them
  for (const r of geo.pcie) {
    connectorParts.pcieRelease(sc, r);
  }
}

/** The regulators, the DIMM sockets and the PCIe slots. */
export function drawSlots(sc: Scene): void {
  cpuRegulator(sc);
  memoryRegulator(sc);
  for (const [i, d] of sc.geo.dimm.entries()) {
    connectorParts.dimmSocket(sc, d.rect, i);
  }
  pcieSlots(sc);
}
