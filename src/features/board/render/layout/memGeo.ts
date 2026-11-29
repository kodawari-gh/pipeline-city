// The memory bank: its sockets and where each memory lane leaves the CPU and lands on its stick.

import { DIMM_H0, DIMM_W0, R } from './geoBase';
import type { DimmGeo } from './geoTypes';
import * as pins from './pins';
import type { Spec } from './tierSpecs';

/** A memory socket's pitch in a bank. */
const DIMM_PITCH = 220;
/** Where the memory lanes leave the socket (its east edge), their tightest pitch at the bank, and the pitch of a lane's zigzag (`wiring/memBus.ts`). */
const MEM_X = 676,
  MEM_MIN = 24,
  TOOTH = 32;

/** The sticks' and lanes' count, and the bank's west edge and north end. */
interface Bank {
  n: number;
  lanes: number;
  x0: number;
  top0: number;
}

/** The y of a row of lanes on the package and on the bank. */
interface Rows {
  onPkg: (r: number) => number;
  onBank: (r: number) => number;
}

function rowsOf(s: Spec, { n, lanes, top0 }: Bank): Rows {
  const step = Math.max((n + 2) * pins.PKG_PIN, 140),
    mid = top0 + DIMM_H0 / 2,
    spread = s.bank.span / lanes;
  // (the rows sit as near the bank's middle as the edge's 460 of pins lets them: the shorter the fan, the more room it leaves the zigzags)
  const free = 460 - ((lanes - 1) * step + (n - 1) * pins.PKG_PIN) / 2,
    lean = Math.max(-free, Math.min(free, mid));
  const rowOf = (r: number): number => r - (lanes - 1) / 2;
  return { onPkg: (r) => lean + rowOf(r) * step, onBank: (r) => mid + rowOf(r) * spread };
}

/** On the bank a lane keeps room for its zigzag above it: the more length it has to make up and the less room its row's fan leaves, the taller. */
function landings({ n, lanes, x0 }: Bank, { onPkg, onBank }: Rows): number[][] {
  const rise = (r: number): number => Math.abs(onBank(r) - onPkg(r)),
    most = Math.max(...Array.from({ length: lanes }, (_, r) => rise(r)));
  const memLand = Array.from({ length: n }, () => Array.from({ length: lanes }, () => 0));
  for (let r = 0; r < lanes; r++) {
    const teeth = Math.max(1, Math.floor((x0 - 30 - (MEM_X + 110 + rise(r))) / TOOTH));
    const tall = (i: number): number => ((n - 1 - i) * DIMM_PITCH + 0.41 * (most - rise(r))) / (2 * teeth) + 6;
    const total = Array.from({ length: n }, (_, i) => tall(i)).reduce((a, h) => a + h, 0);
    let y = onBank(r) - (total + (n - 1) * MEM_MIN) / 2;
    for (const [i, stick] of memLand.entries()) {
      y += tall(i);
      stick[r] = y;
      y += MEM_MIN;
    }
  }
  return memLand;
}

/**
 * One bank of sticks east of the CPU, each the length of a real DIMM, room for the memory regulator above it; the lanes' rows stack on the
 * CPU's east edge and spread along the sticks.
 */
export function memBank(
  s: Spec,
  { x0, top0 }: { x0: number; top0: number },
): { dimm: DimmGeo[]; memFrom: number[][]; memLand: number[][]; memLanes: number } {
  const bank = { n: s.dimms, lanes: pins.memLanes(s.dimms), x0, top0 };
  const { n, lanes } = bank;
  const dimm: DimmGeo[] = Array.from({ length: n }, (_, i) => ({
    rect: R(x0 + i * DIMM_PITCH, top0, DIMM_W0, DIMM_H0),
  }));
  const rows = rowsOf(s, bank);
  const memFrom = Array.from({ length: n }, (_stick, i) =>
    Array.from(
      { length: lanes },
      (_lane, r) => pins.PKG_PIN * Math.floor((rows.onPkg(r) + (i - (n - 1) / 2) * pins.PKG_PIN) / pins.PKG_PIN + 0.5),
    ),
  );
  return { dimm, memFrom, memLand: landings(bank, rows), memLanes: lanes };
}
