// The line to the sim worker: `store.ts` sets the worker, and the store and `commands.ts` send over it.
import type { ToSim } from '../worker/protocol';

export const link: { worker: Worker | null } = { worker: null };

/** What a send gives: nothing. The union lets a handler be the short form of an arrow, `() => command()`. */
export type Sent = ReturnType<Worker['postMessage']> | undefined;

/** Posts a message to the sim. Without a worker, the message is dropped. */
export const send = (m: ToSim): Sent =>
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no target origin
  link.worker?.postMessage(m);
