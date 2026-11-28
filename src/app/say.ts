// What the error notice shows (`store.ts` re-exports `lastError`).

import { signal } from '@preact/signals';

/** A `lastError` that starts with this is the app's own plain sentence (a bad file, a game that would not start): the notice shows it as it is, with no "Not now:" (`friendlyError`). */
export const SAY = 'say: ';

/** The latest error, until the player dismisses it. */
export const lastError = signal<string | null>(null);
