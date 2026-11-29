// Reads the swarm files for the HUD. A missing or half-written file gives an empty value, never a throw.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { streamEvents } from './stream.mjs';

/** The text of `file`; '' when it cannot be read. */
export function readText(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** The object in a JSON file; null when it is missing, cut off or no object. */
export function readJson(file) {
  try {
    const value = JSON.parse(readText(file));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/** Every whole JSON line of a `.jsonl` file. */
export const readLines = (file) => streamEvents(readText(file));

/** The file names in `dir`; none when it cannot be read. */
export function listFiles(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** When `file` last changed, in ms; 0 when it is missing. */
export function changedMs(file) {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}
