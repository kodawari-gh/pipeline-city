// The machines the benchmark's tasks are scored against (`pcbench.ts`). Pure TS, no DOM.

import { Game } from '@/worker/game/game';
import type * as benchTasks from './benchtasks';

const MID = {
  board: 'board2',
  psu: 'psu2',
  cpu: 'cpu2',
  ram: 'ram2',
  storage: 'nvme2',
  nic: 'nic1',
  router: 'router2',
  gpu: 'gpu1',
  npu: 'npu1',
  os: 'os1',
};

function rig(over: Partial<Record<keyof typeof MID | 'tpm', string>>, isp = 'isp2'): Game {
  const g = new Game({ seed: 1, sandbox: true, preassembled: true });
  // (the stock stick holds 16K and is not ECC: a rig with its own memory drops it)
  if (over.ram !== undefined) {
    for (const d of g.snapshot().devices) {
      if (d.kind === 'ram') {
        g.uninstall(d.id);
      }
    }
  }
  for (const id of Object.values({ ...MID, ...over })) {
    const b = g.purchase(id);
    if (!b.ok) {
      throw new Error(`reference build: buy ${id}: ${b.reason}`);
    }
    const r = g.install(b.invId);
    if (!r.ok) {
      throw new Error(`reference build: install ${id}: ${r.reason}`);
    }
  }
  const plan = g.purchase(isp); // a plan needs no install: it is the link's ISP
  if (!plan.ok) {
    throw new Error(`reference build: ${isp}: ${plan.reason}`);
  }
  const lan = g.connectLan();
  if (!lan.ok) {
    throw new Error(`reference build: lan: ${lan.reason}`);
  }
  return g;
}

/** The biggest machine with only a CPU (and two sticks of memory: more draw the memory VRM down under a threaded load) of its own. */
function coresRig(cpu: string): Game {
  const g = new Game({ seed: 1, sandbox: true, preassembled: true, maxed: true });
  let kept = 0;
  for (const d of g.snapshot().devices) {
    if (d.kind === 'ram' && ++kept > 2) {
      g.uninstall(d.id);
    }
  }
  const b = g.purchase(cpu);
  if (!b.ok) {
    throw new Error(`reference build: buy ${cpu}: ${b.reason}`);
  }
  const r = g.install(b.invId);
  if (!r.ok) {
    throw new Error(`reference build: install ${cpu}: ${r.reason}`);
  }
  return g;
}

/** The mid machine the reference rates are measured on (see the header of `pcbench.ts`). Exported for the test and for re-measuring. */
export function referenceBuild(): Game {
  return rig({});
}

const RIGS: Record<benchTasks.RigId, () => Game> = {
  mid: () => rig({}),
  fibre: () => rig({}, 'isp3'),
  trust: () => rig({ ram: 'ram3', tpm: 'tpm1' }),
  trust2: () => rig({ ram: 'ram3', tpm: 'tpm2' }),
  cores2: () => coresRig('cpu2d'),
  cores4: () => coresRig('cpu3t'),
  cores8: () => coresRig('cpu5s'),
};

/** The machine a task is scored against: the mid machine, plus what the job needs (ECC memory and a TPM, a fibre plan) or, for the threaded jobs, a multicore CPU on the biggest shell. */
export function referenceRig(id: benchTasks.RigId): Game {
  return RIGS[id]();
}
