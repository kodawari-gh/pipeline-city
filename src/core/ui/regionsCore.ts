// The blocks inside a processor core of the zoomed-in die (`cpu.<kind>`). `REGIONS` in regions.ts includes them.

export const CORE_REGIONS = {
  'cpu.latch': {
    title: 'Pipeline register',
    plain: 'Holds an instruction between two stages.',
    nerd: 'Latch between stages: the instruction and its values move on together each cycle.',
  },
  'cpu.pc': {
    title: 'Program counter',
    plain: 'Holds the address of the next instruction.',
    nerd: 'PC: 32 bits, redirected by a taken branch, a jump or an interrupt.',
  },
  'cpu.pcadd': {
    title: 'PC + 4',
    plain: 'Works out the address of the following instruction.',
    nerd: 'Adder: PC + 4, the next sequential fetch.',
  },
  'cpu.nextpc': {
    title: 'Next-PC choice',
    plain: 'Chooses between the next instruction and a branch target.',
    nerd: 'Mux: PC + 4, the predicted target or the redirect from execute.',
  },
  'cpu.fetch': {
    title: 'Fetch',
    plain: 'Reads the next instruction from memory.',
    nerd: 'IF: instruction fetch, PC to the memory port (through the I-cache if the CPU has one).',
  },
  'cpu.port': {
    title: 'Fetch port',
    plain: 'Where instruction reads leave the core.',
    nerd: 'The instruction side of the memory port.',
  },
  'cpu.icache': {
    title: 'Instruction cache',
    plain: 'A small, fast copy of recent instructions.',
    nerd: 'I-cache: a miss stalls fetch while the line comes from RAM.',
  },
  'cpu.predictor': {
    title: 'Branch predictor',
    plain: 'Guesses which way a branch goes so work can start early.',
    nerd: 'Predictor table of saturating bits indexed by PC; a wrong guess flushes the wrong-path instructions.',
  },
  'cpu.queue': {
    title: 'Instruction queue',
    plain: 'Instructions wait here between two steps.',
    nerd: 'Fetch queue or dispatch buffer: a ring of slots, oldest first.',
  },
  'cpu.imm': {
    title: 'Immediate',
    plain: 'Pulls the constant out of an instruction.',
    nerd: 'Immediate generator: sign-extends the constant field.',
  },
  'cpu.decode': {
    title: 'Decode',
    plain: 'Works out what the instruction asks for.',
    nerd: 'ID: opcode and operands, register read ports.',
  },
  'cpu.bundle': {
    title: 'Pairing',
    plain: 'Decides which two instructions can go together.',
    nerd: 'Issue pairing: stops at a dependency, a second memory operation or a branch.',
  },
  'cpu.hazard': {
    title: 'Hazard unit',
    plain: 'Stops an instruction until the value it needs is ready.',
    nerd: 'Stall logic: compares source registers with the ones still in flight.',
  },
  'cpu.control': {
    title: 'Control',
    plain: 'Sequences the phases of an instruction.',
    nerd: 'The sequencer of the unpipelined core: one phase at a time.',
  },
  'cpu.regfile': {
    title: 'Registers',
    plain: 'The processor’s own scratch slots.',
    nerd: 'Register file: 16 x 32-bit; read in decode, written at write-back (commit on the out-of-order core).',
  },
  'cpu.alu': {
    title: 'Arithmetic unit',
    plain: 'Does the arithmetic or works out an address.',
    nerd: 'ALU: 32 bit-slices; add, logic, shifts and address generation.',
  },
  'cpu.mul': {
    title: 'Multiplier',
    plain: 'Multiplies two numbers, slowly.',
    nerd: 'Multiply unit: takes several cycles.',
  },
  'cpu.branch': {
    title: 'Branch unit',
    plain: 'Checks whether a branch was guessed right.',
    nerd: 'Resolves the branch: a wrong guess redirects fetch and squashes the instructions behind it.',
  },
  'cpu.forward': {
    title: 'Forwarding',
    plain: 'Passes a result straight to the instruction that needs it.',
    nerd: 'Bypass muxes fed from the later pipeline registers; they save the stall a hazard would cost.',
  },
  'cpu.mmio': {
    title: 'Device check',
    plain: 'Sends device addresses past the cache.',
    nerd: 'Address check: the device range is uncached and goes to the bus.',
  },
  'cpu.lsu': {
    title: 'Load and store',
    plain: 'Reads or writes memory for loads and stores.',
    nerd: 'MEM: load/store unit, data access through the D-cache.',
  },
  'cpu.wb': {
    title: 'Write back',
    plain: 'Puts the result into a register. The instruction is done.',
    nerd: 'WB: register file write, retire.',
  },
  'cpu.tlb': {
    title: 'TLB',
    plain: 'Remembers where recent addresses are, so each access does not have to look them up.',
    nerd: 'Translation lookaside buffer of the MMU: virtual page to physical frame. A miss walks the two-level page table in RAM (through the L2) and the CPU waits for it; a missing or forbidden page is a page fault, which the OS handles.',
  },
  'cpu.dcache': {
    title: 'Data cache',
    plain: 'A small, fast copy of recent data.',
    nerd: 'D-cache: direct mapped or set associative; a miss freezes the pipeline for the RAM latency.',
  },
  'cpu.l2': {
    title: 'Second-level cache',
    plain: 'A bigger, slower cache behind the small ones.',
    nerd: 'L2: shared by both L1 caches, in front of RAM.',
  },
  'cpu.rename': {
    title: 'Rename table',
    plain: 'Gives every result its own register so instructions can overtake each other.',
    nerd: 'Register alias table: maps each architectural register to the newest producer.',
  },
  'cpu.rob': {
    title: 'Reorder buffer',
    plain: 'Keeps instructions in order so they finish in order.',
    nerd: 'ROB: a ring; the oldest entry commits when done, which is also when stores reach memory.',
  },
  'cpu.sched': {
    title: 'Scheduler',
    plain: 'Holds instructions until their inputs are ready, then sends them out.',
    nerd: 'Issue window: an entry leaves when its operands are ready and a unit is free.',
  },
  'cpu.resultbus': {
    title: 'Result bus',
    plain: 'Carries finished results back.',
    nerd: 'Result broadcast: wakes waiting instructions, fills the reorder buffer, resolves branches.',
  },
  'cpu.ring': { title: 'Ring', plain: 'A ring of slots.', nerd: 'Circular buffer with a head and a tail.' },
};
