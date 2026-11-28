// The shapes of the air's static plan (`plan.ts`): the machine's bodies as they come in, and its fans and openings.
import type * as grid from './grid';

export type { V3 } from './grid';

/** A body of the machine as the 3D model has it: a part's box (by device id and kind), or one of the case's fixed bodies (`board`, `basement`, `cage`, `ram`). */
export interface AirBody {
  id: string;
  kind: string;
  slot?: string;
  min: grid.V3;
  max: grid.V3;
}

/** A fan of the static plan: a wall fan (`wall` as `AirGrid.vent`) or an inner one (a plane across `axis`). `bank`: the id its speed is published under (`fanBank`). */
export type PlanFan =
  | { id: string; bank: string; kind: 'wall'; wall: number; centre: grid.V3; r: number; into: boolean; q: number }
  | { id: string; bank: string; kind: 'inner'; at: grid.V3; axis: 0 | 1 | 2; dir: 1 | -1; r: number; q: number };

/** An opening in the case's wall: air passes to the room. */
export interface PlanVent {
  id: string;
  wall: number;
  centre: grid.V3;
  shape: grid.Shape;
  open: number;
}

export interface AirPlan {
  /** What the plan was made from: a new key means a new solve. */
  key: string;
  min: grid.V3;
  max: grid.V3;
  boxes: grid.AirBox[];
  vents: PlanVent[];
  fans: PlanFan[];
  /** The case's bodies as given (the view draws them in its debug picture). */
  bodies: AirBody[];
}
