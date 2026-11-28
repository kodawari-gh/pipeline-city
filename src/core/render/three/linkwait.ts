// The wait for the programs `startPrograms` (compile.ts) started: once they have linked, make their first use; hold a picture until then
// (docs/render/load.md).
import { gone, linked, programDone } from './compile';
import type * as compileTypes from './compile';

/**
 * Makes the first use of linked programs now, for as long as `ms`, and takes them off `left`. Returns whether none is left. A program's first
 * use (`getUniforms`: three asks the driver for the link's log and the program's uniforms) waits for the driver to finish all the commands sent
 * before it. At the first draw those are the uploads of the whole scene: the 66 programs of a machine cost 0.4 s that way, with the page held.
 * With the queue empty each takes a fraction of a millisecond. Only for programs that have linked (`linked`): the first use of one that has not
 * waits for its link.
 */
export function prime(left: compileTypes.Program[], ms: number): boolean {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const p = left.pop();
    if (!p) {
      break;
    }
    if (!gone(p)) {
      p.getUniforms?.();
    }
  }
  return left.length === 0;
}

/** The longest a first picture waits for its programs to link; then it draws, and the driver finishes the link in that draw. */
export const LINK_MAX_MS = 15_000;
/** The time a tick spends on the first use of linked programs (`prime`): the page stays alive between the ticks. */
const PRIME_MS = 4;

/**
 * The wait for a scene's programs before it is drawn (docs/render/load.md). Call `ready` in each tick that would draw, and draw when it says so.
 * The first call starts the programs (`start`: `startPrograms` and what else the draw needs). Each call after asks the driver, without waiting.
 * Once they have linked, `PRIME_MS` of each tick makes their first use (`prime`), while no upload is queued: at the draw it would wait for the
 * whole scene's uploads. After `LINK_MAX_MS` the draw goes on and links what is left. `reset` when the scene's materials change (a new part)
 * or its context came back (the old programs are gone): the next call starts again.
 */
export class ProgramGate {
  private linking: compileTypes.Program[] | null = null;
  private priming: compileTypes.Program[] | null = null;
  private from = 0;

  constructor(private readonly start: () => compileTypes.Program[]) {}

  /** Have the programs started (a first `ready`, and no `reset` since)? A model that joins before that is in the batch (`joinModel`). */
  get started(): boolean {
    return this.linking !== null;
  }

  ready(now = performance.now()): boolean {
    if (!this.linking) {
      this.from = now;
      this.linking = this.start();
    }
    if (!linked(this.linking)) {
      return now - this.from > LINK_MAX_MS;
    }
    this.priming ??= [...this.linking];
    return prime(this.priming, PRIME_MS);
  }

  reset(): void {
    this.linking = null;
    this.priming = null;
  }
}

/** Resolves once every program has linked; `onProgress` hears how many have, after each look (every `ms`, the page drawing between). */
export async function whenLinked(
  programs: readonly compileTypes.Program[],
  onProgress?: (done: number, total: number) => void,
  ms = 16,
): Promise<void> {
  await new Promise<void>((resolve) => {
    const look = () => {
      let n = 0;
      for (const p of programs) {
        if (programDone(p)) {
          n++;
        }
      }
      onProgress?.(n, programs.length);
      if (n === programs.length) {
        resolve();
      } else {
        setTimeout(look, ms);
      }
    };
    look();
  });
}
