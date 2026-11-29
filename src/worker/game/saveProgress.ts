// The tutorial milestones a save carries: their shape, their key list and a fresh set. save.ts re-exports them.

/** Tutorial milestones, sticky once true. See docs/ASSEMBLY.md. */
export interface Progress {
  cpuInstalled: boolean;
  psuInstalled: boolean;
  ramInstalled: boolean;
  monitorInstalled: boolean;
  atxConnected: boolean;
  cpuPowerConnected: boolean;
  videoConnected: boolean;
  /** Both cords from the wall (the PC's and the monitor's) were plugged in (sticky; a save from before them has it true). */
  mainsConnected: boolean;
  poweredOn: boolean;
  firstKeyPlugged: boolean;
  firstJobDone: boolean;
  firstKeyEjected: boolean;
  firstPurchase: boolean;
  /** A CPU cooler was mounted on the CPU (sticky; derived from the board when loading an older save). */
  coolerInstalled: boolean;
  /** A storage device was installed (v3). */
  storageInstalled: boolean;
  /** A power-on with a key plugged happened after the first key was handed back: the manual boot loop was done once. */
  firstManualCycle: boolean;
  /** An OS was installed on a storage device (v3). */
  osInstalled: boolean;
  /** A job ingested and run by the OS was delivered to its client (v3). */
  firstOsJob: boolean;
  /** Network milestones (docs/NETWORK.md "Tutorial"): an ISP plan bought, a router installed, the ethernet cable plugged, the link up, a job delivered over the network. */
  ispBought: boolean;
  routerInstalled: boolean;
  lanConnected: boolean;
  linkUp: boolean;
  firstNetJob: boolean;
}

export const PROGRESS_KEYS: readonly (keyof Progress)[] = [
  'cpuInstalled',
  'psuInstalled',
  'ramInstalled',
  'monitorInstalled',
  'atxConnected',
  'cpuPowerConnected',
  'videoConnected',
  'mainsConnected',
  'poweredOn',
  'firstKeyPlugged',
  'firstJobDone',
  'firstKeyEjected',
  'firstPurchase',
  'storageInstalled',
  'osInstalled',
  'firstOsJob',
  'coolerInstalled',
  'firstManualCycle',
  'ispBought',
  'routerInstalled',
  'lanConnected',
  'linkUp',
  'firstNetJob',
];

/** Milestones added after the tutorial existed (v3): "all" (an existing or preassembled player) leaves them false. */
export const NEW_FLAGS: ReadonlySet<keyof Progress> = new Set<keyof Progress>([
  'storageInstalled',
  'osInstalled',
  'firstOsJob',
  'ispBought',
  'routerInstalled',
  'lanConnected',
  'linkUp',
  'firstNetJob',
]);

export const newProgress = (all = false): Progress =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every key of `Progress` is in PROGRESS_KEYS
  Object.fromEntries(PROGRESS_KEYS.map((k) => [k, all && !NEW_FLAGS.has(k)])) as unknown as Progress;
