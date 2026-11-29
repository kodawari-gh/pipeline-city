// The slow-down of the world while the camera is zoomed in: its pace now, and the player's switch (`store.ts` re-exports them).

import { signal } from '@preact/signals';

/** The share of its pace the world animation runs at while the camera is zoomed in (1: full pace; render/lod.ts `zoomSlow`). The HUD explains it when it is below 1. */
export const zoomSlowdown = signal(1);
const ZOOM_SLOW_KEY = 'pipeline-city.zoomSlow';
const readZoomSlow = (): boolean => {
  try {
    return localStorage.getItem(ZOOM_SLOW_KEY) !== 'off';
  } catch {
    return true;
  }
};
/** Whether zooming in slows the world (default on; kept per viewer). The HUD button next to the speed toggles it. */
export const zoomSlowOn = signal(readZoomSlow());
export function toggleZoomSlow(): void {
  zoomSlowOn.value = !zoomSlowOn.value;
  try {
    localStorage.setItem(ZOOM_SLOW_KEY, zoomSlowOn.value ? 'on' : 'off');
  } catch {
    /* storage blocked: the choice lasts for the session */
  }
}
