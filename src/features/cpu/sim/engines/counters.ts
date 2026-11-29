// The counters of a timed engine's view. `view.ts` re-exports them.

/** Indices into `view.counters`. */
export const Counter = {
  Cycles: 0,
  Retired: 1,
  /** Bubbles injected by load-use hazards (forwarding on). */
  StallLoad: 2,
  /** Bubbles injected waiting for an earlier result (forwarding off). */
  StallData: 3,
  /** Flush bubbles after a mispredicted control transfer (2 per flush). */
  StallFlush: 4,
  /** Fetch bubbles lost to the shared memory port. */
  StallStruct: 5,
  /** Cycles the pipeline was frozen by a data cache miss. */
  StallCache: 6,
  /** Mispredicted control transfers (branch, jalr). */
  Flushes: 7,
  /** Wrong-path instructions squashed by flushes (and by ecall). */
  FlushedInstrs: 8,
  /** Conditional branches resolved. */
  Branches: 9,
  /** Conditional branches mispredicted. */
  BranchMispredicts: 10,
  CacheHits: 11,
  CacheMisses: 12,
  /** ooo: cycles dispatch was blocked because the reorder buffer was full. */
  StallRobFull: 13,
  /** ooo: cycles dispatch was blocked because the scheduler was full. */
  StallSchedFull: 14,
  /** ooo: instructions sent to an execution unit. */
  Issued: 15,
  /** ooo: loads that took their value from an older in-flight store. */
  LoadForwards: 16,
  /** ooo: load-cycles spent waiting for older stores / for the head of the ROB (memory ordering). */
  LoadWaits: 17,
  /** ooo: sum over cycles of reorder buffer occupancy (divide by Cycles for the average). */
  RobOccupancySum: 18,
  /** ooo: sum over cycles of scheduler occupancy. */
  SchedOccupancySum: 19,
  /** inorder width > 1: cycles two instructions issued together. */
  DualIssues: 20,
  /** inorder width > 1: cycles the pairing rules (RAW/WAW in bundle, one mem op, branch ends bundle) kept the next instruction back. */
  PairBreaks: 21,
  /** Instruction cache (when the CPU has one): fetches that hit / missed. */
  ICacheHits: 22,
  ICacheMisses: 23,
  /** Cycles fetch waited for an instruction cache line. */
  StallIFetch: 24,
  /** Shared L2 (when the CPU has one): L1 misses that hit / missed it. */
  L2Hits: 25,
  L2Misses: 26,
  /** DRAM (when the game gives the engine one): accesses that found their row open, found the bank closed, or had to close another row first. */
  RowHits: 27,
  RowEmpty: 28,
  RowConflicts: 29,
  /** MMU (when the CPU has one and the OS has it on): translations the TLB had, translations that needed a table walk, page faults taken. */
  TlbHits: 30,
  TlbMisses: 31,
  PageFaults: 32,
  /** Multicore (docs/MULTICORE.md section 2): L2 lookups this core made through the shared port, and the cycles it waited for the port. */
  L2PortBusy: 33,
  StallL2Port: 34,
  /** Lines another core's store dropped from this core's L1 caches, and this core's L1 misses on a line dropped that way. */
  CoherenceInvals: 35,
  CoherenceMisses: 36,
  /** Switch-on-miss threads (docs/MULTICORE.md section 5): times the core changed the thread it fetches for, and the bubbles that cost. */
  ThreadSwitches: 37,
  StallSwitch: 38,
  /** Full SMT (section 5): ready instructions that found the unit they need held by the other thread. */
  SmtUnitConflicts: 39,
} as const;
export const COUNTER_NAMES = [
  'cycles',
  'retired',
  'stallLoad',
  'stallData',
  'stallFlush',
  'stallStruct',
  'stallCache',
  'flushes',
  'flushedInstrs',
  'branches',
  'branchMispredicts',
  'cacheHits',
  'cacheMisses',
  'stallRobFull',
  'stallSchedFull',
  'issued',
  'loadForwards',
  'loadWaits',
  'robOccupancySum',
  'schedOccupancySum',
  'dualIssues',
  'pairBreaks',
  'iCacheHits',
  'iCacheMisses',
  'stallIFetch',
  'l2Hits',
  'l2Misses',
  'rowHits',
  'rowEmpty',
  'rowConflicts',
  'tlbHits',
  'tlbMisses',
  'pageFaults',
  'l2PortBusy',
  'stallL2Port',
  'coherenceInvals',
  'coherenceMisses',
  'threadSwitches',
  'stallSwitch',
  'smtUnitConflicts',
] as const;
export const COUNTER_COUNT = COUNTER_NAMES.length;

/** Cause -> stall counter index. */
export const CAUSE_COUNTER = [
  0,
  Counter.StallLoad,
  Counter.StallData,
  Counter.StallFlush,
  Counter.StallStruct,
  Counter.StallSwitch,
] as const;
