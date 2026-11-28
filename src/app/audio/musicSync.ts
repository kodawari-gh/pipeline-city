// The set that plays: the menu loop or a key's stems, the walk between keys, the decoded keys and the return from a hidden tab.
import { keyName } from './keys';
import * as tables from './musicTables';
import * as voices from './musicVoices';

/** The set that should play: nothing before the gesture or the boot screen; the game's key on the game screen once known; else the menu. */
function wanted(st: voices.MusicState): string | null {
  if (!st.unlocked || st.scene === null || st.scene === 'boot') {
    return null;
  }
  return st.scene === 'game' && st.key !== null ? st.key : 'menu';
}

/** Key to key: a level-up note walks one fifth per beat (step i on beat i - 1); any other change is one step on the next beat. */
function walkKey(st: voices.MusicState, want: string, fromPc: number | null): void {
  const base = fromPc ?? 0;
  const to = st.targetPc ?? base;
  const steps = st.stepped && fromPc !== null ? Math.max(1, tables.fifthsBetween(base, to)) : 1;
  for (let i = 1; i <= steps; i++) {
    const last = i === steps;
    const pass: voices.Pass = { fadeMs: tables.TIMING.keyChangeMs, q: 'beat', beats: i - 1 };
    st.set = last ? want : keyName((base + 7 * i) % 12);
    voices.stopAll(st, pass);
    if (last) {
      voices.refresh(st, pass);
    } else {
      voices.setLayers(st, pass);
    }
  }
}

/** Starts the menu loop, silent until the engine fades it in. */
function startMenu(st: voices.MusicState, fadeMs: number, q: tables.Quant): void {
  st.sink.startMusic(tables.MENU_ID, voices.fx(st, fadeMs), q);
  st.active.set(tables.MENU_ID, null);
}

/** Goes from the set `from` to the set `want`, which `st.set` already names. */
function change(st: voices.MusicState, from: { set: string | null; pc: number | null }, want: string): void {
  if (from.set === null) {
    // The first set: the menu comes in at once; a game set (key known first) starts on the bar.
    if (want === 'menu') {
      startMenu(st, tables.TIMING.menuInMs, 'now');
    } else {
      voices.refresh(st, { fadeMs: tables.TIMING.stateFadeMs });
    }
    return;
  }
  if (want === 'menu') {
    voices.stopAll(st, { fadeMs: tables.TIMING.gameOutMs });
    startMenu(st, tables.TIMING.gameOutMs, voices.fq(st, 'bar'));
    return;
  }
  // Menu to game: the menu fades out on the bar and the stems fade in. A key change crossfades in 1.4 s.
  if (from.set === 'menu') {
    voices.stopAll(st, { fadeMs: tables.TIMING.stateFadeMs });
    voices.refresh(st, { fadeMs: tables.TIMING.stateFadeMs });
    return;
  }
  walkKey(st, want, from.pc);
}

export function sync(st: voices.MusicState): void {
  const want = wanted(st);
  if (want === null || want === st.set) {
    return;
  }
  // A new key holds the old one until it is decoded: the next snapshot calls sync again (onFeed).
  if (want !== 'menu' && st.sink.keyReady?.(want) === false) {
    return;
  }
  const from = { set: st.set, pc: st.setPc };
  st.set = want;
  st.setPc = want === 'menu' ? null : st.targetPc;
  change(st, from, want);
}

/** The keys follow the level: decodes what the new key needs (a walk passes through the keys between) and frees the rest. */
export function decodeKeys(st: voices.MusicState, pc: number, stepOn: boolean): void {
  const want = new Set(tables.keysInMemory(pc));
  // The keys a walk passes through are decoded too: a step starts its stems on its own beat.
  if (stepOn && st.setPc !== null) {
    for (let i = 1; i < tables.fifthsBetween(st.setPc, pc); i++) {
      want.add(keyName((st.setPc + 7 * i) % 12));
    }
  }
  for (const w of want) {
    if (!st.decoded.has(w)) {
      st.sink.decodeKey(w);
      st.decoded.add(w);
    }
  }
  for (const d of st.decoded) {
    if (!want.has(d)) {
      st.sink.releaseKey(d);
      st.decoded.delete(d);
    }
  }
}

/** Sends every call of the set again after the engine dropped some, and stops the stems of the set `old`. */
function replay(st: voices.MusicState, old: string | null): void {
  // The engine dropped the calls queued at the hide: those layers never ran, and the stems of the old set may still play.
  // Every call of the set goes out again (a no-op in the engine where a stem already plays), and the old set stops.
  if (old !== null && old !== st.set) {
    const layers = [...tables.LAYERS, ...tables.DATA_LAYERS];
    const oldIds = old === 'menu' ? [tables.MENU_ID] : layers.map((l) => `music_${l}_${old}`);
    for (const id of oldIds) {
      st.sink.stopMusic(id, 0, 'now');
    }
  }
  if (st.set === 'menu') {
    st.sink.startMusic(tables.MENU_ID, 0, 'now');
  } else {
    voices.refresh(st, { fadeMs: 0, force: true });
  }
}

/** The same set, its layers and their gains at target, at once (the return from a hidden tab). Stems already playing keep playing. */
export function resync(st: voices.MusicState, dropped: boolean): void {
  st.instant = true;
  try {
    const old = st.set;
    sync(st);
    if (dropped) {
      replay(st, old);
    } else {
      voices.refresh(st, { fadeMs: 0 });
    }
  } finally {
    st.instant = false;
  }
}
