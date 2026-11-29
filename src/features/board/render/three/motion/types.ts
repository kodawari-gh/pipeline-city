// The shape of a build mode motion (buildmotion.ts).

/** A keyframe: where the part is (an offset from its seat), its turn about z (rad), the seconds to get there from the keyframe before, and what the player is told. */
export interface Key {
  at: readonly [number, number, number];
  turn?: number;
  /** How far the loop's hose ends are off their fittings (0 on, 1 free): the hoses' own channel (`LoopHoses.pose`). */
  slide?: number;
  /** The part stays put while a latch or a screw is worked: it presses in and rocks a little (`HOLD_PRESS`, `HOLD_ROCK`). */
  hold?: boolean;
  sec: number;
  /** The words for coming out (`remove`) and for going in (`fit`) while the part moves to / from this key. */
  remove: string;
  fit: string;
}

export interface Motion {
  keys: readonly Key[];
  /** Peak tilt (rad) of a card pulled out end first. */
  tilt?: number;
  /** A card with its cooler over an M.2 stick or a CPU cooler: a hold only rocks it, it does not press down (it would sink into what stands under it). */
  flat?: boolean;
}
