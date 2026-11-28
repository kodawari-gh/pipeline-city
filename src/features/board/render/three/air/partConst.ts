// The numbers the air's particles move by (particles.ts and the files it is built from).
import * as plan from './plan';

/** What the air does in game time is shown this much slower: the real air crosses a case in a second, too fast to follow. */
export const TIME_SCALE = 0.5;
/**
 * Points of a particle's trail (the head and its past). The past moves on when the head has gone a stretch from the last point: as long as the air is
 * fast (`STRETCH_S` seconds of its travel, between the two limits, units), so a streak shows the speed, and never so short that a slow one is a dot. Still
 * air moves it on after `TRAIL_WAIT` seconds.
 */
export const TRAIL = 8;
export const STRETCH_MIN = 80,
  STRETCH_MAX = 340,
  STRETCH_S = 0.055,
  TRAIL_WAIT = 0.3;
/** Air's heat capacity per volume, J per cubic metre and kelvin, and the units cubed in a metre cubed. */
export const RHO_CP = 1.2 * 1005;
export const M3 = plan.UNITS_PER_M ** 3;
/** The speed over a part at which its coefficient holds, and the exponent forced convection follows (the heat moved grows as speed to 0.6 or so). */
export const U_REF = 0.5 * plan.UNITS_PER_M;
/** Units per second a parcel rises for each kelvin it is warmer than the room (buoyancy against the drag of the case). */
export const BUOY = 0.02 * plan.UNITS_PER_M;
/**
 * Seconds a warm parcel takes to mix with the case's air (a plume fades over the width of a case), and how much faster a parcel takes a part's heat than the
 * air as a whole does (a parcel is a small sample of air: it is in the part's boundary layer, where the air is near the part's own warmth).
 */
export const MIX_TAU = 2.5,
  TAKE_GAIN = 5;
/**
 * A part shed warm parcels: only those that happen to cross it would take its heat, and the plume is what a thermal view is for. It sheds one parcel a second
 * for each `WARM_W` watts it gives the air (at most `WARM_MAX_RATE` a second), when it is `WARM_MIN_K` kelvins over the room; they start `WARM_START` of the way
 * to its warmth; and they may swell the pool by `WARM_EXTRA`.
 */
export const WARM_W = 12,
  WARM_MAX_RATE = 3,
  WARM_MIN_K = 6,
  WARM_START = 0.7,
  WARM_EXTRA = 60;
/** The share of the air's speed the eddies move at, and the speed they have in still air (units per second); how long an eddy lasts, s. */
export const TURB = 0.2,
  TURB_BASE = 700,
  TURB_TAU = 0.5;
/** An axis a box blocks: the air passes less than this share of it. */
export const BLOCK = 0.12;
export const EDGE = 2;

// The halo: the case's air is the air inside it, but a fan reaches the room. Air that leaves an exit goes on outside as a jet (a ray from the exit that
// slows and mixes into the room); room air is drawn in toward each intake (a ray to the intake that speeds up as it nears it). Neither is solved: the room
// is not in the grid. Both are drawn fading out with the distance from the case, over `HALO_K` of its longest side.
/** The halo's pool as a share of the case's air particles, the share of it that is drawn in, and the share of the air that leaves an exit and goes on as a jet. */
export const HALO_SHARE = 0.12,
  HALO_IN = 0.45,
  HALO_TAKE = 0.5;
/** How far the halo reaches: a share of the case's longest side, between two limits (units). */
export const HALO_K = 0.5,
  HALO_MIN = 3200,
  HALO_MAX = 7500;
/** How bright the halo is against the air inside. */
export const HALO_ALPHA = 0.55;
/** A jet: seconds it takes to slow to half, the tangent of its half-angle, and the least speed it leaves at (units per second). */
export const JET_TAU = 0.45,
  SPREAD = 0.3,
  SPEED_MIN = 3500;
/** A draw-in: the distance (units) over which it speeds up toward the intake, and where it counts as arrived. The cone it comes from: the cosine of its half-angle. */
export const SINK_R = 1500,
  SINK_END = 350,
  CONE_COS = 0.47;
/** The eddies of the halo (a share of its speed), seconds a warm jet takes to mix into the room, and the share of the case's buoyancy it feels. */
export const TURB_OUT = 0.22,
  OUT_MIX_TAU = 1.2,
  OUT_BUOY = 0.7;
/** Seconds a jet lives outside (at least, and a spread over it), and a draw-in at most. */
export const JET_LIFE = 1.3,
  JET_LIFE_SPREAD = 1.2,
  SINK_LIFE = 5;

/** Kinds of particle. `EXHAUST` and `INTAKE` are the halo, outside the case. */
export const AIR = 1,
  EXHAUST = 2,
  INTAKE = 3;
