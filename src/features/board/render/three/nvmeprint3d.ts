// What the NVMe stick's prints (nvmelabel3d.ts, nvmeinsert3d.ts, nvmesticker3d.ts) share.
import type * as nvmeframe3dTypes from './nvmeframe3d';

/** The print's pixels a mm. */
export const PX = 40;
export const u = (mm: number): number => mm * PX;
export const capOf = (look: nvmeframe3dTypes.NvmeLook): string => `${Math.round(look.capacityBytes / 1024)}K`;
