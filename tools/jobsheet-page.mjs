// What `tools/jobsheet.mjs` runs inside the page. Playwright sends each function's source alone, so each one holds all it needs.

/** True once the stage and its read-out are up. */
export function stageIsUp() {
  return globalThis.__build !== undefined && document.querySelector('.bld-read') !== null;
}

/** @param {import('@/features/board/sim/buildspecs').BuildPreset} preset */
export async function buildPreset(preset) {
  await globalThis.__build?.buildPreset(preset);
}

/**
 * Opens the case and aims the camera at the part in the focus slot.
 * @param {(string | undefined)[]} shot the focus slot, then the view as `yaw,pitch,fill`
 */
export async function aimAt([focus, view]) {
  const B = globalThis.__build;
  if (B === undefined) {
    throw new Error('the page has no build hook');
  }
  B.openInside(true);
  // (the door swings and the camera follows: aim after it)
  await new Promise((resolve) => {
    setTimeout(resolve, 1200);
  });
  const [yaw, pitch, fill] = String(view).split(',').map(Number);
  for (let i = 0; i < 80; i++) {
    const f = B.board.devices.find((d) => d.slot === focus);
    if (f && B.focus(`dev:${f.id}`, { yaw, pitch, fill })) {
      break;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }
  await new Promise((resolve) => {
    setTimeout(resolve, 700);
  });
}

/**
 * Sets the stage's speed and reports each new step (and its time) to the exposed `__step`.
 * @param {number} speed
 */
export function watchSteps(speed) {
  const B = globalThis.__build;
  if (B === undefined) {
    throw new Error('the page has no build hook');
  }
  B.speed.value = speed;
  /** @type {string | null} */
  let last = null;
  const tick = () => {
    const s = B.status.peek().step;
    if (s !== last) {
      last = s;
      // (`exposeFunction` gives the page `__step`: the promise of a report has nothing to wait for)
      void globalThis.__step?.(s, Date.now());
    }
    requestAnimationFrame(tick);
  };
  tick();
}

/**
 * Starts the job (`remove:<slot>` or `fit:<spec>:<slot>`); it runs on in the page.
 * @param {string} job
 */
export function startJob(job) {
  const B = globalThis.__build;
  if (B === undefined) {
    throw new Error('the page has no build hook');
  }
  const [verb, a = '', b] = job.split(':');
  const dev = (/** @type {string} */ slot) => {
    const found = B.board.devices.find((d) => d.slot === slot);
    if (found === undefined) {
      throw new Error(`no part in slot ${slot}`);
    }
    return `dev:${found.id}`;
  };
  void (verb === 'remove' ? B.remove(dev(a)) : B.fit(a, b));
}

/** True when no job runs any more. */
export function jobIsDone() {
  const B = globalThis.__build;
  return B !== undefined && B.anim === null && !B.status.peek().busy && B.status.peek().step === '';
}

/**
 * Draws the picked frames on one contact sheet, each with its step's name. Returns the sheet as base64 PNG data.
 * @param {{ pick: { s: string, data: string }[], cols: number, crop: number[] }} sheet
 */
export async function composeSheet({ pick, cols, crop }) {
  const [cx = 0, cy = 0, cw = 0, ch = 0] = crop,
    tw = 480,
    th = Math.round((tw * ch) / cw),
    rows = Math.ceil(pick.length / cols);
  const c = document.createElement('canvas');
  c.width = tw * cols;
  c.height = th * rows;
  const g = c.getContext('2d');
  if (g === null) {
    throw new Error('the page has no 2D canvas');
  }
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.font = '12px sans-serif';
  for (const [i, shot] of pick.entries()) {
    const im = new Image();
    im.src = `data:image/jpeg;base64,${shot.data}`;
    await im.decode();
    const x = (i % cols) * tw,
      y = Math.floor(i / cols) * th,
      k = im.width / 1600;
    g.drawImage(im, cx * k, cy * k, cw * k, ch * k, x, y, tw, th);
    g.fillStyle = '#000';
    g.fillRect(x, y, tw, 15);
    g.fillStyle = '#ff0';
    g.fillText(`${i + 1} ${shot.s}`, x + 4, y + 12);
  }
  return c.toDataURL('image/png').split(',')[1] ?? '';
}
