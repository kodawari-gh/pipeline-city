// The network and video plugs' real sizes (plugs3d.ts), the fit of each plug to its socket, and how far each stands out of it.
import { IO_HALF, IO_Z } from './boardhw3d';

/** The machine's scale: units a mm. */
export const MM = 23;

/**
 * An HDMI (type A) plug's real size (mm): the metal tip 13.9 x 4.45, its two keyed corners cut 1.3, 8.5 of it into the socket; the moulded boot
 * 21 x 10.5 tapering to 18.5 x 9; 32 out of the socket to the cable's end of the strain relief.
 */
export const HDMI = {
  tip: { w: 13.9, h: 4.45, cut: 1.3 },
  in: 8.5,
  boot: { w: 21, h: 10.5, w1: 18.5, h1: 9 },
  l: 32,
} as const;
/**
 * An RJ45 plug's real size (mm): the clear body 11.6 x 6.5, 14 of it into the jack and 6 out; the latch on its keyed side, 6 wide at its
 * shoulders, 1.8 off the body at the jack's mouth (in the jack's latch slot); the boot 13.5 x 10; 23 out of the jack to the cable.
 */
export const RJ45 = {
  body: { w: 11.6, h: 6.5 },
  in: 14,
  out: 6,
  latch: { w: 6, rise: 1.8 },
  boot: { w: 13.5, h: 10, w1: 9.5, h1: 8.5 },
  l: 23,
} as const;

/**
 * A QSFP+ plug's real size (mm), the end of a 40GBASE-CR4 direct attach lead: the module's housing 18.35 x 8.5, 16 of it drawn ahead of the cage's mouth (the nose, its card edge's gold fingers in
 * a dark recess) and 13 of it out of the cage with grip ribs on both broad faces; the collar, then the moulded boot 18.9 x 10 drawn in to 12 x 9.4 over 24, the ribbed strain relief; the pull tab,
 * a flat strip 9 wide on the keyed side under the boot with its ring at the far end (30 long, 0.9 thick); 44 out of the cage to the cable.
 */
export const QSFPM = {
  body: { w: 18.35, h: 8.5 },
  in: 16,
  out: 13,
  boot: { w: 18.9, h: 10, w1: 12, h1: 9.4, l: 24 },
  tab: { w: 9, l: 30, t: 0.9, ring: 2.2, root: 1.6 },
  l: 44,
} as const;

/**
 * The adapter that puts an RJ45 patch lead into a QSFP+ cage (mm): a QSFP+ to SFP+ adapter with a 10GBASE-T SFP+ module in it (a copper module is the one that fits an RJ45 lead, and it carries 10 Gbit/s at most). Its housing is
 * a QSFP+ module's (18.35 x 8.5, the nose 16 ahead of the cage's mouth) and stands 20 out of the cage; the SFP+ module in its end is 13.4 x 8.5, finned on top, and ends 52 out of the cage in the RJ45 mouth (the
 * compact jack's, 11.68 across and 7.6 high), the lead's plug sunk 0.85 into it. The pull tab is the QSFP+ plug's.
 */
export const ADAPTER = { qsa: 20, out: 52, sfp: { w: 13.4, h: 8.5 }, mouth: { w: 11.68, h: 7.6 }, sink: 0.85 } as const;

/** An HDMI plug for one socket: `k` units a mm, its tip's cross-section (the socket's mouth), the cable's radius. */
export interface HdmiFit {
  k: number;
  tip: { w: number; h: number; cut: number };
  cable: number;
}
/** A QSFP+ plug for one cage: `k` units a mm, its module's cross-section (the cage's mouth), the cable's radius and the boot's colour. */
export interface QsfpFit {
  k: number;
  body: { w: number; h: number };
  cable: number;
  tone: number;
}
/** An RJ45 plug for one jack: `k` units a mm, its body's cross-section and its latch (the jack's mouth and latch slot), the cable's radius and colour. */
export interface Rj45Fit {
  k: number;
  body: { w: number; h: number };
  latch: { w: number; rise: number };
  cable: number;
  tone: number;
}
/** What a network port is: an RJ45 jack, or a QSFP+ cage. A lead between two ports of one kind is plain (an RJ45 patch lead, a QSFP+ direct attach lead); between unlike ports the cage's end is an adapter (`cagePlug`). */
export type PortKind = 'rj45' | 'qsfp';

/** A real socket's plug (a card's output, the monitor's input). */
export const hdmiReal = (cable: number): HdmiFit => ({
  k: MM,
  tip: { w: HDMI.tip.w * MM, h: HDMI.tip.h * MM, cut: HDMI.tip.cut * MM },
  cable,
});
export const rj45Real = (cable: number, tone: number): Rj45Fit => ({
  k: MM,
  body: { w: RJ45.body.w * MM, h: RJ45.body.h * MM },
  latch: { w: RJ45.latch.w * MM, rise: RJ45.latch.rise * MM },
  cable,
  tone,
});

/** A plug for a compact jack (rj45jack3d.ts `jackFace`) built `k` units a mm: its mouth is 11.68 wide and 8.2 high, its latch slot 4.2 across and 0.7 past the latch side. */
export const rj45Jack = (k: number, cable: number, tone: number): Rj45Fit => ({
  k,
  body: { w: RJ45.body.w * k, h: RJ45.body.h * k },
  latch: { w: 3.8 * k, rise: 0.55 * k },
  cable,
  tone,
});

/** A plug for a QSFP+ cage (qsfp3d.ts `qsfpFace`) built `k` units a mm: the card's cage and the router's are real size (`k` 23), the room's router has a small side cage. */
export const qsfpAt = (k: number, cable: number, tone: number): QsfpFit => ({
  k,
  body: { w: QSFPM.body.w * k, h: QSFPM.body.h * k },
  cable,
  tone,
});
export const qsfpReal = (cable: number, tone: number): QsfpFit => qsfpAt(MM, cable, tone);
/**
 * Units a mm of the room's router's side port when it is a QSFP+ cage (the edge router): the port is as wide as the board's rear RJ45 (`IO_Z.rj45`, which holds a 13.75 mm shell), so the
 * cage is drawn at the scale the board's jack is.
 */
export const QSFP_SIDE_K = (IO_Z.rj45[1] - IO_Z.rj45[0]) / 13.75;
export const qsfpSide = (cable: number, tone: number): QsfpFit => qsfpAt(QSFP_SIDE_K, cable, tone);

/**
 * The board's rear I/O sockets (`ioShield`, casedetail3d.ts: the HDMI mouth 8 in from its shell, its corners cut 16; the RJ45 mouth 16 and 12 in
 * along y and 12 along z, its latch notch 48 wide and 8 deep): each plug's tip a hair inside its mouth.
 */
export const boardHdmi = (cable: number): HdmiFit => {
  const w = 2 * IO_HALF.video - 16 - 4,
    h = IO_Z.video[1] - IO_Z.video[0] - 16 - 4;
  return { k: w / HDMI.tip.w, tip: { w, h, cut: 15 }, cable };
};
export const boardRj45 = (cable: number, tone: number): Rj45Fit => {
  const w = IO_Z.rj45[1] - IO_Z.rj45[0] - 24 - 4,
    h = 2 * IO_HALF.rj45 - 28 - 4;
  return { k: w / RJ45.body.w, body: { w, h }, latch: { w: 44, rise: 7 }, cable, tone };
};

/** The scale of a plug's boot and strain relief: the plug's own, or more, so the cable is no thicker than a real one is to its boot (`share`). */
export const bootScale = (k: number, cable: number, { h, share }: { h: number; share: number }): number =>
  Math.max(k, (2 * cable) / share / h);

/** How far a plug stands out of its socket (its seat's `l`). */
export const hdmiLength = (f: HdmiFit): number => HDMI.l * bootScale(f.k, f.cable, { h: HDMI.boot.h, share: 0.68 });
export const rj45Length = (f: Rj45Fit): number => RJ45.l * bootScale(f.k, f.cable, { h: RJ45.boot.h, share: 0.62 });
export const qsfpLength = (f: QsfpFit): number => QSFPM.l * bootScale(f.k, f.cable, { h: QSFPM.boot.h, share: 0.6 });
/** The adapter's: out of the cage to its RJ45 mouth, less the plug's tip sunk in it, and the RJ45 plug's own (a plug for a compact jack at the cage's scale) from there. */
export const adapterLength = (f: QsfpFit): number =>
  rj45Length(rj45Jack(f.k, f.cable, f.tone)) + (ADAPTER.out - ADAPTER.sink) * f.k;
