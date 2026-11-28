// The browser's connection state, and the notice the game shows while offline (`store.ts` re-exports them).

import { signal } from '@preact/signals';
import { lastError, SAY } from './say';

/** What the browser reports; undefined where there is no browser, or one that does not say. */
const reported: boolean | undefined = typeof navigator === 'undefined' ? undefined : navigator.onLine;

/** Whether the browser says the player is online. Offline, the game still runs; pictures that come from the server may not show (`setOnline`). */
export const online = signal(reported !== false);

/** Offline: the game still runs, and the way forward is a reload once the connection is back (the pictures load on the page's start). */
const OFFLINE_NOTICE = `${
  SAY
}You are offline. The game still runs, but pictures from the server may not show. Reconnect, then reload the page.`;

/** Record the browser's connection state. Going offline shows the notice in `lastError`; coming back online clears it. */
export function setOnline(on: boolean): void {
  online.value = on;
  if (!on) {
    lastError.value = OFFLINE_NOTICE;
  } else if (lastError.peek() === OFFLINE_NOTICE) {
    lastError.value = null;
  }
}

/** Follow the browser's online and offline events. Called once, when the page starts: a page opened offline shows the notice at once. */
export function watchConnection(): void {
  if (typeof window === 'undefined') {
    return;
  }
  globalThis.window.addEventListener('offline', () => {
    setOnline(false);
  });
  globalThis.window.addEventListener('online', () => {
    setOnline(true);
  });
  if (!online.peek()) {
    setOnline(false);
  }
}
