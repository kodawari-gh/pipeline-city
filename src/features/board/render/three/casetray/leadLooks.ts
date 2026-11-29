// The case's front-panel leads (casetray3d.ts): their wires' looks, their ids, the hole they come through.
import type * as geometryTypes from '@/core/render/three/geometry';
import { geoOf } from '../../layout/boardlayout';
import { CASE_BD, LAYOUT_CASE } from '../../layout/layout';
import type * as wires3dTypes from '../wires3d';

/** The hole under the board's south edge that the case's own front-panel leads come through. */
export function leadHole(): geometryTypes.RectLike {
  const bd = CASE_BD,
    h = geoOf(LAYOUT_CASE).hdrs.find((q) => q.name === 'F_PANEL');
  if (!h) {
    throw new Error('The board has no F_PANEL header.');
  }
  return { x: h.x - 140, y: bd.y + bd.h + 70, w: 560, h: 60 };
}

/** The case's front-panel leads: the switch and LED wires in their colours, USB 2.0, USB 3.0 (a thick blue cable), the lights of a board with an ARGB header. */
export const LEADS: Readonly<Record<string, { looks: readonly wires3dTypes.Look[]; plug: string }>> = {
  F_PANEL: {
    plug: '#8d929c',
    looks: ['#b3262f', '#e4e6ea', '#2a57b0', '#16171b'].map((base) => ({ r: 6, base, accent: null })),
  },
  USB_2: { plug: '#16171b', looks: [{ r: 13, base: '#101116', accent: null }] },
  USB_3: { plug: '#1f4fa8', looks: [{ r: 22, base: '#1f4fa8', accent: null }] },
  ARGB: { plug: '#d9d9d9', looks: [{ r: 9, base: '#d8dade', accent: null }] },
};
/** The rig ids of every lead the case has (a board has the ones its headers take: `panelRigs`). */
export const PANEL_IDS: readonly string[] = Object.keys(LEADS).map((h) => `panel:${h}`);

/** The id of a front-panel lead's rig, by the header it plugs into (`panelRigs`). */
export const panelId = (header: string): string => `panel:${header}`;
/** Is this rig id one of the case's front-panel leads? They are the case's, not the game's: the sim has no such cable. */
export const isPanelId = (id: string): boolean => id.startsWith('panel:');
