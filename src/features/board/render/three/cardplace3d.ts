// Where a standing card reaches, and where its cables plug in (card3d.ts builds it).
import { must } from '@/core/render/must';
import { NIC_BRACKET_X, nicY } from '../layout/layout';
import * as spec from './cardspec3d';
import type * as cardtypes from './cardtypes3d';
import { OUT_IN, outDepth, OUTPUTS } from './gpu3d';
import { JACK_X, jacksOf, mouthAt, NIC_TOP } from './nic3d';

/**
 * How far a card reaches, standing: its length, its depth south of its slot's line (the PCB and the cooler) and north of it (a backplate, or a NIC's parts east of its jacks, the sink's top: `NIC_TOP`;
 * the jacks stand higher, but no cooler starts over them: `COOLER_FROM`).
 */
export const cardReach = (kind: cardtypes.CardKind, visual: string): { len: number; south: number; north: number } => ({
  len: spec.lenOf(kind, visual),
  south: spec.PCB_T + spec.coolerT(kind, visual),
  north: kind === 'nic' ? Math.ceil(NIC_TOP) : spec.BACK_T,
});
/** The GPU's HDMI mouth (gpu3d's `OUTPUTS`), standing: its face (layout x), its middle (layout y) and depth, where the monitor's cable plugs in. */
export const gpuVideoAt = (_visual: string, slot: number): { x: number; y: number; z: number } => {
  const hdmi = must(OUTPUTS[0], 'the HDMI output');
  return { x: NIC_BRACKET_X + OUT_IN + 2, y: nicY(slot) + spec.PCB_T + outDepth(hdmi), z: spec.HINGE_Z + hdmi.c };
};
/** A NIC's first port's opening (nic3d's `mouthAt`: an RJ45 jack's, or the 40G card's QSFP+ cage's), standing: its face (layout x), its middle (layout y: north of the slot's line, the jack stands on the PCB's top face) and depth, where the LAN plug goes in. */
export const nicJackAt = (visual: string, slot: number): { x: number; y: number; z: number } => {
  const y0 = nicY(slot),
    jack = must(jacksOf(visual, y0)[0], 'the first port'),
    m = mouthAt(jack, spec.HINGE_Z, visual);
  return { x: JACK_X, y: y0 - (m.z - spec.HINGE_Z), z: spec.HINGE_Z + (m.y - y0) };
};
