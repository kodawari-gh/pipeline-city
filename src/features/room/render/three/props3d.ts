// The room's props in 3D, modelled on the owner's reference image (docs/3D_STYLE.md "Look decision"): the architect lamp (`propLamp.ts`), the
// monitor with its standby screen (`propMonitor.ts`), the digital clock (`propClock.ts`), a tea cup steaming on its saucer (`propCup.ts`), the
// keyboard (`propKeyboard.ts`), the mouse (`propMouse.ts`) and a notebook (`propNotebook.ts`); the sill's aloe: `plants3d.ts`.
// Each builder returns a group in world units (x and y from the 2D layout, y flipped; z out of the wall) and keeps what `frame` animates.
export { DigitalClock } from './propClock';
export { steam, teaCup } from './propCup';
export type { Cup } from './propCup';
export { KEY_LEAD, keyboard } from './propKeyboard';
export { lamp } from './propLamp';
export type { Lamp } from './propLamp';
export { Monitor } from './propMonitor';
export { mouse } from './propMouse';
export { notebook } from './propNotebook';
export type { Screen } from './propScreen';
