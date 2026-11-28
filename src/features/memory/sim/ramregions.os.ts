// The RAM regions the OS owns while it is up (`ramregions.ts`): its header, its code and its tables. Derived from the memory map only.

import {
  KDATA_BASE,
  KDATA_SLOTS,
  KERNEL_BASE,
  KSLOT_BYTES,
  OS_HEADER_BASE,
  PAGED_TABLES,
  PAGED_TABLES_BYTES,
} from '../../cpu/sim/isa';
import { FMAP, JT_BASE, JT_SLOTS, kdataEndFor, kernelImageFor, KTBL, KTBL_BYTES, FRAME_END } from '../../os/sim/kernel';
import type * as regionTypes from './ramregions';

/** The boot header and the kernel's code. */
function codeRegions(name: string, tier: number): regionTypes.RamRegion[] {
  return [
    {
      id: 'os-header',
      kind: 'os',
      name: 'OS header',
      note: 'The boot header: magic, queue and program slots, where the spool starts.',
      lo: OS_HEADER_BASE,
      hi: KERNEL_BASE,
    },
    {
      id: 'os-kernel',
      kind: 'os',
      name,
      note: "The kernel's code: it ingests keys, loads a job from the spool, runs it and flashes the result.",
      lo: KERNEL_BASE,
      hi: KERNEL_BASE + kernelImageFor(tier).length * 4,
    },
  ];
}

/** The page tables of the paged OS (tier 2 and up). */
const PAGE_TABLES: regionTypes.RamRegion = {
  id: 'os-tables',
  kind: 'osdata',
  name: 'Page tables',
  note: 'The page tables of the running program: one level 1 table and the level 2 tables it points to.',
  lo: PAGED_TABLES,
  hi: PAGED_TABLES + PAGED_TABLES_BYTES,
};

/** The kernel's job slots; the preemptive OS (tier 3 and up) keeps the processes there. */
function slotRegion(tier: number): regionTypes.RamRegion {
  const pre = tier >= 3;
  return {
    id: 'os-table',
    kind: 'osdata',
    name: pre ? 'Job table and processes' : 'Job table',
    note: pre
      ? `${KDATA_SLOTS} job slots of ${KSLOT_BYTES} bytes, each program's saved registers and the map of RAM frames.`
      : `${KDATA_SLOTS} job slots of ${KSLOT_BYTES} bytes: state, key, length, spool block and the result text.`,
    lo: KDATA_BASE,
    hi: kdataEndFor(tier),
  };
}

/** The extra tables of the preemptive OS. */
function preemptiveRegions(): regionTypes.RamRegion[] {
  return [
    {
      id: 'os-jtable',
      kind: 'osdata',
      name: 'Job table',
      note: `${JT_SLOTS} job slots of ${KSLOT_BYTES} bytes (the queue uses as many as the spool map holds): state, key, length, spool block and the result text.`,
      lo: JT_BASE,
      hi: JT_BASE + JT_SLOTS * KSLOT_BYTES,
    },
    {
      id: 'os-ktable',
      kind: 'osdata',
      name: 'Kernel page table',
      note: "The kernel's own address space: all of RAM, mapped to itself.",
      lo: KTBL,
      hi: KTBL + KTBL_BYTES,
    },
    {
      id: 'os-fmap',
      kind: 'osdata',
      name: 'Frame map',
      note: "One word per 256-byte frame of RAM: free, or whose it is (a program's image, its memory or its page tables).",
      lo: FMAP,
      hi: FMAP + 4 * FRAME_END,
    },
  ];
}

/** Everything the OS called `name` of this tier holds in RAM, from low to high in the legend's order. */
export function osRegions(name: string, tier: number): regionTypes.RamRegion[] {
  return [
    ...codeRegions(name, tier),
    ...(tier >= 2 ? [PAGE_TABLES] : []),
    slotRegion(tier),
    ...(tier >= 3 ? preemptiveRegions() : []),
  ];
}
