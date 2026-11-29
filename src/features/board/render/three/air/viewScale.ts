// The airflow lens's thermal scale (`view.ts`): from the room's temperature to a little over the hottest part, eased.
import { AMBIENT_C } from '../../../sim/specs';

/** The thermal scale runs from the room's temperature to the hottest part's, over at least this many kelvins (so a cool machine does not look hot) and at most that many. */
const SPAN_MIN = 30,
  SPAN_MAX = 70;
/** Seconds the scale's top takes to follow the hottest part (so the colours do not jump). */
const SCALE_TAU = 1.5;

export class ThermalScale {
  /** The scale's top, C (its foot is the room's). */
  hi = AMBIENT_C + SPAN_MIN;
  /** Whether the top was set at all: the first step goes straight to it. */
  private set = false;

  /** The next step starts at its goal (the machine is new). */
  reset(): void {
    this.set = false;
  }

  /** Move the top toward the hottest of `temps` over `dt` game seconds. */
  step(temps: ReadonlyMap<string, number>, dt: number): void {
    let top = AMBIENT_C;
    for (const v of temps.values()) {
      if (v > top) {
        top = v;
      }
    }
    const goal = Math.min(AMBIENT_C + SPAN_MAX, Math.max(AMBIENT_C + SPAN_MIN, top));
    this.hi = this.set ? this.hi + (goal - this.hi) * (1 - Math.exp(-Math.min(dt, 0.2) / SCALE_TAU)) : goal;
    this.set = true;
  }
}
