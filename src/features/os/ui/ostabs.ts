// The OS window's tabs and the load history its graphs draw (the pages are in `OsViews.tsx`).

import type { IconName } from '../../economy/ui/shop/picker';
import type { ResRow } from './osui';

export type OsTab = 'monitor' | 'procs' | 'disks' | 'apps';
export const OS_TABS: { id: OsTab; label: string; icon: IconName }[] = [
  { id: 'monitor', label: 'Performance', icon: 'cpu' },
  { id: 'procs', label: 'Processes', icon: 'slot' },
  { id: 'disks', label: 'Disk allocation', icon: 'disk' },
  { id: 'apps', label: 'Apps', icon: 'bolt' },
];

/** The samples a graph holds. */
export const HISTORY = 60;
/** Rolling load history per resource, sampled while the window is open (the graphs of a task manager). */
export type OsHistory = Map<string, number[]>;
export function sampleHistory(history: OsHistory, rows: ResRow[], times = 1): void {
  for (const r of rows) {
    const h = history.get(r.id) ?? Array.from<number>({ length: HISTORY }).fill(0);
    // (`times`: seconds that went by since the last sample, when the screen drew less often than the machine ticked)
    for (let i = 0; i < Math.min(times, HISTORY); i++) {
      h.push(r.load ?? 0);
    }
    while (h.length > HISTORY) {
      h.shift();
    }
    history.set(r.id, h);
  }
}
