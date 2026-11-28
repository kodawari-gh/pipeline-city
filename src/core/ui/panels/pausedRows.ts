// The five rows of the Paused screen's spine: Resume, Save now, Settings, Controls, Main menu (Paused.ts).

import { batch } from '@preact/signals';
import { autosaveAt, lastRunSpeed, saveNow, saving } from '@/app/store';
import { menuReturnFocus, openControlsFromMenu, openSettings } from '../state';
import { leaveGame } from '../leave';
import { menuTrigger } from './pausedKeys';

export interface Row {
  label: string;
  meta?: string;
  hero?: boolean;
  title?: string;
  run: () => void;
}

/** What the rows read and do: the "saved" flash and the screen's close. */
export interface RowCtx {
  readonly saved: boolean;
  readonly setSaved: (v: boolean) => void;
  readonly close: () => void;
}

function savedAgo(at: number): string {
  const secs = Math.round((Date.now() - at) / 1000);
  if (secs < 60) {
    return `saved ${Math.max(0, secs)} s ago`;
  }
  const min = Math.floor(secs / 60);
  return min < 60 ? `saved ${min} min ago` : `saved ${Math.floor(min / 60)} h ago`;
}

/** The meta of Save now: how long ago the game was saved (SPEC §5.10, the sample "saved 10 s ago"). */
function saveMeta(busy: boolean, justSaved: boolean, at: number | null): string {
  if (busy) {
    return 'saving…';
  }
  if (justSaved) {
    return 'saved just now';
  }
  return at === null ? 'not saved yet' : savedAgo(at);
}

const resumeRow = (c: RowCtx): Row => ({
  label: 'Resume',
  meta: `at ${lastRunSpeed.value / 4}x`,
  hero: true,
  title: 'Resume the game at the speed it ran at',
  run: () => {
    c.close();
    menuTrigger()?.focus();
  },
});

const saveRow = (c: RowCtx): Row => ({
  label: 'Save now',
  meta: saveMeta(saving.value, c.saved, autosaveAt.value),
  title: 'Save the game now. It also saves by itself every 10 seconds.',
  run: () => {
    saveNow(() => {
      c.setSaved(true);
      setTimeout(() => {
        c.setSaved(false);
      }, 1800);
    });
  },
});

// Settings and Controls leave the menu for their own screen: the clock stays held (batch: no resume between the two writes).
const settingsRow = (c: RowCtx): Row => ({
  label: 'Settings',
  title: 'Picture, light, detail and the interface size',
  run: () => {
    batch(() => {
      c.close();
      menuReturnFocus.value = 'Settings';
      openSettings('paused');
    });
  },
});

const CONTROLS_ROW: Row = {
  label: 'Controls',
  title: 'Every key and mouse move (press ? any time)',
  run: () => {
    openControlsFromMenu();
  },
};

const MAIN_ROW: Row = {
  label: 'Main menu',
  meta: 'saves first',
  title: 'Save the game and go back to the main menu',
  run: () => {
    leaveGame();
  },
};

/** The rows, top to bottom. */
export const pauseRows = (c: RowCtx): Row[] => [resumeRow(c), saveRow(c), settingsRow(c), CONTROLS_ROW, MAIN_ROW];
