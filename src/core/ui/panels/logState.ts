// The job log's view state: whether it is open, the picked job and the order of the list.
import { signal } from '@preact/signals';

export const logOpen = signal(false);
export const toggleLog = (): void => {
  logOpen.value = !logOpen.value;
};
export const closeLog = (): void => {
  logOpen.value = false;
};
export const picked = signal<number | null>(null);
export const order = signal<'new' | 'slow'>('new');
