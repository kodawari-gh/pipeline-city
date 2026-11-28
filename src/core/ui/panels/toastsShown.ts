import { controlsOpen, gameMenuOpen, settingsOpen, toasts } from '../state';
import { newGameOpen } from './newGameState';

/** The hint toast on screen. Held while a menu screen is open (SPEC 4.10): a toast never covers a menu row. The newest shows after it closes. */
export function visibleToasts(): typeof toasts.value {
  const held = gameMenuOpen.value || settingsOpen.value || controlsOpen.value || newGameOpen.value;
  return held ? [] : toasts.value.slice(-1);
}
