import { assert, describe, expect, it } from 'vitest';
import { getSpec } from '../../features/board/sim';
import { ECONOMY } from '../../features/economy/sim/economy';
import * as gameSim from './game';
import { Operator, play, playEach } from '../../features/economy/sim/operator';
import { rig } from './testkit';

// These tests are about hardware, not player levels: every item is buyable (levels have their own tests in levels.test.ts).
ECONOMY.levelGating = false;
ECONOMY.caseGating = false;

/** One isolated job (no arrivals) on a machine with `items` bought and installed; returns the completion record. */
function oneJob(items: string[], template: string, scale = 1) {
  const g = new gameSim.Game({
    seed: 1,
    preassembled: true, // raw hardware speed: the firmware boost and the auto-eject are off so cycle counts and manual steps stay comparable
    economy: {
      baseDemandPerTick: 0,
      startQueue: [{ template, scale }],
      firmwareBoost: 1,
      autoEjectTicks: 0,
    },
  });
  g.money = 1e6;
  for (const i of items) {
    const r = g.purchase(i);
    if (!r.ok) {
      throw new Error(`${i}: ${r.reason}`);
    }
  }
  const op = new Operator(g, 0);
  for (let k = 0; k < 5000 && g.completed === 0; k++) {
    g.advanceBaseTick();
    op.step();
  }
  expect(g.lastCompleted).not.toBeNull();
  assert.exists(g.lastCompleted);
  return g.lastCompleted;
}

const cpuOf = (g: gameSim.Game) => {
  const cpuDevice = g.snapshot().devices.find((d) => d.kind === 'cpu');
  assert.exists(cpuDevice);
  return cpuDevice;
};

/** Buys the item and returns its inventory id. */
function buy(g: gameSim.Game, item: string): string {
  const r = g.purchase(item);
  assert(r.ok, item);
  return r.invId;
}

/** Advances the game while `going` holds, `max` ticks at most. */
function advanceWhile(g: gameSim.Game, max: number, going: () => boolean): void {
  for (let i = 0; i < max && going(); i++) {
    g.advanceBaseTick();
  }
}

/** Waits for a key in the tray. */
function waitForKey(g: gameSim.Game): void {
  advanceWhile(g, 400, () => g.trayKeyIds().length === 0);
}

/** The first 600 s of a real start: the tick of each event (0: it did not happen) and the first payout. */
function startPacing() {
  const g = new gameSim.Game({ seed: 1 });
  const op = new Operator(g, 2); // a human needs a couple of seconds per manual step
  let powerOnAt = 0;
  let payAt = 0;
  let firstPay = 0;
  let firstId = 0;
  let firstAffordable = 0;
  let firstTier = 0;
  for (let t = 1; t <= 600; t++) {
    g.advanceBaseTick();
    op.step();
    if (!powerOnAt && g.powered) {
      powerOnAt = t;
    }
    const s = g.snapshot();
    if (!payAt && s.completed > 0) {
      payAt = t;
      assert.exists(s.lastCompleted);
      firstPay = s.lastCompleted.payout;
      firstId = s.lastCompleted.id;
    }
    const ok = s.purchases.filter(
      (p) =>
        p.affordable && (p.blocked ?? '') === '' && !/^(?:board|case)0$/u.test(p.id) && (getSpec(p.id)?.tier ?? 1) > 0,
    ); // upgrades: the starter parts stay on sale for the floor price
    if (!firstAffordable && ok.length > 0) {
      firstAffordable = t;
    }
    if (!firstTier && ok.some((p) => p.kind === 'cpu' || p.kind === 'ram')) {
      firstTier = t;
    }
  }
  return { powerOnAt, payAt, firstPay, firstId, firstAffordable, firstTier };
}

/**
 * One real start, until the first $100 or 600 s: the tick of the $100 (0: not reached) and the first completed job
 * (empty: none).
 */
function slowStart(seed: number) {
  const g = new gameSim.Game({ seed });
  const op = new Operator(g, 2);
  let t100 = 0;
  const first: { tick: number; payout: number }[] = [];
  for (let t = 1; t <= 600 && !t100; t++) {
    g.advanceBaseTick();
    op.step();
    if (first.length === 0 && g.completed > 0) {
      assert.exists(g.lastCompleted);
      first.push({ tick: t, payout: g.lastCompleted.payout });
    }
    if (g.money >= 100) {
      t100 = t;
    }
  }
  return { t100, first };
}

/** The job has finished and its result is on the key. */
const resultOnKey = (g: gameSim.Game): boolean => g.currentPhase() === 'halted' && g.pluggedKey()?.done === true;

/** Mean reputation over the second half of a 1500 s run (a single instant is noisy: a lull freezes the average). */
function meanRep(g: gameSim.Game): number {
  let sum = 0;
  let n = 0;
  playEach(g, 1500, {
    reaction: 2,
    each: (gg, t) => {
      if (t > 750 && t % 10 === 0) {
        sum += gg.snapshot().reputation;
        n++;
      }
    },
  });
  return sum / n;
}

/** Runs until the POST's last line, and returns the part of that time that depends on the CPU. */
function postTicks(g: gameSim.Game): number {
  let t = 0;
  while (!g.snapshot().display.includes('USB OK') && t < 500) {
    g.advanceBaseTick();
    t++;
  }
  return t - g.snapshot().postTicks; // the CPU-dependent part: the cold-boot wait depends on the machine's RAM and drives
}

/** The POST ticks of the Starter machine with `items` bought and installed. */
function starterPostTicks(items: string[]): number {
  const g = new gameSim.Game({
    seed: 1,
    preassembled: true,
    economy: { baseDemandPerTick: 0, firmwareBoost: 1 },
  });
  g.money = 1e6;
  for (const i of items) {
    g.purchase(i);
  }
  new Operator(g).assemble();
  return postTicks(g);
}

interface Bench {
  g: gameSim.Game;
  op: Operator;
}

/** Plays `n` ticks with the bot; `each` sees the game after every tick. */
function run(x: Bench, n: number, each?: (g: gameSim.Game) => void): void {
  for (let t = 0; t < n; t++) {
    x.g.advanceBaseTick();
    x.op.step();
    each?.(x.g);
  }
}

/** Runs until a job has had to start again after an error, `max` ticks at most; says whether it did. */
function runsUntilCrash(x: Bench, max: number): boolean {
  for (let t = 0; t < max; t++) {
    run(x, 1);
    const s = x.g.snapshot();
    if (s.errors > 0 && s.plugged && s.plugged.attempts > 1) {
      return true;
    }
  }
  return false;
}

/** Runs until the CPU burns, 600 ticks at most. */
function runUntilBurnt(x: Bench): void {
  for (let t = 0; t < 600 && !cpuOf(x.g).burnt; t++) {
    x.g.advanceBaseTick();
    if (!cpuOf(x.g).burnt) {
      x.op.step();
    } // stop the bot the moment it burns: it would swap the part at once
  }
}

describe('pacing (real start: bare board, then the bot assembles the crate)', () => {
  it('first job (power on to payout) is about 15-30 s (POST 3 s, auto-eject), the first payout buys a part soon after', () => {
    const { powerOnAt, payAt, firstPay, firstId, firstAffordable, firstTier } = startPacing();
    expect(powerOnAt).toBeLessThanOrEqual(12); // a few manual steps: install, plug a key, press power
    const firstJob = payAt - powerOnAt;
    expect(firstJob).toBeGreaterThanOrEqual(10); // was 65-95 before the short POST, the firmware boost and the auto-eject
    expect(firstJob).toBeLessThanOrEqual(35);
    expect(firstPay).toBeGreaterThan(30);
    expect(firstId).toBe(1);
    expect(firstAffordable).toBeLessThanOrEqual(payAt + 60); // the cheapest part ($50 cooler) soon after
    expect(firstTier).toBeGreaterThanOrEqual(payAt);
    expect(firstTier).toBeLessThanOrEqual(400);
  });

  it('slow start: across 30 seeds the first $100 lands in a bounded time and the first job is unchanged', () => {
    const runs = Array.from({ length: 30 }, (_, i) => slowStart(i + 1));
    const firsts = runs.flatMap((r) => r.first);
    expect(firsts).toHaveLength(30);
    for (const { tick, payout } of firsts) {
      expect(tick).toBeGreaterThanOrEqual(15);
      expect(tick).toBeLessThanOrEqual(45);
      expect(payout).toBeGreaterThanOrEqual(30);
      expect(payout).toBeLessThanOrEqual(150); // the quick first cycle earns the full speed bonus
    }
    const times = runs.map((r) => r.t100);
    expect(Math.min(...times)).toBeGreaterThan(0);
    expect(Math.max(...times)).toBeLessThanOrEqual(300); // was 560 with the 30 s cold boot per job
  });

  it('the first job leaves its text on the monitor and on the key', () => {
    const g = new gameSim.Game({ seed: 1, economy: { autoEjectTicks: 0 } }); // the key stays so the result can be read off it
    const op = new Operator(g, 6); // the human is slow to pull the key
    while (!resultOnKey(g)) {
      g.advanceBaseTick();
      op.step();
    }
    for (let i = 0; i < 10; i++) {
      g.advanceBaseTick();
    } // let the display drain
    const s = g.snapshot();
    expect(s.display).toMatch(/#\d\d .+ OK/u);
    expect(s.display).toContain('JOB DONE');
    assert.exists(s.plugged);
    expect(s.plugged.result).toMatch(/^#\d\d .+ OK$/u);
  });
});

describe('queue, reputation and demand', () => {
  it('the tray is capped; overflow counts as a drop and costs reputation', () => {
    const g = new gameSim.Game({
      seed: 3,
      preassembled: true,
      economy: { baseDemandPerTick: 1, queueCap: 5, repMin: 1 },
    });
    for (let t = 0; t < 40; t++) {
      g.advanceBaseTick();
    } // nobody serves the keys
    const s = g.snapshot();
    expect(s.queueLength).toBe(5);
    expect(s.dropped).toBeGreaterThan(0);
    expect(s.avgTurnaround).toBeGreaterThan(g.cfg.targetTurnaround); // the clients that gave up pulled the average up
  });

  it('keys sitting unserved lower reputation and demand', () => {
    const g = new gameSim.Game({ seed: 2, preassembled: true });
    const fresh = g.snapshot();
    for (let t = 0; t < 300; t++) {
      g.advanceBaseTick();
    } // nobody touches the machine
    const s = g.snapshot();
    assert.exists(s.tray[0]);
    expect(s.tray[0].age).toBeGreaterThan(200);
    expect(s.reputation).toBeLessThan(fresh.reputation);
    expect(s.demandRate).toBeLessThan(fresh.demandRate);
  });

  it('slow service shrinks demand, fast service holds it up', () => {
    // Averaged over three seeds and a longer run than before the manual boot loop (about 100 s per job at the start, so
    // the reputation of a single seed is noisy); the claim is the same: the faster machine keeps clients happier.
    let rs = 0;
    let rf = 0;
    let doneSlow = 0;
    let doneFast = 0;
    for (const seed of [2, 3, 4]) {
      // Both start at level 5 (patience 2): the level drives the clients' patience now, and a machine that serves faster would
      // climb to a stricter level during the run, which would blur the comparison of the service speed itself.
      const slow = new gameSim.Game({ seed, startLevel: 5 });
      const fast = new gameSim.Game({ seed, startLevel: 5 });
      fast.money = 1e6;
      fast.purchase('cpu1');
      fast.purchase('ram1');
      rs += meanRep(slow) / 3;
      rf += meanRep(fast) / 3;
      doneSlow += slow.completed;
      doneFast += fast.completed;
    }
    expect(rs).toBeLessThan(0.6);
    expect(rf).toBeGreaterThan(rs * 1.25);
    expect(doneFast).toBeGreaterThan(doneSlow * 1.5);
  }, 30_000); // (about 2.5 s alone: the full suite's load made it time out at the default)

  it("no clients arrive before the first boot, and the first key's clock starts at the first boot", () => {
    const g = new gameSim.Game({ seed: 1 });
    for (let t = 0; t < 200; t++) {
      g.advanceBaseTick();
    }
    let s = g.snapshot();
    expect(s.tray).toHaveLength(1); // only the starter key
    assert.exists(s.tray[0]);
    expect(s.tray[0].age).toBe(0);
    g.install('inv1');
    g.install('inv5');
    g.install('inv2');
    g.install('inv3');
    g.install('inv4');
    for (const c of ['atx', 'cpu', 'cpufan', 'video', 'pcmains', 'monmains']) {
      g.connectCable(c);
    }
    expect(g.powerButton()).toStrictEqual({ ok: true, powered: true });
    for (let t = 0; t < 10; t++) {
      g.advanceBaseTick();
    }
    s = g.snapshot();
    assert.exists(s.tray[0]);
    expect(s.tray[0].age).toBe(10);
    expect(s.tray[0].arrivalTick).toBe(200);
  });
});

describe('purchases go to the inventory', () => {
  it('rejects what you cannot afford and what is not for sale; the rest is sold, and the inventory says whether it fits', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    const poor = g.purchase('cpu1');
    assert(!poor.ok);
    expect(poor.reason).toMatch(/needs/u);
    g.money = 1e6;
    const big = buy(g, 'cpu2'); // 41 W of rated load > the 40 W PSU: sold anyway, it just will not go in yet
    expect(big.length).toBeGreaterThan(0);
    const aboutThePsu: unknown = expect.stringMatching(/PSU/u);
    expect(g.snapshot().inventory.find((i) => i.id === big)).toMatchObject({
      installable: false,
      reason: aboutThePsu,
    });
    expect(g.purchase('psu1').ok).toBe(true);
    expect(g.purchase('cpu1').ok).toBe(true); // any tier, and as many as you like
    expect(g.purchase('cpu1').ok).toBe(true);
    expect(g.purchase('nonsense').ok).toBe(false);
  });

  it('a purchase is owned but not installed; the strict install needs the machine off', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 1e6;
    const r = g.purchase('cpu1');
    expect(r.ok).toBe(true);
    expect(g.snapshot().progress.firstPurchase).toBe(true);
    expect(cpuOf(g).spec).toBe('cpu0');
    const inv = g.snapshot().inventory;
    expect(inv.map((i) => i.spec)).toStrictEqual(['cpu1']);
    expect(inv[0]).toMatchObject({ installable: true, swapSlots: ['cpu0'], freeSlots: [] });
    assert(r.ok);
    const id = r.invId;
    expect(g.install(id)).toMatchObject({ ok: false, reason: 'power the machine off first' });
    g.powerButton();
    expect(g.install(id).ok).toBe(true);
    expect(cpuOf(g).spec).toBe('cpu1');
    expect(g.snapshot().inventory.map((i) => i.spec)).toStrictEqual(['cpu0']); // the old CPU came back
  });

  it('plugAndBoot switches an off machine on', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    waitForKey(g);
    g.powerButton();
    expect(g.powered).toBe(false);
    const [firstTrayKeyId] = g.trayKeyIds();
    assert.exists(firstTrayKeyId);
    expect(g.plugAndBoot(firstTrayKeyId).ok).toBe(true);
    expect(g.powered).toBe(true);
  });

  it('swapInstall on an idle machine powers off, installs and powers back on', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 1e6;
    const id = buy(g, 'cpu1');
    expect(g.powered).toBe(true);
    expect(g.swapInstall(id)).toMatchObject({ ok: true, pending: false });
    expect(cpuOf(g).spec).toBe('cpu1');
    expect(g.powered).toBe(true);
    expect(g.snapshot().pendingSwaps).toStrictEqual([]);
  });

  it('swapInstall during a job waits for the job, then swaps and restarts', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 1e6;
    waitForKey(g);
    const [firstTrayKeyId2] = g.trayKeyIds();
    assert.exists(firstTrayKeyId2);
    expect(g.plugKey(firstTrayKeyId2).ok).toBe(true);
    const id = buy(g, 'cpu1');
    expect(g.swapInstall(id)).toMatchObject({ ok: true, pending: true });
    expect(g.snapshot().pendingSwaps).toMatchObject([{ invId: id }]);
    expect(cpuOf(g).spec).toBe('cpu0'); // not yet: the job is still on
    advanceWhile(g, 4000, () => cpuOf(g).spec === 'cpu0');
    expect(g.completed).toBe(1); // the job finished and paid first
    expect(cpuOf(g).spec).toBe('cpu1');
    expect(g.powered).toBe(true);
    expect(g.snapshot().pendingSwaps).toStrictEqual([]);
  });

  it('several swaps can wait behind one job, each for its own slot, and share one power cycle', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 1e6;
    waitForKey(g);
    const [firstTrayKeyId3] = g.trayKeyIds();
    assert.exists(firstTrayKeyId3);
    expect(g.plugKey(firstTrayKeyId3).ok).toBe(true);
    const cpu = buy(g, 'cpu1');
    const cpuB = buy(g, 'cpu1');
    const ram = buy(g, 'ram1');
    expect(g.swapInstall(cpu)).toMatchObject({ ok: true, pending: true });
    expect(g.swapInstall(cpu)).toMatchObject({ ok: false }); // already queued
    expect(g.swapInstall(cpuB)).toMatchObject({ ok: false }); // the only CPU socket is taken by the first
    expect(g.swapInstall(ram)).toMatchObject({ ok: true, pending: true });
    expect(g.snapshot().pendingSwaps.map((p) => p.invId)).toStrictEqual([cpu, ram]);
    advanceWhile(g, 4000, () => cpuOf(g).spec === 'cpu0');
    expect(cpuOf(g).spec).toBe('cpu1');
    expect(g.snapshot().devices.some((d) => d.spec === 'ram1')).toBe(true);
    expect(g.snapshot().pendingSwaps).toStrictEqual([]);
    expect(g.powered).toBe(true);
  });

  it('a queued swap can be cancelled one by one or all at once; the part stays in the inventory', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 1e6;
    waitForKey(g);
    const [firstTrayKeyId4] = g.trayKeyIds();
    assert.exists(firstTrayKeyId4);
    expect(g.plugKey(firstTrayKeyId4).ok).toBe(true);
    const cpu = buy(g, 'cpu1');
    const ram = buy(g, 'ram1');
    g.swapInstall(cpu);
    g.swapInstall(ram);
    expect(g.cancelSwap(cpu)).toMatchObject({ ok: true, cancelled: 1 });
    expect(g.snapshot().pendingSwaps.map((p) => p.invId)).toStrictEqual([ram]);
    expect(g.cancelSwap()).toMatchObject({ ok: true, cancelled: 1 });
    expect(g.cancelSwap()).toMatchObject({ ok: false });
    advanceWhile(g, 4000, () => g.jobInFlight());
    expect(cpuOf(g).spec).toBe('cpu0');
    expect(g.snapshot().inventory.map((i) => i.id)).toStrictEqual(expect.arrayContaining([cpu, ram]));
  });

  it('the snapshot lists purchases with price, affordability and board refusals', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 150;
    const p = g.snapshot().purchases;
    const by = (id: string) => {
      const foundP = p.find((x) => x.id === id);
      assert.exists(foundP);
      return foundP;
    };
    expect(by('ram1')).toMatchObject({ price: 100, affordable: true });
    expect(by('cpu1')).toMatchObject({ price: 200, affordable: false });
    expect(by('cpu2').blocked).toBeUndefined(); // whether a part fits is the inventory's business
    expect(by('psu2').blocked).toBeUndefined();
    expect(by('cpu0')).toMatchObject({ price: 10 }); // the starter parts stay on sale, at the floor price
  });
});

describe('board upgrade purchase', () => {
  it('psu2 only installs once the bigger board is fitted, then everything works on it', () => {
    const g = new gameSim.Game({
      seed: 1,
      preassembled: true,
      economy: { baseDemandPerTick: 0, startQueue: [] },
    });
    g.money = 1e6;
    const by = (id: string) => g.snapshot().purchases.find((p) => p.id === id);
    g.powerButton(); // a board can only be bought while powered off
    expect(by('board1')).toMatchObject({ kind: 'board', price: 150, affordable: true });
    expect(by('board2')).toMatchObject({ kind: 'board', price: 300 }); // every tier is on sale
    const psu2Part = by('psu2');
    assert.exists(psu2Part);
    expect(psu2Part.blocked).toBeUndefined();
    const b1 = buy(g, 'board1');
    expect(by('board2')).toMatchObject({ kind: 'board', price: 300, affordable: true });
    const b = buy(g, 'board2');
    expect(g.money).toBe(1e6 - 450);
    expect(g.snapshot().boardTier).toBe(0); // owned, not installed
    expect(by('board2')).toBeDefined(); // still on sale: another is a spare
    const psu2Part2 = by('psu2');
    assert.exists(psu2Part2);
    expect(psu2Part2.blocked).toBeUndefined();
    const p = buy(g, 'psu2');
    expect(g.snapshot().inventory.find((i) => i.id === b)).toMatchObject({
      kind: 'board',
      freeSlots: ['board'],
      installable: true,
    });
    expect(g.install(b1).ok).toBe(true);
    expect(g.install(b).ok).toBe(true);
    expect(g.snapshot().boardTier).toBe(2);
    expect(
      g
        .snapshot()
        .cables.filter((c) => ['atx', 'cpu', 'cpufan', 'video', 'pcmains', 'monmains'].includes(c.id))
        .every((c) => c.connected),
    ).toBe(true); // parts and cables carried over
    expect(g.install(p).ok).toBe(true); // swaps over the 40 W PSU, which goes back to the inventory
    const atxCable = g.snapshot().cables.find((c) => c.id === 'atx');
    assert.exists(atxCable);
    expect(atxCable.connected).toBe(true); // swapping keeps the cables on the board
    g.powerButton();
    g.advanceBaseTick();
    const s = g.snapshot();
    expect(s.devices.map((d) => d.spec).toSorted()).toStrictEqual([
      'cooler0',
      'cpu0',
      'display0',
      'fan92',
      'psu2',
      'ram0',
    ]); // the heatsink keeps its fan
    expect(s.power.budgetW).toBe(250);
    expect(g.purchase('cpu2').ok).toBe(true);
  });

  it('is refused without the money', () => {
    const g = new gameSim.Game({ seed: 1 });
    const r = g.purchase('board1');
    assert(!r.ok);
    expect(r.reason).toMatch(/needs [$]150/u);
  });

  it('keeps earning after the upgrade', () => {
    const g = new gameSim.Game({ seed: 1, preassembled: true });
    g.money = 400;
    g.powerButton(); // board purchases need the machine off
    expect(g.purchase('board1').ok).toBe(true);
    play(g, 300, 1);
    expect(g.snapshot().boardTier).toBe(1);
    expect(g.completed).toBeGreaterThan(2);
  });
});

describe('CPU tier vs RAM tier depends on the job profile', () => {
  it('log: CPU pays off, RAM does nothing', () => {
    const cold = 3; // the Starter machine's POST time (fixed hardware delay, not shortened by a faster CPU)
    const base = oneJob([], 'cli.log').execTicks;
    const cpu = oneJob(['cpu1'], 'cli.log').execTicks;
    const ram = oneJob(['ram1'], 'cli.log').execTicks;
    expect((base - cold) / (cpu - cold)).toBeGreaterThan(2.5);
    expect(Math.abs(base - ram)).toBeLessThanOrEqual(6); // only the one-off reboot for the swap
  });

  it('scan (cache-hostile): CPU helps, RAM helps, and the two together help far more', () => {
    const base = oneJob([], 'cli.scan', 4).execTicks;
    const cpu = oneJob(['cpu1'], 'cli.scan', 4).execTicks;
    const ramOnly = oneJob(['ram1'], 'cli.scan', 4).execTicks;
    const both = oneJob(['cpu1', 'ram1'], 'cli.scan', 4).execTicks;
    const logCpu = oneJob(['cpu1'], 'cli.log').execTicks;
    const logBoth = oneJob(['cpu1', 'ram1'], 'cli.log').execTicks;
    expect(base / cpu).toBeGreaterThan(1.5); // a faster CPU still waits on slow RAM (misses cost 2x as many cycles)
    expect(base / ramOnly).toBeGreaterThan(1.25); // RAM alone helps even on the slow CPU
    expect(cpu / both).toBeGreaterThan(2); // and the faster CPU needs the faster RAM
    // while log is untouched by RAM, except for the POST: 16K more RAM counts 4 more ticks (0.25 per KiB, PROGRESSION.md)
    expect(Math.abs(logCpu - logBoth)).toBeLessThanOrEqual(2 + 4);
  });

  it('boot time depends on the CPU: POST finishes, and the key check follows, sooner on a faster CPU', () => {
    // Measured to the POST's last line (USB OK): the key check comes right after it. The halt message is not counted,
    // it is CPU work too (and it runs under load now), so the halt tick would also measure the message.
    const t0 = starterPostTicks([]);
    const t1 = starterPostTicks(['cpu1']);
    // cpu2 on the Starter board droops under its load and reboots (a real crash, not a boot-time question), so it gets board2.
    const g2 = rig('hdd0', { os: false, cpu: 'cpu2', keys: [], economy: { firmwareBoost: 1 } });
    g2.powerButton();
    const t2 = postTicks(g2);
    expect(t0).toBeGreaterThan(t1);
    expect(t1).toBeGreaterThan(t2);
  });
});

describe('determinism', () => {
  const script: [number, string][] = [
    [150, 'cooler1'],
    [200, 'psu1'],
    [260, 'cpu1'],
    [400, 'ram1'],
  ];
  function play2(seed: number): string[] {
    const g = new gameSim.Game({ seed });
    const op = new Operator(g, 2);
    const out: string[] = [];
    for (let t = 1; t <= 800; t++) {
      g.advanceBaseTick();
      for (const [at, item] of script) {
        if (t === at) {
          g.purchase(item);
        }
      }
      op.step();
      if (t % 25 === 0) {
        out.push(JSON.stringify(g.snapshot()));
      }
    }
    return out;
  }
  it('same seed and player script gives identical snapshots', () => {
    expect(play2(7)).toStrictEqual(play2(7));
  });
  it('different seeds differ', () => {
    expect(play2(7)).not.toStrictEqual(play2(8));
  });
  it('snapshots are plain JSON', () => {
    const g = new gameSim.Game({ seed: 2, preassembled: true });
    play(g, 30);
    const s = g.snapshot();
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- the test is the JSON round trip: structuredClone keeps what JSON drops
    expect(JSON.parse(JSON.stringify(s))).toStrictEqual(s);
  });
});

describe('overclock, heat and errors', () => {
  /** Keep the machine saturated with work. */
  const busy: gameSim.GameOptions['economy'] = {
    baseDemandPerTick: 1,
    repMin: 1,
    queueCap: 20,
    mix: [{ template: 'cli', weight: 1, minRamBytes: 0 }], // thermal tests use plain CLI jobs only
    coldBootTicks: 0, // the cold-boot wait idles the CPU and cools it; these tests are about a CPU that never rests
  };

  /** cpu2 (35 W at base) needs the 100 W PSU, and runs hot on the stock cooler. */
  function cpu2Game(clock: number): Bench {
    const g = new gameSim.Game({ seed: 5, preassembled: true, economy: busy });
    g.money = 1e6;
    // cpu2 would crash the Starter board's VRM at once; these tests are about the CPU's own heat, so give it the strongest board.
    g.powerButton();
    for (const b of ['board1', 'board2', 'board3']) {
      g.purchase(b);
    }
    g.purchase('psu1');
    g.purchase('cpu2');
    const op = new Operator(g, 0);
    for (let k = 0; k < 20 && g.pluggedKey() === null; k++) {
      g.advanceBaseTick();
      op.step();
    } // maintenance, then busy
    expect(cpuOf(g).spec).toBe('cpu2');
    expect(g.setCpuClock(clock).ok).toBe(true);
    return { g, op };
  }
  it('a modest overclock on the cool starting CPU raises throughput', () => {
    const a = new gameSim.Game({ seed: 5, preassembled: true, economy: busy });
    play(a, 500);
    const b = new gameSim.Game({ seed: 5, preassembled: true, economy: busy });
    expect(b.setCpuClock(1.5).ok).toBe(true);
    play(b, 500);
    // 1.2 before the manual loop; its fixed per-job steps (cold boot, power off/on, plug, remove) dilute the gain.
    expect(b.completed).toBeGreaterThan(a.completed * 1.08);
    expect(cpuOf(b).burnt).toBe(false);
  });

  it('rejects clocks out of range', () => {
    expect(new gameSim.Game({ seed: 1, preassembled: true }).setCpuClock(9).ok).toBe(false);
    expect(new gameSim.Game({ seed: 1 }).setCpuClock(1).ok).toBe(false); // no CPU installed yet
  });

  it('an aggressive overclock with the stock cooler runs hot, errors or burns, and underperforms a moderate one', () => {
    const moderate = cpu2Game(3);
    const aggressive = cpu2Game(4.5);
    let maxT = 0;
    run(moderate, 500);
    run(aggressive, 500, (g) => {
      maxT = Math.max(maxT, cpuOf(g).tempC);
    });
    const a = aggressive.g.snapshot();
    expect(cpuOf(moderate.g).burnt).toBe(false);
    expect(cpuOf(moderate.g).tempC).toBeLessThan(85);
    expect(maxT).toBeGreaterThan(85); // reached the unstable range
    expect([cpuOf(aggressive.g).burnt, a.errors > 0]).toContain(true);
    expect(a.completed).toBeLessThan(moderate.g.completed);
  });

  it('a thermal error crashes the machine: it reboots and the job restarts with no payout', () => {
    const x = cpu2Game(4.5);
    expect(runsUntilCrash(x, 400)).toBe(true);
    expect(x.g.snapshot().log.some((e) => e.kind === 'fault')).toBe(true);
  });

  it('a burnt CPU stops the machine (phase error); power off, swap it, power on', () => {
    const x = cpu2Game(4.5);
    runUntilBurnt(x);
    expect(cpuOf(x.g).burnt).toBe(true);
    const saysBurnt: unknown = expect.stringMatching(/burnt/u);
    expect(x.g.snapshot()).toMatchObject({ phase: 'error', phaseReason: saysBurnt });
    x.g.money = 1e6;
    expect(x.g.purchase('cpu2').ok).toBe(true); // same-tier replacement of a burnt part is offered
    const before = x.g.completed;
    run(x, 150); // the bot powers off, installs the replacement (the burnt one is scrapped) and goes on
    expect(cpuOf(x.g).burnt).toBe(false);
    expect(x.g.snapshot().inventory.some((i) => i.spec === 'cpu2')).toBe(false);
    expect(x.g.completed).toBeGreaterThan(before);
  });
});
