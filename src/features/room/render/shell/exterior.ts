import { Container, Graphics } from 'pixi.js';
import type { Snapshot } from '@/worker/protocol';
import * as layout from '@/features/board/render/layout/layout';
import { body, feet, topPanel } from './exteriorbody';
import { bodyTones, styleOf } from './exteriorkit';
import type * as kitTypes from './exteriorkit';
import { frontRim, psuBay } from './exteriorlow';
import { rearPlate } from './exteriorrear';
import { glassSide } from './exteriorside';
import type { DriveKind } from '@/features/storage/render/drives';
import type { Theme } from '@/core/render/theme';

// The far-zoom exterior of the PC: an opaque chassis (brushed panels, a smoked glass side with only a faint reflection, vents, feet,
// the top panel, the drive bay front and the rear I/O plate) that replaces the interior when the camera is far away. It shares the
// case rectangle (`CASE`) with the interior view, so the power button, its lights, the USB port, the video cable and the key tray
// (all external things, drawn by props.ts / live.ts above this layer) stay exactly where they are.
//
// Static art is built once per (theme, tier, drives) and baked to one texture by board.ts; the accent strip is the only live part.

/** The thin accent light strip on the front rim of the case (a vertical bar east of the glass). */
export const stripRect = (): { x: number; y0: number; y1: number; w: number } => ({
  x: layout.CASE.x + layout.CASE.w - 82,
  y0: layout.CASE_GLASS.y + 140,
  y1: layout.CASE_GLASS.y + layout.CASE_GLASS.h - 110,
  w: 20,
});

export interface ExteriorOpts {
  /** SATA ports this tier has. */
  nSata: number;
  /** Drives mounted in the bay (NVMe lives on the board, not in the bay, and is not visible from outside). */
  drives: { slot: string; kind: DriveKind }[];
  /** External connectors this board offers (ethernetMbps 0 = no jack). */
  features: { ethernetMbps: number; usbPorts: number; displayPorts: number };
  /** PCIe slot indices that hold a NIC card: each has its jack on the rear plate. */
  nics?: number[];
  /** PCIe slot indices that hold a graphics card: each has an HDMI port on the rear plate (the video cable goes in there on a graphics display). */
  gpus?: number[];
}

/** The static exterior (world coordinates, around `CASE`). */
export function exteriorArt(T: Theme, o: ExteriorOpts): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  const st = styleOf();
  const a: kitTypes.Art = { T, root, g, st, kind: st.kind, c: bodyTones(T, st), acc: st.accent(T) };
  feet(a);
  body(a);
  topPanel(a);
  rearPlate(a, o);
  glassSide(a);
  psuBay(a);
  frontRim(a, stripRect());
  return root;
}

export type StripMode = 'off' | 'idle' | 'halt' | 'work' | 'error' | 'dead';

/** What the accent strip should say right now (from the snapshot only). */
export function stripModeOf(s: Snapshot | null): StripMode {
  if (!s) {
    return 'off';
  }
  if (s.board?.burnt) {
    return 'dead';
  }
  if (s.phase === 'error' || s.power.tripped) {
    return 'error';
  }
  if (!s.powered) {
    return 'off';
  }
  const ph = s.phase;
  if (ph === 'halted') {
    return 'halt';
  }
  return ph === 'posting' ||
    ph === 'mounting' ||
    ph === 'loading' ||
    ph === 'running' ||
    ph === 'writing' ||
    ph === 'booting-os' ||
    ph === 'ingesting' ||
    ph === 'running-os' ||
    ph === 'flashing'
    ? 'work'
    : 'idle';
}

/** Rect the exterior covers (for the bake frame), a little beyond `CASE` for the feet and the shadow. */
export const exteriorFrame = (): layout.Rect => ({
  x: layout.CASE.x - 60,
  y: layout.CASE.y - 40,
  w: layout.CASE.w + 140,
  h: layout.CASE.h + 240,
});
