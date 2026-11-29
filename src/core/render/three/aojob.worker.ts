/// <reference lib="webworker" />
import { runAoJob } from './aojob';
import type * as aojobTypes from './aojob';

// A worker of the baked occlusion's pool (`aopool.ts`): it casts the job in each message and sends the open shares back (by transfer).
// the DOM lib types `self` as a window: in this module it is the worker's scope
declare const self: DedicatedWorkerGlobalScope;
const answer = (a: aojobTypes.AoAnswer, transfer: Transferable[] = []): void => {
  self.postMessage(a, transfer);
};

self.addEventListener('message', (e: MessageEvent<aojobTypes.AoAsk>) => {
  const { id, job } = e.data;
  try {
    const ao = runAoJob(job);
    answer({ id, ao }, [ao.buffer]);
  } catch (error) {
    answer({ id, error: String(error) });
  }
});
