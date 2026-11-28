import { signal } from '@preact/signals';

// Whether the NEW GAME screen (NewGame.tsx) is open, and the mode it opens on.

export const newGameOpen = signal(false);
/** The mode the screen opens on (the sandbox entry asks for the sandbox). */
export const newGameMode = signal<'campaign' | 'sandbox'>('campaign');
export const openNewGame = (mode: 'campaign' | 'sandbox' = 'campaign'): void => {
  newGameMode.value = mode;
  newGameOpen.value = true;
};
