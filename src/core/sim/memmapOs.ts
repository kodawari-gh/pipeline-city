// Memory map: the storage ports and the OS (`memmap.ts` re-exports it).

// ---- Storage ports (block devices) and the OS. See docs/BOARD.md (storage) and docs/OS.md.

/** Storage port k (slot ids in STORAGE_PORTS order) sits at STORAGE_BASE + k * STORAGE_STRIDE. */
export const STORAGE_BASE = 0x40_03_00_00;
export const STORAGE_STRIDE = 0x10_00;
/** Slot ids that carry a block device, in port order (the board slot id doubles as the port / clock domain name). The first three keep
 * their addresses from when a board had two SATA ports and one M.2; the bigger boards' extra ports are appended. */
export const STORAGE_PORTS: readonly string[] = [
  'sata0',
  'sata1',
  'm20',
  'sata2',
  'sata3',
  'sata4',
  'sata5',
  'm21',
  'm22',
  'sata6',
  'sata7',
];
/** A block is 64 words. */
export const BLOCK_BYTES = 256;

/** Port registers (word access, offsets from the port base). */
export const STORAGE_REG = {
  /** ro: bit0 busy, bit1 error (bad lba, no media, command while busy), bit2 media present. */
  STATUS: 0x00,
  /** rw: block address for the next command. */
  LBA: 0x04,
  /** wo: 1 = read block LBA into the buffer, 2 = write the buffer to block LBA. Starts when written. */
  CMD: 0x08,
  /** ro: capacity in blocks. */
  BLOCKS: 0x0c,
} as const;
/** The one-block data buffer window. */
export const STORAGE_BUF = 0x1_00;
export const StorageStatus = { Busy: 1, Error: 2, Present: 4 } as const;

/** Boot disk layout: block 0 is the header, the kernel image follows; both are copied to RAM at OS_HEADER_BASE. */
export const OS_HEADER_BASE = 0xc0_00;
export const KERNEL_BASE = 0xc1_00;
/** Kernel entry points: KERNEL_BASE + 0 boots, + 4 is where a finished job lands (the ROM epilogue jumps there in OS mode). */
export const KERNEL_DONE = KERNEL_BASE + 4;
/** + 8 is where the CPU is sent when a job writes to protected memory (the MPU tripped): the kernel ends the job with a fault result. */
export const KERNEL_FAULT = KERNEL_BASE + 8;
/** + 12 is where the MMU sends the CPU on a page fault (OS 2 and up: the kernel maps a page for the program, or kills it). */
export const KERNEL_PAGEFAULT = KERNEL_BASE + 12;
/** + 16 is the timer interrupt (OS 3: the scheduler). */
export const KERNEL_TIMER = KERNEL_BASE + 16;
/** + 20 is where a parked second core starts when the first IPI wakes it (the multicore OS 2, docs/MULTICORE.md); + 24 is its page-fault handler. */
export const KERNEL_SECONDARY = KERNEL_BASE + 20;
export const KERNEL_PAGEFAULT1 = KERNEL_BASE + 24;
/** The multicore OS 3 (docs/OS.md): logical core c takes its timer interrupt at the word KERNEL_TVEC + 4c and its page fault at KERNEL_PVEC + 4c (up to `KERNEL_VEC_CORES` cores). */
export const KERNEL_TVEC = KERNEL_BASE + 28;
export const KERNEL_PVEC = KERNEL_BASE + 60;
export const KERNEL_VEC_CORES = 8;
/** Memory map of a program under the paged OS: the program lives at physical virtual + PAGED_SHIFT, the OS keeps its page tables at PAGED_TABLES and hands out frames to the program from PAGED_HEAP up to the tables. */
export const PAGED_SHIFT = 0x10_00;
export const PAGED_HEAP = 0x60_00;
export const PAGED_TABLES = 0xb0_00;
export const PAGED_TABLES_BYTES = 0x4_00;
/** Header words: magic, total blocks (header + kernel), queue slots, program slots, spool start block, spool blocks per job, OS tier. */
export const OS_MAGIC = 0x31_53_56_4f;
export const OS_HEADER = {
  MAGIC: 0,
  TOTAL_BLOCKS: 1,
  QUEUE_SLOTS: 2,
  PROGRAM_SLOTS: 3,
  SPOOL_LBA: 4,
  SPOOL_BLOCKS: 5,
  TIER: 6,
} as const;
/**
 * The spool map in the header: one word per queue slot (from word `OS_SPOOL_MAP`), the slot's first spool block. The top byte names the drive:
 * 0 is the OS drive, k > 0 is storage port k - 1 (`STORAGE_PORTS` order). The drive ignores that byte in its LBA register (`SPOOL_PORT_SHIFT`).
 */
export const OS_SPOOL_MAP = 8;
export const SPOOL_PORT_SHIFT = 24;
/** Kernel job table in RAM: KDATA_SLOTS slots of KSLOT_BYTES; see docs/OS.md. */
export const KDATA_BASE = 0xe0_00;
export const KDATA_SLOTS = 16;
export const KSLOT_BYTES = 64;
/** Slot word offsets (bytes). */
export const KSLOT = {
  STATE: 0,
  KEY: 4,
  LEN: 8,
  LBA: 12,
  RESULT: 16,
  SEQ: 48,
  THREADS: 52,
  LIVE: 56,
  DEAD: 60,
} as const;
/**
 * Threaded jobs (OS 4, docs/MULTICORE.md section 7, docs/OS.md): a program that wants T > 1 threads starts with the nop `addi zero, zero, T`, which every engine runs
 * as any other nop. The kernel makes T contexts that share the address space; thread k starts at the program's entry with `a0 = k`, `a1 = T` and its stack top at `threadStackTop(k)`.
 * `KSLOT.THREADS` is T, `LIVE` the contexts of the job not yet ended, `DEAD` is set when a thread fault killed the job.
 */
export const MAX_THREADS_PER_JOB = 8;
export const threadStackTop = (k: number): number => (k === 0 ? 0x1_00_00 : 0x8_00_00 + k * 0x10_00);
/** What each extra live thread of a core adds to the load the chip draws (the first thread counts 1): two threads on a core draw 1.15x. `Machine.busyCores` and the compatibility checks use it. */
export const SMT_LOAD_SHARE = 0.15;

/**
 * Job slot states. `Receiving`: the NIC has delivered some of the job's segments and the kernel has written them to the spool (the job is not whole yet). `Sending`: the kernel put the result
 * in the NIC's transmit ring and the NIC has not taken it yet. A job that came over the network has the top bit of its `KSLOT.KEY` set (`NET_KEY`): its result goes out by the NIC, not onto a USB key.
 */
export const JobState = { Free: 0, Receiving: 1, Queued: 2, Running: 3, Result: 4, Sending: 5 } as const;
export const NET_KEY = 0x80_00_00_00;
