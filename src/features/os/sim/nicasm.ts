// What the pieces of the kernel's network driver share (`nicdriver.ts` puts them together): its view of the kernel it is built into, and the addresses of the ring slots and header words.
import {
  NIC_RX_AT,
  NIC_RX_SLOT_BYTES,
  NIC_RX_SLOTS,
  NIC_TX_AT,
  NIC_TX_SLOT_BYTES,
  NIC_TX_SLOTS,
  NICA,
  NICK,
  OS_HEADER,
} from '@/core/sim/memmap';

/** What the driver needs from the kernel it is built into. */
export interface NicDriverEnv {
  /** The job table's address. */
  kd: number;
  /** The lines that put the end of the usable job table into `end` (clobbers only `end`), given the table's start in `base`. */
  jtEnd: (end: string, base: string) => string[];
  /** The kernel spools to the drive the block's top byte names (`spool_port`); the resident OS 1 has its own drive only. */
  spoolPort: boolean;
  /** The address of the job sequence counter (the queue order). */
  seqAt: number;
}

export const word = (n: number): number => 4 * n;
export const nk = (k: keyof typeof NICK): number => NICA + NICK[k];
export const hdr = (k: keyof typeof OS_HEADER): number => 4 * OS_HEADER[k];

/** The ring sizes are powers of two: the slot of an index is `index & (slots - 1)`. */
if ((NIC_RX_SLOTS & (NIC_RX_SLOTS - 1)) !== 0 || (NIC_TX_SLOTS & (NIC_TX_SLOTS - 1)) !== 0) {
  throw new Error('NIC rings must have a power of two slots');
}

/** The lines that put the address of the receive slot of index `idx` into `out` (clobbers t3). */
export const rxSlot = (out: string, idx: string): string[] => [
  `  andi ${out}, ${idx}, ${NIC_RX_SLOTS - 1}`,
  `  li t3, ${NIC_RX_SLOT_BYTES}`,
  `  mul ${out}, ${out}, t3`,
  `  li t3, ${NIC_RX_AT}`,
  `  add ${out}, ${out}, t3`,
];

/** The lines that put the address of the transmit slot of index `idx` into `out` (clobbers t3). */
export const txSlot = (out: string, idx: string): string[] => [
  `  andi ${out}, ${idx}, ${NIC_TX_SLOTS - 1}`,
  `  li t3, ${NIC_TX_SLOT_BYTES}`,
  `  mul ${out}, ${out}, t3`,
  `  li t3, ${NIC_TX_AT}`,
  `  add ${out}, ${out}, t3`,
];
