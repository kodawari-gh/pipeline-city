// The airflow lens model's data (`airflow.ts`).
import type { Snapshot } from '@/worker/protocol';
import type * as layout from '@/features/board/render/layout/layout';
import type { AirFan, AirSource } from '@/core/render/airsource';

export type Pt = [number, number];
export type AirState = 'on' | 'idle' | 'dead';

/** The case fans as the renderer knows them (`fanMounts` in props/caseMounts.ts). */
export interface AirMount {
  id: string;
  side: 'front' | 'top' | 'rear';
  rect: layout.Rect;
}

/** One stream of air through a fan mount. `intake` air starts outside and goes in; the rest starts in the case and leaves. */
export interface AirLane {
  id: string;
  pts: Pt[];
  intake: boolean;
  state: AirState;
  /** 0..1: how hard it blows (fan count on a radiator, a passive grille is weak). Used where no fan speed is known (`fanIds` empty). */
  strength: number;
  /** An intake whose air is already warm as it comes in (0..1): a front radiator warms the air it takes through itself. */
  intakeHeat?: number;
  /** A fan that blows down onto a heatsink: its air leaves all round it, from a ring of this radius (`AirFan.ring`). */
  ring?: number;
  /** The fans that drive it, by `fanBank` id: the lens blows as hard as their real speed (a fan that coasts down still blows). */
  fanIds: string[];
  /** A component's own fan (cooler, card, sink, PSU), not one of the case's. */
  local?: boolean;
  /** How the fan acts in the case's air: `in` blows air in at `span`, `out` draws it out, `local` stirs it where it stands. */
  kind: 'in' | 'out' | 'local';
  /** Where its flow enters or leaves, and the fan's box (where particles are released or absorbed). */
  port: Pt;
  span: layout.Rect;
  /** A stream of its own, apart from the case's air (the PSU's: in from below, through its shroud, out the rear): particles follow `pts`. */
  channel?: boolean;
  /** Channels only: the heat the air takes up along the lane: at `u` (0..1 of its length) it gains `heat` (0..1). */
  picks: { u: number; heat: number }[];
}

/** A part that warms the air: a haze over its rect. `heat` 0 (cool) to 1 (at the limit). */
export interface AirZone {
  id: string;
  label: string;
  /** The box round the whole zone (where the air picks its heat up, where the tag sits). */
  rect: layout.Rect;
  /** The shapes the glow follows: one rect per part (every stick of RAM, every phase of a VRM). */
  rects: layout.Rect[];
  /** The hover id of each rect (a device id), whose silhouette the glow traces; empty where the rects are all there is. */
  ids: (string | null)[];
  heat: number;
  tempC: number;
  /** A flat part: the air passes over it (`AirHeat.flat`). */
  flat?: boolean | undefined;
  /** The sim's air of the area the zone sits in (`s.board.air`): 0 to 1 ventilation, and how much warmer than the room the cards make it, C. Unset while the machine is off. */
  flow?: number | undefined;
  riseC?: number | undefined;
}

/** A word on the lens. `tempC`: the temperature the tag shows, if it shows one: the view follows it and adds a small arrow when it climbs or falls. */
export interface AirTag {
  id: string;
  at: Pt;
  text: string;
  tone: 'heat' | 'warn' | 'dim';
  anchor: 'c' | 'l' | 'r';
  tempC?: number;
}

/** A fan mount on the lens. */
export interface AirMountState {
  id: string;
  rect: layout.Rect;
  state: AirState;
  fanIds: string[];
}

export interface AirModel {
  lanes: AirLane[];
  zones: AirZone[];
  tags: AirTag[];
  mounts: AirMountState[];
  /** The components' own fans, to draw (rotors and edge-on strips). */
  fanArt: AirFan[];
  /** The loop's two tubes (the hot one first), in world points: the lens shows the water in them. Null with no loop or no radiator. */
  loopTubes: [Pt[], Pt[]] | null;
  /** The inside of the case: the walls the air's field mirrors on. */
  box: layout.Rect;
}

export interface AirIn {
  s: Snapshot;
  mounts: AirMount[];
  /** A radiator on a side of the case takes over the fans of that side (`radiatorSpan`). */
  radiator: { side: 'front' | 'top'; ids: string[]; rect: layout.Rect } | null;
  /** Whether the rear wall has a fan (the Mini has a grille only). */
  rearFitted: boolean;
  /** The rear wall's fan rect (the grille's, when there is no fan). */
  rear: layout.Rect;
  /** The glass area: the board's side of the case. */
  glass: layout.Rect;
  /** Slot id to its world rect. */
  slots: Map<string, layout.Rect>;
  /** What each component adds: its heat and its fans (`AIR_SOURCES`). */
  sources: AirSource[];
}
