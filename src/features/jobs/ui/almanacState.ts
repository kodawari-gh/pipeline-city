// What the almanac has open (the job picked, the tab, the groups folded) and the few words its files share (docs/JOBS.md).
import { signal } from '@preact/signals';
import { dexEntry, dexGroup } from '../sim/jobdex';
import type * as jobdexTypes from '../sim/jobdex';
import { CODE_SOURCE } from '../sim/jobcode';
import type * as jobcodeTypes from '../sim/jobcode';
import { gpuKernelOf } from '../../gpu/sim/gpucode';

export const almanacOpen = signal(false);
export const toggleAlmanac = (): void => {
  almanacOpen.value = !almanacOpen.value;
};
export const closeAlmanac = (): void => {
  almanacOpen.value = false;
};
export const picked = signal<string | null>(null);
export type Tab = 'asm' | 'gpu' | 'cpp' | 'python';
export const tab = signal<Tab>('asm');
/** The lanes the kernel on show is assembled for: the cards have 8, 16 and 32. */
export const gpuLanes = signal(8);
/** The tab a job opens on: a graphics job opens on the kernel the card runs, any other on its assembly. */
const tabFor = (id: string): Tab => (gpuKernelOf(CODE_SOURCE[id]?.template ?? '') ? 'gpu' : 'asm');
/** The assembly view: the listing (addresses, bytes, heat) or the assembler text. */
export const asmText = signal(false);
export const scaleOf = signal<Record<string, number>>({});
/** Groups the player has collapsed (the ones still to come start collapsed). */
export const shut = signal<Record<string, boolean>>({ soon: true });
export const tipOpen = signal<string | null>(null);
/** Open the almanac on a kind of job (the job log links here); a kind the almanac does not know opens it as it is. */
export const openAlmanacFor = (id: string): void => {
  if (dexEntry(id)) {
    picked.value = id;
    tab.value = tabFor(id);
    tipOpen.value = null;
    const g = dexGroup(id);
    if (g) {
      shut.value = { ...shut.value, [g.id]: false };
    }
  }
  almanacOpen.value = true;
};
/** Pick entry `id` (moving to its tab when it or the open tab is the GPU one) and close the tip. */
export function pick(id: string): void {
  picked.value = id;
  if (tab.value === 'gpu' || tabFor(id) === 'gpu') {
    tab.value = tabFor(id);
  }
  tipOpen.value = null;
}

export type State = jobdexTypes.DexSnap['state'];
export const isMet = (s: State): boolean => s === 'seen' || s === 'done';
export const pct = (x: number): string => `${Math.round(x * 100)}%`;
export const MIX_NAME: Record<jobcodeTypes.OpClass, string> = {
  alu: 'Arithmetic',
  ld: 'Load',
  st: 'Store',
  mul: 'Multiply',
  br: 'Branch',
  sys: 'System',
};
