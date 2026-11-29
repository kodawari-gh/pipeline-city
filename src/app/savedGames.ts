// The saves the browser keeps: the autosave, and the previous save that New game puts aside (`store.ts` re-exports the offers).

import { signal } from '@preact/signals';
import { parseSave } from '../worker/game/save';
import type { SaveV1 } from '../worker/protocol';

/** An autosave found on startup; the HUD offers it before the sim starts. */
export const autosaveOffer = signal<SaveV1 | null>(null);
/** When the autosave was written (ms since 1970), if it is known: the menu says how long ago ("Level 3 · 5 min ago"). */
export const autosaveAt = signal<number | null>(null);
/** The previous save: the autosave as New game found it, kept before New game replaced it. The menu offers it while it exists. */
export const previousOffer = signal<SaveV1 | null>(null);
/** When the previous save was written (ms since 1970), if it is known. */
export const previousAt = signal<number | null>(null);

const AUTOSAVE_KEY = 'pipeline-city.autosave';
const AUTOSAVE_AT_KEY = 'pipeline-city.autosave.at';
const PREVIOUS_KEY = 'pipeline-city.previous';
const PREVIOUS_AT_KEY = 'pipeline-city.previous.at';

/** Per-viewer convenience only: the real save is the exported file. */
export function autosave(save: SaveV1): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(save));
    const at = Date.now();
    localStorage.setItem(AUTOSAVE_AT_KEY, String(at));
    autosaveAt.value = at;
  } catch {
    /* storage unavailable or full: ignore */
  }
}

/** Read the autosave, if any and valid, and offer it in the HUD. Returns whether one was found. */
export function loadAutosaveOffer(): boolean {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw === null || raw === '') {
      autosaveOffer.value = null;
      return false;
    }
    const at = Number(localStorage.getItem(AUTOSAVE_AT_KEY));
    autosaveAt.value = Number.isFinite(at) && at > 0 ? at : null;
    autosaveOffer.value = parseSave(JSON.parse(raw));
    return true;
  } catch {
    autosaveOffer.value = null;
    return false;
  }
}

/** Read the previous save, if any and valid, and offer it in the menu. Returns whether one was found. */
export function loadPreviousOffer(): boolean {
  try {
    const raw = localStorage.getItem(PREVIOUS_KEY);
    if (raw === null || raw === '') {
      previousOffer.value = null;
      previousAt.value = null;
      return false;
    }
    const at = Number(localStorage.getItem(PREVIOUS_AT_KEY));
    previousAt.value = Number.isFinite(at) && at > 0 ? at : null;
    previousOffer.value = parseSave(JSON.parse(raw));
    return true;
  } catch {
    previousOffer.value = null;
    previousAt.value = null;
    return false;
  }
}

/** Copy the autosave to the previous-save key, if an autosave exists. No autosave: no copy, the old previous save stays. */
export function keepAutosaveAsPrevious(): void {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw === null || raw === '') {
      return;
    }
    localStorage.setItem(PREVIOUS_KEY, raw);
    const at = localStorage.getItem(AUTOSAVE_AT_KEY);
    if (at === null || at === '') {
      localStorage.removeItem(PREVIOUS_AT_KEY);
    } else {
      localStorage.setItem(PREVIOUS_AT_KEY, at);
    }
  } catch {
    /* storage unavailable: no previous save is kept */
  }
  loadPreviousOffer();
}
