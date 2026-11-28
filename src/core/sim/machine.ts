/* oxlint-disable import/max-dependencies -- the machine wires every part of the simulated hardware together */
import { REG_SP } from '../../features/cpu/sim/isa/isa';
import { must } from './must';
import { IRQ, RAM_DEFAULT_SIZE, SMT_LOAD_SHARE, STATUS_BASE, STATUS_SIZE } from './memmap';
import { CoreStepper, isPrimary } from './machineStep';
import type { MemSystem } from '../../features/memory/sim/memsys';
import { Bus } from './hw/bus';
import * as hwClock from './hw/clock';
import { BankedDevice, Core } from '../../features/cpu/sim/core';
import * as hwDevice from './hw/device';
import { Display } from './hw/display';
import type { Engine } from './engine';
import { IntcHub } from './hw/intc';
import { Prng } from './prng';

export interface MachineConfig {
  ramSize?: number;
  seed?: number;
  /** Cores (default 1). Each has its own registers, interrupt controller, timer, protection unit and MMU, at the same bus addresses. */
  cores?: number;
  /** The L2 and DRAM the cores share (docs/MULTICORE.md); handed to every engine of a multicore machine. A single core keeps its engine's own. */
  mem?: MemSystem;
  /** CPU clock relative to the base tick (ticks per base tick = mul/div). Default 1/1. */
  cpuRate?: hwClock.Rate;
  displayRate?: hwClock.Rate;
  /** Display ticks per landed write; 0 = instant. */
  displayLatency?: number;
}

/** A program and where it goes: loaded at `entry` (default 0), the core's stack at `stackTop` (default the top of RAM). */
export interface CoreImage {
  program: Uint32Array;
  entry?: number;
  stackTop?: number;
}

/**
 * Owns RAM, the bus with its devices, the clock scheduler and the PRNG, and the cores. Engines own only their pipeline state.
 * `regs`, `intc`, `mpu`, `timer`, `mmu` and `engine` are core 0's (the only core of a single-core machine).
 */
export class Machine {
  readonly ram: Uint8Array;
  /** The cores; `setCores` grows or shrinks the list in place. */
  readonly cores: Core[];
  /** What the cores' interrupt controllers share: IPIs and the device-line routes. */
  readonly hub: IntcHub;
  readonly bus: Bus;
  readonly clock = new hwClock.ClockScheduler();
  readonly prng: Prng;
  readonly display: Display;
  readonly status: hwDevice.RamDevice;
  /** The L2 and DRAM the cores share, if the machine was given one (the game gives a multicore CPU's before `attach`). */
  mem: MemSystem | null;
  /** Core 0's register file. */
  readonly regs: Core['regs'];
  /** Interrupt controller, always on the bus at INTC_BASE (banked per core on a multicore machine). */
  readonly intc: Core['intc'];
  /** Memory protection, always on the bus at MPU_BASE (off until the kernel enables it for a job). */
  readonly mpu: Core['mpu'];
  readonly timer: Core['timer'];
  /** Memory management unit (docs/VM.md), always on the bus at MMU_BASE; a CPU without one leaves it `tlbEntries` 0. */
  readonly mmu: Core['mmu'];

  get engine(): Engine | null {
    return this.coreAt(0).engine;
  }
  set engine(e: Engine | null) {
    this.coreAt(0).engine = e;
  }

  /** Core `k`, which the machine has. */
  private coreAt(k: number): Core {
    return must(this.cores[k], `core ${k}`);
  }

  constructor(cfg: MachineConfig = {}) {
    this.ram = new Uint8Array(cfg.ramSize ?? RAM_DEFAULT_SIZE);
    this.bus = new Bus(this.ram);
    this.stepper = new CoreStepper(this.bus);
    this.prng = new Prng(cfg.seed ?? 1);
    this.mem = cfg.mem ?? null;
    const n = cfg.cores ?? 1;
    if (!Number.isInteger(n) || n < 1) {
      throw new RangeError('a machine needs at least one core');
    }
    if (this.mem && n > 1) {
      this.mem.shared = true;
    }
    this.hub = new IntcHub();
    this.cores = Array.from({ length: n }, (_, k) => new Core(k, this.ram, this.hub));
    const c0 = this.coreAt(0);
    this.regs = c0.regs;
    this.intc = c0.intc;
    this.mpu = c0.mpu;
    this.timer = c0.timer;
    this.mmu = c0.mmu;
    this.display = new Display(cfg.displayRate, cfg.displayLatency ?? 0);
    // A display access lands `rowBase` rows lower for the core making it (0 unless the OS sets it, so one core is unchanged).
    this.display.rowShift = () => this.coreAt(this.bus.core).intc.rowBase;
    this.status = new hwDevice.RamDevice('status', STATUS_BASE, STATUS_SIZE);
    this.addDevice(this.display);
    this.addDevice(this.status);
    // The per-core devices sit at the same addresses for every core; with several cores a banked device answers for the core the bus is serving.
    this.perCore = (
      [(c) => c.intc, (c) => c.mpu, (c) => c.timer, (c) => c.mmu] as ((c: Core) => hwDevice.Device)[]
    ).map((pick) => ({ pick, dev: this.deviceFor(pick) }));
    for (const c of this.cores) {
      c.mmu.onSpace = (table) => c.engine?.note?.({ kind: 10, a: table, b: 0, c: 0 }); // Ev.Space
    }
    for (const e of this.perCore) {
      this.addDevice(e.dev);
    }
    this.bus.mpu = this.mpu;
    // Protected mode (the TPM) guards the address space that asked for it: its page table while translation is on, else physical (-1).
    this.bus.spaceOf = (k) => {
      const m = this.coreAt(k).mmu;
      return m.enabled ? m.table : -1;
    };
    this.bus.translate = (k, va) => this.coreAt(k).mmu.peek(va);
    // Registered after devices, so devices tick before the CPU within the same sub-tick.
    this.clock.addDomain('cpu', cfg.cpuRate ?? { mul: 1, div: 1 }, () => {
      this.stepCpu();
    });
  }

  private readonly perCore: { pick: (c: Core) => hwDevice.Device; dev: hwDevice.Device }[];
  private readonly stepper: CoreStepper;

  /** The bus device for one per-core unit: the unit itself on a single core, else a banked device that answers for the core being served. */
  private deviceFor(pick: (c: Core) => hwDevice.Device): hwDevice.Device {
    const n = this.cores.length;
    const first = pick(this.coreAt(0));
    return n === 1
      ? first
      : new BankedDevice(
          first.name,
          this.cores.map((c) => pick(c)),
          this.bus,
        );
  }

  /**
   * Make the machine have `n` cores (the game calls this when the CPU is swapped; no engines are attached to new cores yet). Core 0 and its devices
   * stay; the per-core devices on the bus are swapped for banked ones (or back for a single core), and a shared L2 is switched on for more than one.
   */
  setCores(n: number): void {
    if (!Number.isInteger(n) || n < 1) {
      throw new RangeError('a machine needs at least one core');
    }
    if (n !== this.cores.length) {
      while (this.cores.length < n) {
        const c = new Core(this.cores.length, this.ram, this.hub);
        c.mmu.onSpace = (table) => c.engine?.note?.({ kind: 10, a: table, b: 0, c: 0 });
        this.cores.push(c);
      }
      while (this.cores.length > n) {
        this.cores.pop();
      }
      this.hub.banks.length = n;
      for (const e of this.perCore) {
        const at = this.bus.devices.indexOf(e.dev);
        e.dev = this.deviceFor(e.pick);
        this.bus.devices[at] = e.dev;
      }
    }
    if (this.mem) {
      this.mem.shared = n > 1;
    }
  }

  /** Hardware cores: the engines (a core that runs several threads is one). */
  hardwareCores(): number {
    return this.cores.filter((c) => isPrimary(c)).length;
  }

  /**
   * The power model's busy cores, in hardware cores: an engine that has not halted and has a thread that is not parked counts one, plus 15 percent of a
   * core for each core whose second thread is busy too (more of the core switches).
   */
  busyCores(): number {
    let n = 0;
    for (const c of this.cores) {
      const e = c.engine;
      if (!e || e.halted || !isPrimary(c)) {
        continue;
      }
      const ts = e.threads ?? [c];
      const live = ts.filter((t) => !t.intc.parked).length;
      if (live > 0) {
        n += 1 + SMT_LOAD_SHARE * (live - 1);
      }
    }
    return n;
  }

  /**
   * Put core `k` in the state a secondary core powers on in: parked, interrupts on, only the IPI line unmasked and its vector at `vector`. The first IPI
   * sends it to `vector` (as a reset vector would); the kernel's secondary entry sets the core up from there. Call after `attachCore`.
   */
  parkCore(k: number, vector: number): void {
    const { intc } = this.coreAt(k);
    intc.vector = vector >>> 0;
    intc.mask = (1 << IRQ.IPI) >>> 0;
    intc.ie = true;
    intc.parked = true;
  }

  /** A device raises `line`: the core its ROUTE register names takes it (core 0 by default). */
  raise(line: number): void {
    this.hub.raise(line);
  }

  /** One CPU cycle of every core (see `CoreStepper.step`). */
  stepCpu(): void {
    this.stepper.step(this.cores, this.mem);
  }

  /** Map a device on the bus; if it has clock settings it gets a domain named after it. */
  addDevice(d: hwDevice.Device): void {
    this.bus.attach(d);
    if (d.clock) {
      this.clock.addDomain(d.name, d.clock, () => {
        d.tick();
      });
    }
  }

  /** Zero a core's registers (sp = its stack top, the top of RAM for core 0) and copy the program into RAM at the core's entry. Does not touch devices. */
  loadProgram(program: Uint32Array, core: Core = this.coreAt(0)): void {
    core.regs.fill(0);
    core.regs[REG_SP] = core.stackTop; // an Int32Array: the write wraps to int32
    for (const [k, w] of program.entries()) {
      this.bus.store32(core.entry + 4 * k, w);
    }
  }

  /** Install an engine on core 0 and reset it with a program. A new engine is a power-on: every core's interrupt controller starts blank too. */
  attach(engine: Engine, program: Uint32Array): void {
    for (const c of this.cores) {
      c.powerOn();
    }
    this.bus.stallCycles = 0;
    this.mem?.reset();
    this.install(this.coreAt(0), engine, program);
  }

  /**
   * Install an engine on core `k` (after `attach` has powered the machine on) and start `image.program` there: it is loaded at `entry` and starts
   * at `entry` with its stack at `stackTop` (both must not overlap what the other cores use). Programs are position independent except for
   * their data addresses.
   */
  attachCore(k: number, engine: Engine, image: CoreImage): void {
    const c = this.cores[k];
    if (!c) {
      throw new RangeError(`no core ${k}`);
    }
    c.powerOn();
    c.entry = image.entry ?? 0;
    c.stackTop = image.stackTop ?? this.ram.length;
    if (k > 0) {
      c.mmu.configure(this.mmu.tlbEntries);
    }
    this.install(c, engine, image.program);
  }

  /**
   * Make logical core `k` another thread of the engine of hardware core `of` (an `attachCore` call has installed it): the thread has its own registers,
   * interrupt controller, timer and MMU and shares the engine's pipeline and caches. With a `program` it is loaded at `entry` and the thread runs it at
   * once (a test); without, the caller parks the thread like a secondary core (see `parkCore`) for the OS to start.
   */
  attachThread(k: number, of: number, image: Partial<CoreImage> = {}): void {
    const c = this.cores[k],
      e = this.cores[of]?.engine;
    if (!c || !e?.addThread) {
      throw new RangeError(`no core ${k} or no threads on core ${of}`);
    }
    c.powerOn();
    c.entry = image.entry ?? 0;
    c.stackTop = image.stackTop ?? this.ram.length;
    if (k > 0) {
      c.mmu.configure(this.mmu.tlbEntries);
    }
    c.engine = e;
    e.addThread(c);
    if (image.program) {
      this.loadProgram(image.program, c);
    }
  }
  private install(c: Core, engine: Engine, program: Uint32Array): void {
    c.engine = engine;
    if (this.mem && this.cores.length > 1) {
      engine.useMemSystem?.(this.mem);
    }
    engine.reset(this, program, c);
  }

  advanceBaseTick(): void {
    this.clock.advanceBaseTick();
  }
}
