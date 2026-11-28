/// <reference lib="webworker" />
// oxlint-disable-next-line import/no-unassigned-import -- sets Pixi's adapter before any art module runs
import './thumbs.env';
import * as pixi from 'pixi.js';
import * as thumbart from './thumbart';

// The shop pictures' worker: its own Pixi renderer on an OffscreenCanvas draws each job and posts back the PNG, so a picture never
// stalls the game's frames. Jobs run one at a time, in order; a job older than the latest theme change is skipped. When no WebGL
// renderer starts here, it says `dead` once and `thumbs.ts` draws on the main thread instead.

// the DOM lib types `self` as a window: in this module it is the worker's scope
declare const self: DedicatedWorkerGlobalScope;

const post = (m: thumbart.ThumbReply): void => {
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no target origin
  self.postMessage(m);
};
const jobs: thumbart.ThumbJob[] = [];
let epoch = 0,
  busy = false;

/** The worker's renderer, or null when none starts here. */
async function startRenderer(): Promise<pixi.Renderer | null> {
  try {
    return await pixi.autoDetectRenderer({
      preference: 'webgl',
      width: 64,
      height: 64,
      backgroundAlpha: 0,
      antialias: true,
    });
  } catch {
    return null;
  }
}
// oxlint-disable-next-line unicorn/prefer-top-level-await -- the listener below must be set before the renderer is up, or early jobs are lost
const ready = startRenderer();

self.addEventListener('message', (e: MessageEvent<thumbart.ThumbJob | { epoch: number }>) => {
  const m = e.data;
  epoch = Math.max(epoch, m.epoch);
  if ('id' in m) {
    jobs.push(m);
  }
  void run();
});

async function run(): Promise<void> {
  if (busy) {
    return;
  }
  busy = true;
  const r = await ready;
  if (!r) {
    post({ dead: true });
    return;
  }
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    if (j.epoch < epoch) {
      continue;
    }
    let png: Blob | null = null;
    try {
      const c = thumbart.drawThumb(r, j.id, j.theme);
      if (c instanceof OffscreenCanvas) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- one picture at a time, in order
        png = await c.convertToBlob({ type: 'image/png' });
      }
    } catch {
      /* no picture: the UI keeps its drawn icon */
    }
    post({ key: j.key, epoch: j.epoch, png });
  }
  busy = false;
}
