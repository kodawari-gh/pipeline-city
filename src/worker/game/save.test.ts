import { assert, describe, expect, it } from 'vitest';
import { Game } from './game';
import { Operator, play } from '../../features/economy/sim/operator';
import { migrate, parseSave, SAVE_VERSION } from './save';
import { ECONOMY } from '../../features/economy/sim/economy';
import { basicFan, caseMounts, CASE_TIERS } from '../../features/board/sim/specs';

ECONOMY.caseGating = false;
const isFan = (spec: string) => spec.startsWith('fan');

const run = (g: Game, n: number) => {
  for (let i = 0; i < n; i++) {
    g.advanceBaseTick();
  }
};
/** A JSON round trip, as a save goes to storage and back. */
const json = <T>(x: T): T =>
  // oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-type-assertion -- a save travels as JSON: structuredClone keeps what JSON drops, and JSON gives back the shape it was given
  JSON.parse(JSON.stringify(x)) as T;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A value as a plain record: the shape of an old or a damaged save. */
function record(x: unknown): Record<string, unknown> {
  assert(isRecord(x), 'a save block is an object');
  return x;
}

interface RawBoard extends Record<string, unknown> {
  devices: { spec: string }[];
}
const isRawBoard = (v: unknown): v is RawBoard => isRecord(v) && Array.isArray(v['devices']);

/** The board block of a raw save. */
function boardOf(s: Record<string, unknown>): RawBoard {
  const { board } = s;
  assert(isRawBoard(board), 'the save has a board with devices');
  return board;
}

/** The fields a save/load boundary preserves when nothing is in flight. */
const core = (g: Game) => {
  const s = g.snapshot();
  return {
    money: s.money,
    baseTick: s.baseTick,
    completed: s.completed,
    errors: s.errors,
    dropped: s.dropped,
    queueLength: s.queueLength,
    reputation: s.reputation,
    prng: g.machine.prng.getState(),
    last: s.lastCompleted,
    board: g.board,
    inventory: s.inventory.map((i) => i.spec),
    cables: s.cables,
    progress: s.progress,
    tray: s.tray.map((k) => [k.id, k.template, k.arrivalTick]),
  };
};

/** Play with a bot until the machine is halted (job done or no boot media) with no key plugged in, after at least `min` ticks. */
function idleGame(seed: number, min: number): Game {
  const g = new Game({ seed });
  const op = new Operator(g, 1);
  for (let t = 0; t < min; t++) {
    g.advanceBaseTick();
    op.step();
  }
  for (let i = 0; i < 2000 && !(g.currentPhase() === 'halted' && g.pluggedKey() === null); i++) {
    g.advanceBaseTick();
    op.step();
  }
  expect(g.pluggedKey()).toBeNull();
  return g;
}

/** Step the bot until a job runs from a plugged key, for at most `max` ticks. */
function playUntilRunning(g: Game, op: Operator, max: number): void {
  for (let i = 0; i < max; i++) {
    g.advanceBaseTick();
    if (g.pluggedKey() && g.currentPhase() === 'running') {
      return;
    }
    op.step();
  }
}

/** Advance until the machine halts, for at most `max` ticks. Returns the phases it went through. */
function phasesUntilHalted(g: Game, max: number): string[] {
  const seen = new Set<string>();
  for (let i = 0; i < max && g.currentPhase() !== 'halted'; i++) {
    g.advanceBaseTick();
    seen.add(g.currentPhase());
  }
  return [...seen];
}

describe('save/load v2', () => {
  it('is plain JSON, versioned, with no micro-state', () => {
    const g = new Game({ seed: 3 });
    run(g, 10);
    const save = g.toSave();
    expect(save.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(5);
    const text = JSON.stringify(save);
    expect(JSON.parse(text)).toStrictEqual(save);
    expect(text).not.toMatch(/"(?:regs|ram|pipeline|program|registers)"/iu);
    expect(text.length).toBeLessThan(5000);
  });

  it('round-trips a bare machine (nothing installed yet): inventory, cables, tray, progress', () => {
    const g = new Game({ seed: 4 });
    g.install('inv1');
    g.install('inv2');
    g.connectCable('atx');
    const l = Game.fromSave(json(g.toSave()));
    expect(l.toSave()).toStrictEqual(g.toSave());
    const s = l.snapshot();
    expect(s.inventory.map((i) => i.spec)).toStrictEqual(['ram0', 'display0', 'cooler0', 'fan92']);
    const atxCable = s.cables.find((c) => c.id === 'atx');
    assert.exists(atxCable);
    expect(atxCable.connected).toBe(true);
    expect(s.progress).toMatchObject({ cpuInstalled: true, psuInstalled: true, atxConnected: true, poweredOn: false });
    expect(s.tray).toHaveLength(1);
    expect(s.phase).toBe('off');
  });

  it('round-trips an assembled, played game and keeps its config', () => {
    const g = new Game({ seed: 5 });
    g.money = 1000;
    g.purchase('cooler1');
    play(g, 300, 1);
    g.setCpuClock(0.5);
    const l = Game.fromSave(json(g.toSave()));
    const a = g.toSave();
    expect(l.toSave()).toStrictEqual({ ...a, plugged: l.toSave().plugged });
    expect(l.money).toBe(g.money);
    expect(l.baseTick).toBe(g.baseTick);
    expect(l.board).toStrictEqual(g.board);
    expect(l.snapshot().cpuClock).toStrictEqual(g.snapshot().cpuClock);
  });

  it('loads powered off whatever it was doing, with the tray, the inventory and the plugged key kept', () => {
    const g = new Game({ seed: 6, economy: { baseDemandPerTick: 0.3 } });
    const op = new Operator(g, 0);
    for (let t = 0; t < 120; t++) {
      g.advanceBaseTick();
      op.step();
    }
    g.money = 500;
    g.purchase('ram1');
    playUntilRunning(g, op, 600);
    expect(g.currentPhase()).toBe('running');
    const was = g.snapshot();
    const l = Game.fromSave(json(g.toSave()), { baseDemandPerTick: 0.3 });
    const s = l.snapshot();
    expect(s).toMatchObject({
      powered: false,
      phase: 'off',
      display: '',
      money: was.money,
      queueLength: was.queueLength,
    });
    assert.exists(s.plugged);
    assert.exists(was.plugged);
    expect(s.plugged.id).toBe(was.plugged.id);
    expect(s.plugged.done).toBe(false);
    expect(s.inventory.map((i) => i.spec)).toStrictEqual(was.inventory.map((i) => i.spec));
    expect(s.tray.map((k) => k.id)).toStrictEqual(was.tray.map((k) => k.id));
    // The job restarts from boot: power on and it completes, the key still plugged.
    l.powerButton();
    const seen = phasesUntilHalted(l, 400);
    expect(seen).toStrictEqual(expect.arrayContaining(['posting', 'loading', 'running']));
    expect(l.ejectKey()).toMatchObject({ ok: true, done: true });
  });

  it('a finished key waiting to be removed stays finished across a save', () => {
    const g = new Game({ seed: 2, preassembled: true, economy: { baseDemandPerTick: 0 } });
    g.powerButton();
    const [firstTrayKeyId] = g.trayKeyIds();
    assert.exists(firstTrayKeyId);
    g.plugKey(firstTrayKeyId);
    g.powerButton();
    while (g.currentPhase() !== 'halted') {
      g.advanceBaseTick();
    }
    const l = Game.fromSave(json(g.toSave()), { baseDemandPerTick: 0 });
    const { plugged } = g.snapshot();
    assert.exists(plugged);
    expect(l.snapshot().plugged).toMatchObject({ done: true, result: plugged.result });
    expect(l.ejectKey()).toMatchObject({ ok: true, done: true });
    expect(l.money).toBeGreaterThan(0);
  });

  it('exactly matches an uninterrupted run when saved while idle (and powered off first is not needed: load powers off)', () => {
    // Saved between jobs, powered on and waiting for a key. A load boots the machine again, so both sides power-cycle
    // here; everything below must then match exactly: money, tick, counters, reputation, tray, PRNG, parts.
    for (const seed of [1, 2, 7]) {
      const a = idleGame(seed, 150);
      const b = Game.fromSave(json(a.toSave()));
      a.powerButton();
      a.powerButton(); // the same power cycle the loaded game goes through
      b.powerButton();
      expect(core(b)).toStrictEqual(core(a));
      const oa = new Operator(a, 1);
      const ob = new Operator(b, 1);
      for (let i = 0; i < 500; i++) {
        a.advanceBaseTick();
        oa.step();
        b.advanceBaseTick();
        ob.step();
      }
      expect(core(b)).toStrictEqual(core(a));
      expect(b.snapshot().display).toBe(a.snapshot().display);
    }
  });

  it('loading the same save twice gives identical runs (deterministic restart)', () => {
    const a = new Game({ seed: 4, economy: { baseDemandPerTick: 0 } });
    play(a, 70, 1);
    const save = json(a.toSave());
    const runIt = () => {
      const g = Game.fromSave(save, { baseDemandPerTick: 0 });
      g.powerButton();
      play(g, 150, 1);
      return core(g);
    };
    expect(runIt()).toStrictEqual(runIt());
  });

  it('a loaded game keeps earning', () => {
    const a = new Game({ seed: 9 });
    play(a, 150, 1);
    const b = Game.fromSave(json(a.toSave()));
    const before = b.money;
    b.powerButton();
    play(b, 500, 1);
    expect(b.money).toBeGreaterThan(before);
    expect(b.completed).toBeGreaterThan(a.completed);
  });

  it('keeps a bought-but-uninstalled board and the installed one', () => {
    const a = new Game({ seed: 2, preassembled: true, economy: { baseDemandPerTick: 0.2, levelGating: false } });
    a.money = 500;
    a.powerButton(); // boards are installed while powered off
    expect(a.purchase('board1').ok).toBe(true);
    const b = Game.fromSave(json(a.toSave()), { baseDemandPerTick: 0.2 });
    expect(b.snapshot().inventory.map((i) => i.spec)).toStrictEqual(['board1']);
    expect(b.snapshot().boardTier).toBe(0);
    const [firstInventory] = b.snapshot().inventory;
    assert.exists(firstInventory);
    expect(b.install(firstInventory.id).ok).toBe(true);
    const c = Game.fromSave(json(b.toSave()), { baseDemandPerTick: 0.2 });
    expect(c.snapshot().boardTier).toBe(1);
    const psuSlots = c
      .snapshot()
      .devices.filter((d) => d.spec === 'psu0')
      .map((d) => d.slot);
    expect(psuSlots).toContain('atx0');
    expect(c.snapshot().inventory.map((i) => i.spec)).toStrictEqual(['board0']); // the Starter board it replaced is a spare
  });
});

/** A valid current save that a test can damage. */
const good = () => record(json(new Game({ seed: 1 }).toSave()));

describe('validation', () => {
  it('accepts a good save', () => {
    expect(() => parseSave(good())).not.toThrow();
  });

  it('rejects malformed input with clear messages', () => {
    expect(() => Game.fromSave(null)).toThrow(/not an object/u);
    expect(() => Game.fromSave('x')).toThrow(/not an object/u);
    expect(() => Game.fromSave({})).toThrow(/version/u);
    expect(() => Game.fromSave({ ...good(), version: 99 })).toThrow(/newer/u);
    expect(() => Game.fromSave({ ...good(), version: 0 })).toThrow(/unknown version/u);
    expect(() => Game.fromSave({ ...good(), money: 'lots' })).toThrow(/money/u);
    expect(() => Game.fromSave({ ...good(), money: Number.NaN })).toThrow(/money/u);
    expect(() =>
      Game.fromSave({ ...good(), board: { tier: 0, nextId: 1, devices: [{ id: 'd', spec: 'nope', slot: 'cpu0' }] } }),
    ).toThrow(/board/u);
    expect(() => Game.fromSave({ ...good(), inventory: [{ id: 'inv1', spec: 'nope' }] })).toThrow(/inventory/u);
    expect(() => Game.fromSave({ ...good(), inventory: [{ id: 'inv1', spec: 'board9' }] })).toThrow(/inventory/u);
    expect(() => Game.fromSave({ ...good(), cables: { atx: true } })).toThrow(/cables/u);
    expect(() => Game.fromSave({ ...good(), progress: {} })).toThrow(/progress/u);
    expect(() =>
      Game.fromSave({ ...good(), tray: [{ id: 1, template: 'bogus', seed: 1, scale: 1, arrival: 0, deadline: 1 }] }),
    ).toThrow(/template/u);
    const noTray = good();
    delete noTray['tray'];
    expect(() => Game.fromSave(noTray)).toThrow(/tray/u);
  });
});

/** A version 1 save as the previous build wrote it: assembled machine, a request in flight, two queued, a purchase pending. */
const V1 = {
  version: 1,
  seed: 11,
  prngState: 123_456_789,
  money: 321,
  baseTick: 500,
  nextReqId: 9,
  completed: 7,
  errors: 1,
  dropped: 2,
  avgTurnaround: 80,
  lastCompleted: {
    id: 6,
    template: 'cli.calc',
    payout: 61,
    turnaround: 70,
    execTicks: 40,
    late: false,
    attempts: 1,
    completedAt: 480,
  },
  board: {
    tier: 0,
    nextId: 7,
    devices: [
      { id: 'dev1', spec: 'cpu1', slot: 'cpu0', clock: 2 },
      { id: 'dev2', spec: 'ram0', slot: 'dimm0', clock: 1 },
      { id: 'dev3', spec: 'display0', slot: 'display0', clock: 1 },
      { id: 'dev4', spec: 'cooler1', slot: 'cooler0' },
      { id: 'dev6', spec: 'psu1', slot: 'atx0' },
    ],
  },
  pending: ['ram1'],
  queue: [
    { id: 8, template: 'cli', seed: 777, scale: 1, arrival: 480, deadline: 600 },
    { id: 9, template: 'cli.scan', seed: 4242, scale: 1, arrival: 490, deadline: 610 },
  ],
  current: { id: 7, template: 'cli.log', seed: 99, scale: 1, arrival: 470, deadline: 590, startTick: 495, attempts: 2 },
  tripped: false,
};

/** The milestones that came after version 1. */
const AFTER_V1 = new Set([
  'storageInstalled',
  'osInstalled',
  'firstOsJob',
  'ispBought',
  'routerInstalled',
  'lanConnected',
  'linkUp',
  'firstNetJob',
]);

describe('migration v1 -> v2', () => {
  it('turns an old save into a fully assembled, powered-off machine with its keys in the tray', () => {
    const l = Game.fromSave(json(V1));
    const s = l.snapshot();
    expect(s).toMatchObject({
      powered: false,
      phase: 'off',
      money: 321,
      baseTick: 500,
      completed: 7,
      dropped: 2,
      errors: 1,
      avgTurnaround: 80,
    });
    expect(
      s.devices
        .filter((d) => !isFan(d.spec))
        .map((d) => d.spec)
        .toSorted(),
    ).toStrictEqual(['cooler1', 'cpu1', 'display0', 'psu1', 'ram0']);
    // the v5 step gives every case mount a basic fan and the tower heatsink the one fan it had built in
    const fans = s.devices.filter((d) => isFan(d.spec)).map((d) => [d.slot, d.spec]);
    const caseTier = CASE_TIERS[l.board.caseTier];
    assert.exists(caseTier);
    const cooler = s.devices.find((d) => d.spec === 'cooler1');
    assert.exists(cooler);
    expect(fans).toStrictEqual([
      ...caseMounts(l.board.caseTier).map((m) => [m, basicFan(caseTier.fanSize).id]),
      [`${cooler.slot}.fan0`, 'fan120'],
    ]);
    expect(s.cables.filter((c) => c.id !== 'lan').every((c) => c.connected)).toBe(true);
    expect(s.tray.map((k) => k.id)).toStrictEqual([7, 8, 9]); // the in-flight request first, then the queue
    expect(s.plugged).toBeNull();
    expect(s.inventory.map((i) => i.spec)).toStrictEqual(['ram1']); // the purchase that was waiting for the next request
    expect(s.progress.poweredOn).toBe(true);
    // An existing player skips the tutorial: every milestone that existed in v1 is reached (the v3 storage/OS ones are not).
    const { storageInstalled, osInstalled, firstOsJob } = s.progress;
    expect([storageInstalled, osInstalled, firstOsJob]).toStrictEqual([false, false, false]);
    const legacy = Object.entries(s.progress).filter(([k]) => !AFTER_V1.has(k));
    expect(legacy.every(([, reached]) => Boolean(reached))).toBe(true);
    expect(s.lastCompleted).toMatchObject({ id: 6, payout: 61 });
    expect(l.machine.prng.getState()).toBe(123_456_789);
    assert.exists(s.cpuClock);
    expect(s.cpuClock.value).toBe(2);
  });

  it('produces a valid current save that round-trips, and the migrated game plays', () => {
    const m = record(migrate(json(V1)));
    expect(m['version']).toBe(5);
    const l = Game.fromSave(json(V1));
    const reloaded = Game.fromSave(json(l.toSave()));
    expect(reloaded.toSave()).toStrictEqual(l.toSave());
    const op = new Operator(l, 1);
    for (let t = 0; t < 200; t++) {
      l.advanceBaseTick();
      op.step();
    }
    expect(l.completed).toBeGreaterThan(7);
    expect(l.snapshot().devices.some((d) => d.spec === 'ram1')).toBe(true); // the bot installed the inventory part
  });

  it('rejects a damaged v1 save', () => {
    expect(() => Game.fromSave({ ...json(V1), queue: undefined })).toThrow(/version 1/u);
    expect(() => Game.fromSave({ ...json(V1), pending: ['nope'] })).toThrow(/inventory/u);
  });
});

describe('migrate', () => {
  it('is the identity for the current version', () => {
    const s = new Game({ seed: 1 }).toSave();
    expect(migrate(s)).toBe(s);
  });
});

/** A save as a build from before the fan parts wrote it: no fan devices (the case and the heatsinks had them built in). */
function fanless(s: Record<string, unknown>): Record<string, unknown> {
  const b = boardOf(s);
  return { ...s, board: { ...b, devices: b.devices.filter((d) => !d.spec.startsWith('fan')) } };
}

/** A version 2 save as the previous build wrote it: an assembled machine mid-game, no storage, no OS, 12 milestones. */
function v2Save(): Record<string, unknown> {
  const g = new Game({ seed: 21, preassembled: true });
  play(g, 300, 1);
  const saved = record(json(g.toSave()));
  const s = fanless(saved);
  const v3Milestones = new Set(['storageInstalled', 'osInstalled', 'firstOsJob']);
  const old = Object.fromEntries(Object.entries(record(s['progress'])).filter(([k]) => !v3Milestones.has(k)));
  delete s['os'];
  return { ...s, version: 2, progress: old };
}

describe('migration v2 -> v3', () => {
  it('adds no OS and three false milestones; the machine keeps the reboot-per-job flow', () => {
    const v2 = v2Save();
    expect(v2['version']).toBe(2);
    const m = record(migrate(json(v2)));
    expect(m['version']).toBe(5);
    expect(m['os']).toBeNull();
    expect(m['progress']).toMatchObject({
      storageInstalled: false,
      osInstalled: false,
      firstOsJob: false,
      poweredOn: true,
    });
    const l = Game.fromSave(json(v2));
    const s = l.snapshot();
    expect(s).toMatchObject({ powered: false, phase: 'off', os: null, storage: [] });
    expect(s.money).toBe(v2['money']);
    expect(
      s.devices
        .filter((d) => !isFan(d.spec))
        .map((d) => d.spec)
        .toSorted(),
    ).toStrictEqual(g2specs(v2));
    expect(l.toSave().version).toBe(5);
  });

  it('loads, boots and earns money exactly as a fresh v3 save of the same game would', () => {
    const v2 = v2Save();
    const a = Game.fromSave(json(v2));
    const migratedFirst = migrate(json(v2));
    const b = Game.fromSave(json(migratedFirst));
    for (const g of [a, b]) {
      g.powerButton();
      play(g, 400, 1);
    }
    expect(a.money).toBe(b.money);
    const { completed } = v2;
    assert(typeof completed === 'number', 'the old save counts its completed jobs');
    expect(a.completed).toBeGreaterThan(completed);
    expect(JSON.stringify(a.toSave())).toBe(JSON.stringify(b.toSave()));
  });

  it('rejects a damaged v2 save', () => {
    expect(() => Game.fromSave({ ...json(v2Save()), progress: undefined })).toThrow(/version 2/u);
  });
});

function g2specs(v2: Record<string, unknown>): string[] {
  return boardOf(v2)
    .devices.map((d) => d.spec)
    .toSorted();
}

/** A version 3 save as the previous build wrote it: the old tier numbering (0 = 2 DIMM board, 1 = ATX+ board). */
function v3Save(oldTier: number, inventory: { id: string; spec: string }[] = []): Record<string, unknown> {
  const g = new Game({ seed: 31, preassembled: true });
  play(g, 100, 1);
  const saved = record(json(g.toSave()));
  const s = fanless(saved);
  return { ...s, version: 3, board: { ...boardOf(s), tier: oldTier }, inventory };
}

interface Migrated {
  version: number;
  board: { tier: number };
  inventory: { spec: string }[];
}
const isMigrated = (v: unknown): v is Migrated => isRecord(v) && isRecord(v['board']) && Array.isArray(v['inventory']);

/** An old save after `migrate`, still as plain data. */
function migrated(save: Record<string, unknown>): Migrated {
  const m = migrate(json(save));
  assert(isMigrated(m), 'a migrated save has a board and an inventory');
  return m;
}

describe('migration v3 -> v4', () => {
  it('maps old tier 0 to Basic, old tier 1 to Mainstream, and shifts board ids in the inventory', () => {
    const a = migrated(v3Save(0, [{ id: 'inv1', spec: 'board1' }]));
    expect(a.version).toBe(5);
    expect(a.board.tier).toBe(1);
    expect(a.inventory.map((i) => i.spec)).toStrictEqual(['board2']);
    const b = migrated(v3Save(1));
    expect(b.board.tier).toBe(2);
  });

  it('loads with the installed parts valid, powered off, on the new tier', () => {
    const l = Game.fromSave(json(v3Save(0, [{ id: 'inv1', spec: 'board1' }])));
    const s = l.snapshot();
    expect(s).toMatchObject({ boardTier: 1, powered: false });
    expect(s.board.name).toBe('Basic');
    expect(s.board.burnt).toBe(false);
    expect(s.inventory.map((i) => i.spec)).toStrictEqual(['board2']);
    expect(l.toSave().version).toBe(5);
  });
});

describe('coolerInstalled in older saves', () => {
  it('is derived from the board: a current-shape save without the flag loads with it true when a cooler is mounted', () => {
    const save = json(new Game({ seed: 2, preassembled: true }).toSave());
    const progress: Partial<typeof save.progress> = save.progress;
    delete progress.coolerInstalled;
    const l = Game.fromSave(save);
    expect(l.snapshot().progress.coolerInstalled).toBe(true);
    expect(l.snapshot().devices.some((d) => d.kind === 'cooler')).toBe(true);
  });

  it('is false when the loaded board has no cooler, and v1 saves have it', () => {
    const g = new Game({ seed: 2 });
    g.install('inv1');
    const save = json(g.toSave());
    const progress: Partial<typeof save.progress> = save.progress;
    delete progress.coolerInstalled;
    expect(Game.fromSave(save).snapshot().progress.coolerInstalled).toBe(false);
    expect(Game.fromSave(json(V1)).snapshot().progress.coolerInstalled).toBe(true);
  });
});

describe('pcie power lead in saves (additive, no version bump)', () => {
  it('a save from before the accelerators loads with the lead unplugged; a plugged lead survives', () => {
    const save = json(new Game({ seed: 9 }).toSave());
    expect(save.cables['pcie']).toBe(false);
    delete save.cables['pcie'];
    expect(parseSave(save).cables['pcie']).toBe(false);
    save.cables['pcie'] = true;
    expect(parseSave(save).cables['pcie']).toBe(true);
  });
});

const isFanCable = (id: string) => id === 'sysfan' || id === 'cpufan' || id.startsWith('fan:');

describe('fan cables in saves', () => {
  it('a new machine has them unplugged and a save keeps that; a save from before them reads them plugged', () => {
    const g = new Game({ seed: 3 });
    const save = json(g.toSave());
    expect(save.cables['fan:front0']).toBe(false);
    const fanFront0Cable = Game.fromSave(save)
      .snapshot()
      .cables.find((c) => c.id === 'fan:front0');
    assert.exists(fanFront0Cable);
    expect(fanFront0Cable.connected).toBe(false);
    const old = json(g.toSave());
    old.cables = Object.fromEntries(Object.entries(old.cables).filter(([k]) => !isFanCable(k)));
    const l = Game.fromSave(parseSave(old));
    const sysfanCable = l.snapshot().cables.find((c) => c.id === 'sysfan');
    assert.exists(sysfanCable);
    expect(sysfanCable.connected).toBe(true);
    const fanFront1Cable = l.snapshot().cables.find((c) => c.id === 'fan:front1');
    assert.exists(fanFront1Cable);
    expect(fanFront1Cable.connected).toBe(true);
  });
});
