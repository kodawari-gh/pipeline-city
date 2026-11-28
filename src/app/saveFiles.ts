// The player's files: the downloads (a save, a crash report), and the reading of a save file (`store.ts` re-exports them).

import { parseSave } from '../worker/game/save';
import type { CrashReport, SaveV1 } from '../worker/protocol';
import { lastError, SAY } from './say';

/** Give the player a JSON file with this text. */
export function download(name: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** Download the crash report (with the game as it was, so it can be loaded and replayed) as pipeline-city-crash-<tick>.json. */
export function exportCrash(r: CrashReport): void {
  download(`pipeline-city-crash-${r.tick}.json`, JSON.stringify(r, null, 1));
}

/** Download only the game from a crash report, as a normal save file. */
export function exportCrashSave(r: CrashReport): void {
  if (r.save) {
    download(`pipeline-city-${r.tick}.json`, JSON.stringify(r.save, null, 1));
  }
}

/** Read a save file and check it. A file that is no save sets `lastError` (in the player's words) and gives null. Nothing starts: the caller may ask first (`panels/loadgame.ts`). */
export async function readSaveFile(file: File): Promise<SaveV1 | null> {
  try {
    return parseSave(JSON.parse(await file.text()));
  } catch (error) {
    // (a file that is not JSON is not a save; a save this version cannot read is from another version, or damaged)
    lastError.value =
      error instanceof SyntaxError
        ? `${SAY}That file is not a Pipeline City save. Pick another file, or go back to the menu.`
        : `${
            SAY
          }That save cannot be loaded. It may be from another version of the game, or damaged. Your save is unchanged. Pick another file, or go back to the menu.`;
    return null;
  }
}
