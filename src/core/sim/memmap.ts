// Memory map. Byte-addressed, little-endian, 32-bit address space.
// RAM starts at 0 and programs are loaded there; PC resets to RAM_BASE.

export const RAM_BASE = 0x00_00_00_00;
export const RAM_DEFAULT_SIZE = 64 * 1024;

/** Memory-mapped text display: DISPLAY_COLS x DISPLAY_ROWS bytes of ASCII, row-major. */
export const DISPLAY_BASE = 0x40_00_00_00;
export const DISPLAY_COLS = 64;
export const DISPLAY_ROWS = 16;
export const DISPLAY_SIZE = 0x10_00; // reserved window (cols*rows fits inside)

/** Device status/command registers (word-sized, polled by programs). */
export const STATUS_BASE = 0x40_01_00_00;
export const STATUS_SIZE = 0x10_00;

// ---- Interrupt controller (docs/CPU.md "Interrupts"). Word registers, offsets from INTC_BASE.

export const INTC_BASE = 0x40_04_00_00;
export const INTC_SIZE = 0x1_00;
export const INTC_REG = {
  /** ro: lines raised and not yet acknowledged (bit n = line n). */
  PENDING: 0x00,
  /** rw: lines allowed to interrupt the CPU. Reset: 0. */
  MASK: 0x04,
  /** wo: write 1 bits to clear them in PENDING. */
  ACK: 0x08,
  /** rw: where the CPU jumps on an interrupt. */
  VECTOR: 0x0c,
  /** rw: where `iret` returns to (set by the CPU on entry: the next instruction the interrupted program would have run). */
  EPC: 0x10,
  /** ro: the line of the interrupt that was taken last. */
  CAUSE: 0x14,
  /** rw: bit0 = interrupts enabled. Cleared by the CPU on entry, set again by `iret`. Reset: 0. */
  CTRL: 0x18,
  /** ro: how many interrupts the CPU has taken. */
  COUNT: 0x1c,
  // ---- Per-core registers (docs/MULTICORE.md section 4): each core sees its own bank at these addresses.
  /** rw: display row base. A display access from this core lands that many rows lower (the OS sets it when it switches a job in). Reset: 0. */
  ROW_BASE: 0x20,
  /** ro: the number of the core reading it. */
  CORE_ID: 0x24,
  /** ro: how many cores the machine has. */
  CORES: 0x28,
  /** wo: a mask of cores; each one gets an `IRQ.IPI` interrupt (an inter-processor interrupt). */
  IPI: 0x2c,
  /** rw: write nonzero and this core stops fetching; what is already in its pipeline finishes, then it sleeps (idle power) until a line that is not
   * masked is pending; reads 1 while parked. Follow the write with a jump back to it (an idle loop), not with code that must wait for the wake. */
  PARK: 0x30,
  /** rw, 16 words from here: `ROUTE + 4 * line` holds the core that takes a device line (default 0). Shared by all cores. */
  ROUTE: 0x40,
} as const;
/** Lines with a route register. */
export const INTC_ROUTES = 16;
/** Interrupt lines. The lowest pending line wins. */
export const IRQ = { TIMER: 0, NIC: 1, DISK: 2, USB: 3, IPI: 4 } as const;

// ---- PCH (platform controller hub): boot ROM shadow, USB host controller, display control. See docs/ASSEMBLY.md.

/** The boot ROM image is shadowed into RAM at address 0 at power-on; the CPU starts executing there. */

/** Fixed ROM entry a finished job jumps to (hosted programs end with `li t0, ROM_DONE_VECTOR; jalr zero, t0, 0`). */
export const ROM_DONE_VECTOR = 0x10;
/** The loader copies the key's program here and jumps to it. Everything below is ROM. */
export const USER_BASE = 0x10_00;
/** Display row where a hosted job writes its output (POST text uses the rows above it). */
export const JOB_ROW = 8;

export const PCH_BASE = 0x40_02_00_00;
export const PCH_SIZE = 0x50_00;
/** Registers (word-sized): offsets from PCH_BASE. */
export const PCH_REG = {
  /**
   * ro: bit0 key plugged, bit1 key already holds a result, bit2 a key was pulled since the last CTRL bit1 acknowledge,
   * bit3 key enumerated (USB ready; only reported once the ROM has handed over to an OS), bit4 result being flashed onto the key.
   */
  STATUS: 0x00,
  /** ro: program length of the plugged key, in words. */
  KEY_LEN: 0x04,
  /** rw: boot phase, written by the ROM (see PchPhase). */
  PHASE: 0x08,
  /** wo: bit0 blank the display, bit1 acknowledge a key removal (clears STATUS bit2). */
  CTRL: 0x0c,
  /** ro: installed RAM in KiB. */
  RAM_KB: 0x10,
  /** ro: CPU tier. */
  CPU_TIER: 0x14,
  /** wo: result length in words (what the ROM copied into the result window). */
  RESULT_LEN: 0x18,
  /** wo: write 1 to tell the key the job is done (it keeps the result). */
  DONE: 0x1c,
  /** rw: POST progress marks written by the ROM. */
  PROGRESS: 0x20,
  /** ro: base address of the storage port holding a bootable OS, or 0 (the ROM then runs the per-job key loader). */
  BOOT_DEV: 0x24,
  /** rw: the ROM sets 1 when it hands over to the kernel (a finished job then jumps to the kernel, not the ROM epilogue). */
  OS_MODE: 0x28,
  /** ro: id of the plugged key (the client's job number). */
  KEY_ID: 0x2c,
} as const;
/** Read-only window onto the plugged key's program (word reads). */
export const PCH_KEY_WINDOW = 0x10_00;
export const PCH_KEY_WINDOW_SIZE = 0x30_00;
/** Write window for the result words the ROM copies back to the key. */
export const PCH_RESULT_WINDOW = 0x40_00;
export const PCH_RESULT_WORDS = 8;

/** Values of PCH_REG.PHASE. */
export const PchPhase = {
  Off: 0,
  Posting: 1,
  Waiting: 2,
  Loading: 3,
  Running: 4,
  Writing: 5,
  Done: 6,
  /** OS mode (the kernel writes these): booting the kernel from disk, idle, ingesting a key, running a job, flashing a result. */
  OsBoot: 7,
  OsIdle: 8,
  OsIngest: 9,
  OsRun: 10,
  OsFlash: 11,
  /** No-OS flow: the ROM looks for a key once, after POST. Halted = the job is done (result written), NoMedia = no key at boot. Both spin until power-off. */
  Halted: 12,
  NoMedia: 13,
} as const;

export * from './memmapOs';

// ---- Memory protection unit (docs/OS.md "Memory protection"). Word registers, offsets from MPU_BASE.

export const MPU_BASE = 0x40_10_00_00;
export const MPU_SIZE = 0x1_00;
export const MPU_REG = {
  /** rw: 1 = stores into the protected ranges are refused and fault. The kernel sets it just before it jumps to a job. Reset: 0. */
  ENABLE: 0x00,
  /** rw: the two protected ranges [LO, HI) of RAM (the boot ROM; the OS header, kernel and job table). Reset: empty. */
  R0_LO: 0x04,
  R0_HI: 0x08,
  R1_LO: 0x0c,
  R1_HI: 0x10,
  /** ro: faults since power-on, and the address the last refused store aimed at. */
  FAULTS: 0x14,
  FAULT_ADDR: 0x18,
} as const;
/** The result text of a job the OS killed for writing to protected memory. */

// ---- Interval timer (docs/OS.md "Preemption"). Word registers, offsets from TIMER_BASE.

export const TIMER_BASE = 0x40_12_00_00;
export const TIMER_SIZE = 0x1_00;
export const TIMER_REG = {
  /** rw: CPU cycles between TIMER interrupts; 0 turns the timer off (reset). Writing restarts the count. */
  INTERVAL: 0x00,
  /** ro: interrupts raised since power-on. */
  COUNT: 0x04,
  /** wo: any write raises the TIMER line now and restarts the count (a program giving up the rest of its slice). */
  KICK: 0x08,
} as const;

// ---- Memory management unit (docs/VM.md). Word registers, offsets from MMU_BASE.

export const MMU_BASE = 0x40_11_00_00;
export const MMU_SIZE = 0x1_00;
/** Addresses from here up are devices: never translated. */
export const DEVICE_BASE = 0x40_00_00_00;
export const MMU_REG = {
  /** ro: bit 0 this CPU has an MMU, bit 1 translation is on. */
  STATUS: 0x00,
  /** wo: bit 0 translation on, bit 1 flush the TLB. */
  CONTROL: 0x04,
  /** rw: physical address of the level 1 table (writing it flushes the TLB). */
  TABLE: 0x08,
  /** rw: where the CPU goes on a page fault (the OS's handler; translation is off there). */
  VECTOR: 0x0c,
  /** ro: the faulting virtual address and why (`VmFault`) of the last fault. */
  FAULT_ADDR: 0x10,
  FAULT_CAUSE: 0x14,
  /** ro: TLB entries, and page faults taken since power-on. */
  TLB_ENTRIES: 0x18,
  FAULTS: 0x1c,
} as const;
/** Table entry bits (the frame is bits 8 and up). */
export const PteBit = { Valid: 1, Write: 2, Exec: 4 } as const;
/** Why a translation failed (MMU_REG.FAULT_CAUSE). */
export const VmFault = { None: 0, NotPresent: 1, Write: 2, Exec: 3, Range: 4 } as const;
/** The interrupt-controller cause a page fault shows. */
export const FAULT_CAUSE_LINE = 30;

export * from './memmapAccel';

// ---- The network interface (docs/NETSTACK.md section 3.1). Word registers, offsets from NIC_BASE. One device, bound to the uplink port the cable is in.
//
// The NIC moves data by DMA, in its own clock domain. The kernel gives it two rings in RAM (the area at `NICA`): the receive ring the NIC writes a segment into and the transmit ring the kernel
// drops a result into. Indexes are free-running counters (a ring slot is `index % slots`; the ring is full when `head - tail` is the slot count). The NIC raises line `IRQ.NIC`.

export const NIC_BASE = 0x40_17_00_00;
export const NIC_SIZE = 0x1_00;
export const NIC_REG = {
  /** ro: NicStatus bits. */
  STATUS: 0x00,
  /** rw: NicCtrl bits. Reset: 0 (the NIC is off until the kernel enables it, so nothing reaches RAM before the kernel is ready). */
  CTRL: 0x04,
  /** rw: the receive ring's address in RAM, and its slot count. */
  RX_BASE: 0x08,
  RX_SLOTS: 0x0c,
  /** ro: the NIC's write index. rw: the kernel's read index (`RX_TAIL`): the slots from tail up to head wait for the kernel. */
  RX_HEAD: 0x10,
  RX_TAIL: 0x14,
  /** rw: the transmit ring's address and slot count. */
  TX_BASE: 0x18,
  TX_SLOTS: 0x1c,
  /** ro: the NIC's read index. rw: the kernel's write index (`TX_TAIL`): writing it rings the doorbell, the slots from head up to tail are ready to send. */
  TX_HEAD: 0x20,
  TX_TAIL: 0x24,
  /** ro, since power-on: segments written to the ring, segments dropped (the ring was full), packets sent, interrupts raised. */
  STAT_RX: 0x28,
  STAT_DROP: 0x2c,
  STAT_TX: 0x30,
  STAT_IRQ: 0x34,
} as const;
/** `STATUS` bits: the link is up (cable, router, power), a segment waits in the ring, a packet waits to be sent, a segment was dropped since the last reset, the NIC is enabled. */
export const NicStatus = { Link: 1, RxPending: 2, TxBusy: 4, Dropped: 8, Enabled: 16 } as const;
/** `CTRL` bits: the NIC runs, it raises the line for a received segment, for a sent packet, and when the link goes up or down. */
export const NicCtrl = { Enable: 1, RxIrq: 2, TxIrq: 4, LinkIrq: 8 } as const;
/** A received segment carries up to one spool block of the job's program: 64 words. */
export const NIC_SEG_WORDS = 64;
/** A receive slot: the header (the job's key, the segment number, the segments in the job, the words this segment holds, the words in the program, flags) then the payload, zero padded. */
export const NIC_RX_HEAD_WORDS = 6;
export const NicRx = { KEY: 0, SEQ: 1, COUNT: 2, NWORDS: 3, TOTAL: 4, FLAGS: 5 } as const;
export const NIC_RX_SLOT_BYTES = 4 * (NIC_RX_HEAD_WORDS + NIC_SEG_WORDS);
export const NIC_RX_SLOTS = 4;
/**
 * A transmit slot: status (`NicTx`), the job's key, the words that follow (0: an acknowledgement, no result), the argument (a result: the job table slot it came from; an acknowledgement: the
 * next segment the kernel wants in the low byte, `NIC_ACK_NEXT_MASK`, and the stamp of the segment it answers above it, `NIC_STAMP_SHIFT`), then the result words.
 */
export const NIC_TX_HEAD_WORDS = 4;
export const NicTxSlot = { STATUS: 0, KEY: 1, NWORDS: 2, ARG: 3 } as const;
export const NIC_TX_SLOT_BYTES = 4 * (NIC_TX_HEAD_WORDS + PCH_RESULT_WORDS);
export const NIC_TX_SLOTS = 4;
/** A transmit slot's status: free, ready for the NIC (the kernel wrote it), done (the NIC sent it and wrote this back by DMA). */
export const NicTx = { Free: 0, Ready: 1, Done: 2 } as const;
/** The header flag of a segment the host replays from the spool after a boot (nothing came over the wire). */
export const NIC_FLAG_REPLAY = 1;
/** The header flag of a reset: the sender gave the transfer up, and the kernel may free the job's slot if it is still receiving it. It carries no payload and is not acknowledged. */
export const NIC_FLAG_ABORT = 2;
/**
 * The rest of a segment's flags word is a stamp: the sender's clock when the segment left, in ticks, `NIC_STAMP_BITS` of it (a TCP timestamp option). The kernel copies it into the acknowledgement
 * it sends (`NicTxSlot.ARG`, above the segment number in the low byte), so the sender can time the round trip of every segment, even one it sent twice.
 */
export const NIC_STAMP_SHIFT = 8;

export const NIC_STAMP_MASK = 0xff_ff_ff;
export const NIC_ACK_NEXT_MASK = 0xff;
/**
 * The RAM the kernel keeps for the NIC, above the kernel image of every tier and below the job table: its own words, the receive ring and the transmit ring. It lies inside the range
 * the OS protects from the jobs (the OS header to the end of its data), so a job cannot touch it.
 */
export const NICA = 0xda_00;
export const NIC_RX_AT = NICA + 0x40;
export const NIC_TX_AT = NIC_RX_AT + NIC_RX_SLOTS * NIC_RX_SLOT_BYTES;
export const NIC_AREA_END = NIC_TX_AT + NIC_TX_SLOTS * NIC_TX_SLOT_BYTES;
/**
 * The kernel's words in the NIC area (byte offsets from `NICA`): the next transmit slot to reclaim, the link as the last pass saw it, the network jobs in the table (a counter: the kernel scans for
 * finished ones only while it is above zero), the segments written to the spool, the segments thrown away, the results posted, and the flag of the kernels that take the NIC's interrupt (OS 3 and up): the handler sets it,
 * the kernel's loop clears it and runs the driver (the bottom half).
 */
export const NICK = { TXC: 0x00, LINK: 0x04, JOBS: 0x08, GOT: 0x0c, DROPS: 0x10, SENT: 0x14, EV: 0x18 } as const;
