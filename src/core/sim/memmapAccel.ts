// Memory map: the accelerators (GPU, TPM, NPU; `memmap.ts` re-exports it).

// ---- GPU cards (PCIe slots). See docs/ACCEL.md "GPU".

/** The card in PCIe slot k (ids in GPU_PORTS order) sits at GPU_BASE + k * GPU_STRIDE. */
export const GPU_BASE = 0x40_05_00_00;
export const GPU_STRIDE = 0x2_00_00; // room for a 64K card behind the register page
/** Slot ids a GPU can sit in (a board has at most four PCIe slots); the slot id doubles as the port and clock domain name. */
export const GPU_PORTS: readonly string[] = ['pcie0', 'pcie1', 'pcie2', 'pcie3'];
/** Card registers (word access, offsets from the port base). */
export const GPU_REG = {
  /** ro: GpuStatus bits. */
  STATUS: 0x00,
  /** wo: 1 = launch the kernel at KERNEL on LANES lanes. Starts when written. */
  CMD: 0x04,
  /** rw: byte address of the kernel in card memory. */
  KERNEL: 0x08,
  /** rw: lanes to run, 0 = all of the card's lanes. */
  LANES: 0x0c,
  /** ro: lanes the card has. */
  LANES_MAX: 0x10,
  /** ro: card memory in bytes. */
  MEM_BYTES: 0x14,
  /** ro: memory banks. */
  BANKS: 0x18,
  /** ro: cycles the last kernel took on the card (bank conflicts included, the PCIe hops not). */
  CYCLES: 0x1c,
  /** ro: why the last launch failed (GpuFault), 0 = fine. */
  FAULT: 0x20,
} as const;
/** The card memory window: word k of card memory is at GPU_MEM + 4k. Kernel code and data share it. */
export const GPU_MEM = 0x10_00;
/** The part of card memory a display on the card's port shows as its frame: where the kernels write their output (gpukernels.ts `KERNEL_LAYOUT.out`, `maxLen`, and `maxPicture` for the picture kernels, 64 wide), as a byte offset and a word count. */
/** The kernel's code in card memory: from address 0 to where its two parameter words begin (`KERNEL_LAYOUT.param`); what the card's view reads back as `code`. */
export const GPU_CODE = { at: 0, words: 0x1_c0 } as const;
export const GPU_FRAME = { at: 0x8_00, words: 2560 } as const;
/** Bits of GPU_REG.STATUS. Done stays set from the end of a launch until the next one. */
export const GpuStatus = { Busy: 1, Error: 2, Present: 4, Done: 8 } as const;
/** Values of GPU_REG.FAULT. */
export const GpuFaultCode = { None: 0, BadLaunch: 1, Kernel: 2 } as const;
/** Ticks the PCIe hop costs each way, in the card's own clock (docs/ACCEL.md "Bus and MMIO"). */
export const GPU_HOP_TICKS = 8;

// ---- TPM (the header slot). See docs/ACCEL.md "TPM".

export const TPM_BASE = 0x40_0e_00_00;
export const TPM_SIZE = 0x10_00;
/** Module registers (word access, offsets from TPM_BASE). */
export const TPM_REG = {
  /** ro: TpmStatus bits. */
  STATUS: 0x00,
  /** wo: a TpmCmd. Starts when written. */
  CMD: 0x04,
  /** rw: first argument (address, nonce or key handle). */
  ARG0: 0x08,
  /** rw: second argument (word count, or the value to seal). */
  ARG1: 0x0c,
  /** ro: what the last command returned (hash, quote or unsealed value). */
  RESULT: 0x10,
  /** ro: why the last command or the job failed (TpmFault), 0 = fine. */
  FAULT: 0x14,
} as const;
export const TpmStatus = { Busy: 1, Error: 2, Present: 4, Done: 8, Protected: 16 } as const;
/** Commands. `Protect` starts protected mode over the byte range [ARG0, ARG0 + 4 * ARG1) of RAM; `Unprotect` ends it. */
export const TpmCmd = { Measure: 1, Attest: 2, Seal: 3, Unseal: 4, Protect: 5, Unprotect: 6 } as const;
export const TpmFault = { None: 0, BadCommand: 1, BadRange: 2, NoSuchKey: 3, Violation: 4 } as const;
/** Ticks the header costs each way, in the module's own clock: slow on purpose (docs/ACCEL.md). */
export const TPM_HOP_TICKS = 20;
/** Ticks a seal or unseal takes inside the module. */
export const TPM_SEAL_TICKS = 10;

// ---- NPU cards (PCIe slots). See docs/ACCEL.md "NPU".

/** The NPU in PCIe slot k sits at NPU_BASE + k * NPU_STRIDE; its port and clock domain are named "npu" + k. */
export const NPU_BASE = 0x40_13_00_00;
export const NPU_STRIDE = 0x1_00_00;
export const NPU_PORTS: readonly string[] = ['npu0', 'npu1', 'npu2', 'npu3'];
/** Registers (word access, offsets from the port base). Status bits are GpuStatus, fault codes GpuFaultCode. */
export const NPU_REG = {
  STATUS: 0x00,
  /** wo: 1 = run COUNT descriptors from DESC. Starts when written. */
  CMD: 0x04,
  /** rw: byte address of the descriptor list in card memory. */
  DESC: 0x08,
  /** rw: number of descriptors. */
  COUNT: 0x0c,
  /** ro: the grid size K (K x K multiply-accumulate cells). */
  GRID: 0x10,
  /** ro: card memory in bytes. */
  MEM_BYTES: 0x14,
  /** ro: cycles the last run took on the card (the PCIe hops not included). */
  CYCLES: 0x1c,
  /** ro: GpuFaultCode of the last launch. */
  FAULT: 0x20,
} as const;
/** The card memory window (word k of card memory at NPU_MEM + 4k): descriptors, weights, activations. */
export const NPU_MEM = 0x10_00;
/** A descriptor is four words: op, a, b, c. */
export const NPU_DESC_WORDS = 4;
/** Tile registers the NPU holds (a K x K tile each), besides the accumulator. */
export const NPU_TILES = 4;
/**
 * Descriptor ops. Tiles and the accumulator are K x K int32 matrices stored row-major, K words per row.
 *   Load     tile[a] = card memory at byte address b
 *   Matmul   acc = tile[a] x tile[b]
 *   Macc     acc += tile[a] x tile[b]
 *   Bias     acc[i][j] += the word at b + 4 * i (one bias per row)
 *   Relu     acc = max(acc, 0)
 *   Store    card memory at byte address b = acc
 * And one command for a whole dense layer, so a network is a few descriptors, not hundreds (the command processor walks the tiles):
 *   Layer    the block of NPU_LAYER_WORDS words at byte address a: [W, X, OUT, bias, n, relu] -> OUT = relu(W X + bias) for n x n
 *            row-major int32 matrices (n a multiple of K, at most 16), one bias per output row (bias = NPU_NO_BIAS for none), relu if 1
 */
export const NpuOp = { Load: 1, Matmul: 2, Macc: 3, Bias: 4, Relu: 5, Store: 6, Layer: 7 } as const;
export const NPU_LAYER_WORDS = 6;
/** `Layer`'s "no bias" address. */
export const NPU_NO_BIAS = 0xff_ff_ff_ff;
