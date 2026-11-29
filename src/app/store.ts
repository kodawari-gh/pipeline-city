import { signal } from '@preact/signals';
import type { CrashReport, FromSim, SaveV1, Snapshot, Speed } from '../worker/protocol';
import { booted } from './boot';
import { link, send } from './simLink';
import { autosave, autosaveOffer, keepAutosaveAsPrevious, loadAutosaveOffer } from './savedGames';
import { download, readSaveFile } from './saveFiles';
import { lastError, SAY } from './say';

export { online, setOnline, watchConnection } from './online';
export {
  autosaveAt,
  autosaveOffer,
  loadAutosaveOffer,
  loadPreviousOffer,
  previousAt,
  previousOffer,
} from './savedGames';
export { exportCrash, exportCrashSave, readSaveFile } from './saveFiles';
export { lastError } from './say';
export { toggleZoomSlow, zoomSlowdown, zoomSlowOn } from './zoomSlow';
export {
  acceptContract,
  cancelSwap,
  clearQueue,
  connectCable,
  declineJob,
  declineKey,
  disconnectCable,
  ejectKey,
  formatDrive,
  ignoreContract,
  install,
  plugKey,
  powerButton,
  powerCycle,
  purchase,
  repairAll,
  sell,
  setCpuClock,
  setDataReserve,
  setJobClasses,
  setJobKinds,
  setLevel,
  setRamClock,
  setReputation,
  setSpoolAlloc,
  setSpoolDrive,
  setSpoolSlots,
  spawnKey,
  stepCycles,
  stepGpu,
  stepTick,
  uninstall,
  uninstallOs,
  viewCore,
} from './commands';

/** Latest sim snapshot (null until the sim has started). */
export const snapshot = signal<Snapshot | null>(null);
/** A new game runs at 4 ticks a second, shown as 1x: the pace the game is designed around. */
export const DEFAULT_SPEED: Speed = 4;
export const speed = signal<Speed>(DEFAULT_SPEED);
/** The last running speed: what a resume goes back to, and what the speed control shows while paused. */
export const lastRunSpeed = signal<Speed>(DEFAULT_SPEED);
/** The report of the sim's last crash (it paused itself); the HUD shows it until it is dismissed (docs/ARCHITECTURE.md "Crash report"). */
export const crash = signal<CrashReport | null>(null);
/** A game is starting: the worker boots and its first snapshot has not come. The menu shows "Starting…" in place of its buttons, so the click is seen at once. */
export const starting = signal(false);
/** The player pressed Main menu: the game saves, then the room goes back to its title, which holds the page for about a second. The HUD says "Saving…" meanwhile. */
export const leaving = signal(false);

/** After the page's next paint: what was just set shows before the work that holds the page. */
const nextPaint = async (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });

const AUTOSAVE_EVERY_MS = 10_000;
/** A sim that does not answer a save request in this long (ms) does not keep the player in the game (`leaveSim`). */
const LEAVE_WAIT_MS = 1500;

/** UI hooks, set by `ui/state.ts`: add per-viewer state (the tutorial's) to every save, and take it back from a loaded one. */
export const saveHooks = {
  attach: (s: SaveV1): SaveV1 => s,
  restore: (_s: SaveV1): void => {
    // Nothing until the UI sets it.
  },
};

let autosaveTimer: ReturnType<typeof setInterval> | undefined;
let saveWaiters: ((s: SaveV1) => void)[] = [];

/** Stops the worker and its autosave: no game runs (the snapshot is null, as before the first game). */
function stopWorker() {
  link.worker?.terminate();
  link.worker = null;
  clearInterval(autosaveTimer);
  saveWaiters = [];
  snapshot.value = null;
  crash.value = null;
  starting.value = false;
  speed.value = DEFAULT_SPEED;
}

/** Ends the wait of a game chosen before the world has loaded (`startSim`). */
let waitForBoot: (() => void) | null = null;

/** A message of the running sim. */
function takeSimMessage(m: FromSim) {
  if (m.type === 'snapshot') {
    snapshot.value = m.snapshot;
    starting.value = false;
  } else if (m.type === 'error') {
    lastError.value = m.message;
    if (!snapshot.peek()) {
      starting.value = false;
    }
  } else if (m.type === 'crash') {
    crash.value = m.report;
    speed.value = 0; // the sim paused itself
  } else if (m.type === 'saved') {
    const waiters = saveWaiters;
    saveWaiters = [];
    const save = saveHooks.attach(m.save);
    for (const f of waiters) {
      f(save);
    }
  }
}

/** A new sim worker, wired to the store. A worker that has been replaced is not heard. */
function newSimWorker(): Worker {
  const w = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' });
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- one handler per worker; the tests' fake worker is driven through `onerror`
  w.onerror = () => {
    if (w !== link.worker) {
      return;
    }
    lastError.value = `${SAY}The game could not start. Reload the page and try again.`;
    starting.value = false;
  };
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- one handler per worker; the tests' fake worker is driven through `onmessage`
  w.onmessage = (e: MessageEvent<FromSim>) => {
    if (w === link.worker) {
      takeSimMessage(e.data);
    }
  };
  return w;
}

/** (Re)start the worker with a save, or a new random game. */
export function startSim(
  save: SaveV1 | null,
  opts: { sandbox?: boolean; preassembled?: boolean; maxed?: boolean } = {},
): void {
  // The menu shows over the boot screen while the world loads. A game chosen now waits for the screen to go: it starts at once after, and the
  // menu says so (`starting`). Started now, its first machine would be built twice, and the page is busy building the room.
  if (!booted.peek()) {
    starting.value = true;
    waitForBoot?.(); // (a later choice replaces an earlier one that still waits)
    waitForBoot = booted.subscribe((b) => {
      if (b) {
        waitForBoot?.();
        waitForBoot = null;
        startSim(save, opts);
      }
    });
    return;
  }
  if (save) {
    saveHooks.restore(save);
  }
  stopWorker();
  lastError.value = null;
  autosaveOffer.value = null;
  starting.value = true;
  link.worker = newSimWorker();
  send({
    type: 'init',
    save,
    seed: (Math.random() * 0x1_00_00_00_00) >>> 0,
    sandbox: Boolean(opts.sandbox),
    preassembled: Boolean(opts.preassembled),
    maxed: Boolean(opts.maxed),
  });
  send({ type: 'setSpeed', speed: DEFAULT_SPEED });
  autosaveTimer = setInterval(() => {
    requestSave(autosave);
  }, AUTOSAVE_EVERY_MS);
}

function requestSave(then: (s: SaveV1) => void) {
  saveWaiters.push(then);
  send({ type: 'requestSave' });
}

/** Save the game now, as the autosave does every 10 s (the menu's "Save now"); `done` runs once it is written. */
export const saving = signal(false);
export function saveNow(done?: () => void): void {
  saving.value = true;
  requestSave((save) => {
    autosave(save);
    saving.value = false;
    done?.();
  });
}

/**
 * Ends the game that runs and brings the main menu back (no page reload: the 3D world stays built). The game as it stands is kept as the autosave
 * first, so Continue brings it back. A sim that does not answer within `LEAVE_WAIT_MS` is left with the autosave it had.
 */
export function leaveSim(): void {
  if (!link.worker || !snapshot.peek()) {
    stopWorker();
    loadAutosaveOffer();
    return;
  }
  let left = false;
  leaving.value = true;
  const leave = (save?: SaveV1) => {
    if (left) {
      return;
    }
    left = true;
    if (save) {
      autosave(save);
    }
    // (the room's rebuild for the title holds the page: let "Saving…" paint first)
    // oxlint-disable-next-line promise/prefer-await-to-then, promise/always-return -- fire and forget: nothing waits for the way out
    void nextPaint().then(() => {
      stopWorker();
      loadAutosaveOffer();
      leaving.value = false;
    });
  };
  requestSave(leave);
  setTimeout(() => {
    leave();
  }, LEAVE_WAIT_MS);
}

/** New game: the autosave is kept as the previous save first, then a new game starts (`startSim`). */
export function startNewGame(opts: { sandbox?: boolean; preassembled?: boolean; maxed?: boolean } = {}): void {
  keepAutosaveAsPrevious();
  startSim(null, opts);
}

export function setSpeed(s: Speed): void {
  speed.value = s;
  if (s !== 0) {
    lastRunSpeed.value = s;
  }
  send({ type: 'setSpeed', speed: s });
}

/** Space: pause, and resume at the speed the game was running at (the default for a new game). */
export function togglePause(): void {
  if (speed.value === 0) {
    setSpeed(lastRunSpeed.value);
  } else {
    setSpeed(0);
  }
}

/** Download the current game as pipeline-city-<tick>.json. */
export function exportSave(): void {
  if (!link.worker) {
    lastError.value = `${
      SAY
    }The game is not running, so it cannot be saved to a file. Your save is unchanged. Start a game, then try again.`;
    return;
  }
  requestSave((save) => {
    try {
      download(`pipeline-city-${save.baseTick}.json`, JSON.stringify(save, null, 1));
    } catch {
      lastError.value = `${
        SAY
      }The file could not be saved. Your save is unchanged. Try again, or check your download settings in your browser.`;
    }
  });
}

/** Read a save file, validate it, and restart the sim from it. Errors go to `lastError`. */
export async function importSave(file: File): Promise<void> {
  const save = await readSaveFile(file);
  if (save) {
    startSim(save);
  }
}
