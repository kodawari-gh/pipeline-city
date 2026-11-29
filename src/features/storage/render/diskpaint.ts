// What is drawn on one drive's node (`disknodes.ts`) in `diskview.ts`: the still picture, the tiers of the level of detail, the counters.

import type { StorageSnap } from '@/worker/game/types';
import type { Theme } from '@/core/render/theme';
import { drawCounters } from './diskcounters';
import * as diskData from './diskdata';
import type { DriveView } from './disknodes';
import type { cardText } from '@/core/render/lod/lodcard';
import * as diskArt from './diskart';
import * as planCells from './diskplan';

/** Fades the tiers of a drive on screen. */
export function showTiers(
  d: DriveView,
  arch: number,
  { ta, da, showText, showDetail }: ReturnType<typeof cardText>,
): void {
  // the map is the main picture until the architecture comes over it (a flash drive swaps its flat grid for the dies; a platter stays)
  d.mapG.alpha = d.plan.platter ? 1 : 1 - arch;
  d.arch.alpha = arch;
  d.arch.visible = arch > 0.02;
  d.names.visible = showText && arch > 0.02;
  d.names.alpha = ta * arch;
  d.subs.visible = showDetail && arch > 0.02;
  d.subs.alpha = da * arch;
  d.panel.visible = showDetail;
  d.panel.alpha = da;
}

/** What the still picture depends on: when it changes, the bar, the map and the architecture are drawn again. */
function stillSig(s: StorageSnap, head: number, archOn: boolean): string {
  const runsSig = s.fs.runs.reduce(
    (n, r) => (n * 31 + r.start * 7 + r.len * 3 + r.file + Number(r.filled) + r.kind.length) >>> 0,
    17,
  );
  return [
    runsSig,
    s.usedBytes,
    s.wearPct,
    s.badGroups,
    s.lostBlocks,
    Number(s.burnt),
    Number(planCells.dimmed(s)),
    s.wear.length,
    Math.round(head * 20),
    s.queued,
    Number(s.busy),
    Number(archOn),
  ].join('|');
}

/** A burnt drive: a red cross over the cutaway. */
function cross(T: Theme, d: DriveView): void {
  const { w, h } = d.plan;
  d.mapG
    .moveTo(w * 0.2, h * 0.2)
    .lineTo(w * 0.8, h * 0.8)
    .moveTo(w * 0.8, h * 0.2)
    .lineTo(w * 0.2, h * 0.8)
    .stroke({ width: h * 0.04, color: T.bad, alpha: 0.85, cap: 'round' });
}

/** The still picture: the fill bar, the capacity map, the architecture's data and, on a burnt drive, the cross. */
function repaint(T: Theme, d: DriveView, s: StorageSnap): void {
  const totalBlocks = s.capacityBytes / 256;
  const data: diskData.DataCtx = {
    owners: new Map(s.fs.files.filter((f) => f.kind === 'dataset').map((f) => [f.id, planCells.ownerSlot(f.owner)])),
    dim: planCells.dimmed(s),
    burnt: s.burnt,
  };
  d.cells = planCells.cellsOf(s.fs.runs, totalBlocks, s.wear);
  const scene = { kind: d.kind, plan: d.plan, cells: d.cells, data };
  const live: diskData.ArchLive = {
    headLba: s.headLba,
    totalBlocks,
    track: d.play.track,
    queued: s.queued,
    depth: s.queueDepth,
    busy: s.busy,
  };
  const { w, h } = d.body;
  diskArt.drawBar(d.bar, T, { w, h, used: s.usedBytes, cap: s.capacityBytes, burnt: s.burnt });
  diskData.drawMap(d.mapG, T, scene);
  diskData.drawArch(d.dataG, T, { ...scene, live });
  if (s.burnt) {
    cross(T, d);
  }
}

/** How fast the platter turns, in radians a second. */
function spinSpeed(s: StorageSnap): number {
  if (s.busy) {
    return 9;
  }
  return s.burnt ? 0 : 2;
}

/** What shows of a drive this frame. */
interface Shown {
  stepMs: number;
  detail: boolean;
  archOn: boolean;
}

/** Draws what moved on a drive on screen: the still picture when it changed, the platter, the live work and the counters. */
export function redraw(T: Theme, d: DriveView, { stepMs, detail, archOn }: Shown): void {
  const s = d.snap;
  if (!s) {
    return;
  }
  // the arm is where the commands put it
  const head = d.play.track;
  const sig = stillSig(s, head, archOn);
  if (sig !== d.sig) {
    d.sig = sig;
    repaint(T, d, s);
  }
  if (d.plan.platter) {
    // a hard disk that is on keeps turning, faster while it works
    d.spin += spinSpeed(s) * (stepMs / 1000);
    diskArt.drawSpin(d.spinG, T, { plan: d.plan, angle: d.spin, busy: s.busy });
  }
  if (archOn || d.play.busy) {
    d.play.frame(stepMs, { T, kind: d.kind, plan: d.plan }, d);
  }
  if (detail) {
    counters(T, d, s);
  }
}

/** Writes the counter tier again when what it says has changed. */
function counters(T: Theme, d: DriveView, s: StorageSnap): void {
  const rows = planCells.counterRows(s, 5),
    now = d.play.label(),
    sig = JSON.stringify(rows) + (s.burnt ? 'b' : '') + now;
  if (sig === d.panelSig) {
    return;
  }
  d.panelSig = sig;
  drawCounters(T, d, { kind: d.kind, plan: d.plan, snap: s, rows, now });
}
