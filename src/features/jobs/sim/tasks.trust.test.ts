// The trust kinds of job (docs/JOBS.md "The catalogue"): each one runs to the end on a maxed machine with a TPM. Apart from
// tasks.test.ts because one run takes about 1 s (the heavy project).
import { assert, describe, expect, it } from 'vitest';
import { ECONOMY } from '../../economy/sim/economy';
import { Game } from '@/worker/game/game';
import { Operator } from '../../economy/sim/operator';
import { JOB_DEX, taskNeeds } from './jobdex';
import type * as levelsTypes from '../../economy/sim/levels';
import { econ } from '@/worker/game/testkit';

ECONOMY.levelGating = false;
ECONOMY.caseGating = false;

const tasks = JOB_DEX.filter((e) => e.planned !== true);
type Task = (typeof tasks)[number];

/** Ticks the game with a bot serving the queue until a job is done, at most `max` ticks. */
function serveOne(g: Game, max: number): void {
  const op = new Operator(g, 1);
  let ticks = 0;
  while (g.completed < 1 && ticks < max) {
    g.advanceBaseTick();
    op.step();
    ticks++;
  }
}

const maxed = () => new Game({ seed: 3, sandbox: true, preassembled: true, maxed: true, economy: econ() });
/** A maxed sandbox machine with the module `id` installed and an empty queue. */
function withTpm(id: string): Game {
  const g = maxed();
  const r = g.purchase(id);
  if (!r.ok) {
    throw new Error(r.reason);
  }
  expect(g.install(r.invId).ok).toBe(true);
  g.clearQueue();
  g.advanceBaseTick();
  return g;
}
/** The scale a kind's key is spawned at: its own, else 2. */
const keyScale = (e: Task): number => e.scale ?? 2;
/** The TPM tier a kind needs (1 when it names none). */
function tpmTier(e: Task): number {
  const tpmNeed = taskNeeds(e).find((n): n is Extract<levelsTypes.Need, { kind: 'tpm' }> => n.kind === 'tpm');
  return tpmNeed?.minTier ?? 1;
}

describe('the trust jobs run against a TPM, and the one that wants the second module says so', () => {
  const secure = tasks
    .filter((x) => x.cls === 'secure' && x.template !== 'secure.sign')
    .map((e) => ({ e, id: e.id, template: e.template, tier: tpmTier(e) }));
  it.each(secure)(
    '$id ($template) runs and is paid with a TPM of tier $tier',
    ({ e, tier }) => {
      const g = withTpm(`tpm${tier}`);
      expect(g.spawnKey(e.template, keyScale(e)).ok).toBe(true);
      expect(g.snapshot().tray[0]).toMatchObject({ type: e.id, cls: 'secure', runnable: true });
      serveOne(g, 3000);
      expect(g.completed, `for ${e.id}`).toBe(1);
      expect(g.errors).toBe(0);
      const dex2 = g.snapshot().dex;
      assert.exists(dex2);
      expect(dex2.find((d) => d.id === e.id)).toMatchObject({ state: 'done', runs: 1 });
    },
    60_000,
  );

  it('the attestation burst is refused with the first module and runs with the second', () => {
    const g = withTpm('tpm1');
    g.spawnKey('secure.attest', 2);
    expect(g.snapshot().tray[0]).toMatchObject({
      runnable: false,
      missing: ['a second-generation TPM (Secure module 2)'],
      needs: ['TPM 2', 'ECC'],
    });
  });
});
