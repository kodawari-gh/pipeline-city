// The UI's commands to the sim: each sends one message (`protocol.ts`, `ToSim`). `store.ts` exports them.
import type { ToSim } from '../worker/protocol';
import * as simLink from './simLink';

/** A UI command: it sends the message that its arguments make. */
const command =
  <A extends unknown[]>(message: (...args: A) => ToSim) =>
  (...args: A): simLink.Sent =>
    simLink.send(message(...args));

export const purchase = command((id: string) => ({ type: 'purchase', id }));
/** Sell a spare part from the inventory back for most of its price. */
export const sell = command((invId: string) => ({ type: 'sell', invId }));
/** Drop a part from the queue of installs waiting for the running job (all of them without an id). */
export const cancelSwap = command((invId?: string) => ({ type: 'cancelSwap', invId }));
export const setCpuClock = command((clock: number) => ({ type: 'setCpuClock', clock }));
export const setRamClock = command((deviceId: string, clock: number) => ({ type: 'setRamClock', deviceId, clock }));
export const powerCycle = command(() => ({ type: 'powerCycle' }));
// Assembly and keys (docs/ASSEMBLY.md): each refused action sets `lastError` and always refreshes the snapshot.
export const install = command((invId: string, slotId?: string) => ({ type: 'install', invId, slotId }));
export const uninstall = command((deviceId: string) => ({ type: 'uninstall', deviceId }));
export const connectCable = command((cable: string, port?: string) => ({ type: 'connectCable', cable, port }));
export const disconnectCable = command((cable: string) => ({ type: 'disconnectCable', cable }));
export const powerButton = command(() => ({ type: 'powerButton' }));
export const plugKey = command((keyId: number) => ({ type: 'plugKey', keyId }));
export const ejectKey = command(() => ({ type: 'ejectKey' }));
/** Decline a waiting job (small reputation cost, free in the sandbox); refusals set `lastError`. */
export const declineKey = command((keyId: number) => ({ type: 'declineKey', keyId }));
export const declineJob = command((id: number) => ({ type: 'declineJob', id }));
/** Take the OS off its drive (back to the inventory). Only while the machine is off. */
export const uninstallOs = command(() => ({ type: 'uninstallOs' }));
/** Format a data drive (off only, OS tier 2+); `confirm` accepts losing its datasets. */
export const formatDrive = command((deviceId: string, confirm?: boolean) => ({
  type: 'formatDrive',
  deviceId,
  confirm: confirm ?? false,
}));
/** OS menu: the most queue slots wanted (null: as many as the OS allows). Applies at the next power-on. */
export const setSpoolSlots = command((slots: number | null) => ({ type: 'setSpoolSlots', slots }));
/** OS menu: let a drive hold spool slots or not. Applies at the next power-on. */
export const setDataReserve = command((deviceId: string, blocks: number | null) => ({
  type: 'setDataReserve',
  deviceId,
  blocks,
}));
export const setSpoolAlloc = command((deviceId: string, slots: number | null) => ({
  type: 'setSpoolAlloc',
  deviceId,
  slots,
}));
export const setSpoolDrive = command((deviceId: string, on: boolean) => ({ type: 'setSpoolDrive', deviceId, on }));
/** Accept a cloud-storage contract offer from the job log (optionally on a chosen drive), or turn it down (it just goes away). */
export const acceptContract = command((offerId: number, deviceId?: string) => ({
  type: 'acceptContract',
  offerId,
  deviceId,
}));
export const ignoreContract = command((offerId: number) => ({ type: 'ignoreContract', offerId }));
// Sandbox tools (docs/SANDBOX.md): the sim refuses them outside a sandbox game.
export const spawnKey = command((template: string, scale?: number) => ({ type: 'spawnKey', template, scale }));
export const clearQueue = command(() => ({ type: 'clearQueue' }));
export const repairAll = command(() => ({ type: 'repairAll' }));
export const setReputation = command((value: number) => ({ type: 'setReputation', value }));
export const setLevel = command((level: number) => ({ type: 'setLevel', level }));
/** Follow a logical core of a multicore CPU in the die's detail and the Trace panel. */
export const viewCore = command((core: number) => ({ type: 'viewCore', core }));
export const setJobClasses = command((off: string[]) => ({ type: 'setJobClasses', off }));
export const setJobKinds = command((off: string[]) => ({ type: 'setJobKinds', off }));
/** While paused: run the machine a number of CPU cycles, or one whole base tick (the Trace panel's step buttons). */
export const stepCycles = command((cycles: number) => ({ type: 'step', cycles }));
export const stepTick = command(() => ({ type: 'stepTick' }));
/** While paused: tick the card in a PCIe slot for a number of its cycles. */
export const stepGpu = command((slot: string, cycles: number) => ({ type: 'stepGpu', slot, cycles }));
