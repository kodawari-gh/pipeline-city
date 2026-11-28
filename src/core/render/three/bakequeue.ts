// The bake jobs of the art's tiles (`artlod.ts`): the most wanted first, a few a frame.
import { sceneChanged } from './ondemand';

interface Job {
  key: string;
  pri: number;
  run: () => boolean;
}

/** The bake jobs of every surface: `run` does the most wanted ones within a time budget each frame. */
export class BakeQueue {
  private jobs: Job[] = [];
  private dirty = false;

  add(key: string, pri: number, run: () => boolean): void {
    const j = this.jobs.find((x) => x.key === key);
    if (j) {
      if (pri < j.pri) {
        j.pri = pri;
        this.dirty = true;
      }
      return;
    }
    this.jobs.push({ key, pri, run });
    this.dirty = true;
  }

  /** Forget the jobs whose key starts with `prefix` (a surface that was taken down). */
  drop(prefix: string): void {
    this.jobs = this.jobs.filter((j) => !j.key.startsWith(prefix));
  }

  get size(): number {
    return this.jobs.length;
  }

  run(budgetMs = 6): void {
    if (this.jobs.length === 0) {
      return;
    }
    if (this.dirty) {
      this.jobs.sort((a, b) => a.pri - b.pri);
      this.dirty = false;
    }
    const t0 = performance.now();
    while (performance.now() - t0 < budgetMs) {
      const [j] = this.jobs;
      if (!j) {
        return;
      }
      let done = true;
      try {
        done = j.run();
      } catch {
        done = true;
      }
      if (!done) {
        return; // the baker is not ready yet: try again next frame
      }
      this.jobs.shift();
      sceneChanged(); // a baked tile or face shows: views drawn on demand draw it
    }
  }
}
