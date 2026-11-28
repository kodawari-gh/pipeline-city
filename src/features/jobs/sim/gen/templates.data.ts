/* oxlint-disable unicorn/prefer-math-trunc -- `| 0` wraps to 32 bits, as the kernels do; Math.trunc does not */
// The jobs that live on memory and on the secure unit: the in-memory index (database class) and the signed transaction.

import { TpmCmd } from '@/core/sim/memmap';
import { tpmCommand } from '@/features/gpu/sim/kernels';
import { BUF_BASE, Builder } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';
import { closeLine, hashedWords, openLine, words } from './lines';

/** Where a program keeps its big working memory: virtual 0x10000 up under the paged OSes (their "big heap"), the same physical addresses without one. */
const HEAP_BASE = 0x1_00_00;
/** The bytes the in-memory index job needs at a scale (a power of two, so the probes can mask): 32K, 64K, 128K, 256K, 512K for scale 1, 2-3, 4-7, 8-15, 16. */
export const indexBytes = (scale: number): number => 32 * 1024 * 2 ** Math.floor(Math.log2(Math.max(1, scale)));

/**
 * In-memory index (the database class, docs/JOBS.md): build a table of `indexBytes(scale)` bytes, one 256-byte record per page, then answer lookups that scatter over
 * all of it. It lives or dies by memory: the table has to fit in RAM, claiming it costs a page fault per page under a paged OS, and the scattered reads
 * are row conflicts and TLB misses.
 */
export const dbIndex: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const bytes = indexBytes(p.scale),
    lines = bytes / 256,
    probes = lines / 2;
  const mult = 2 * rng.nextInt(2000) + 40_503; // odd
  let sum = 0;
  for (let j = 0; j < probes; j++) {
    sum = (sum + (((Math.imul(j, mult) & (lines - 1)) * 7 + 3) | 0)) | 0;
  }
  const o = openLine(b, p, { label: `index ${Math.round(bytes / 1024)}K ` });
  const fill = b.add(K.indexFill(b.ns('fill')), bytes);
  b.emit(`li a0, ${HEAP_BASE}`, `li a1, ${lines}`, `call ${fill}`);
  const probe = b.add(K.indexProbe(b.ns('probe')), bytes);
  b.emit(`li a0, ${HEAP_BASE}`, `li a1, ${lines}`, `li a2, ${probes}`, `li a3, ${mult}`, `call ${probe}`);
  return closeLine(o, 'db.index request', sum);
};

/** Protect everything from the program's own start (0x1000 hosted, 0 standalone) up to the scratch buffer. */
const protectAsm = (cmd: string): string[] => [
  'la a1, main',
  `li a2, ${BUF_BASE}`,
  'sub a2, a2, a1',
  'srli a2, a2, 2',
  `li a0, ${TpmCmd.Protect}`,
  `call ${cmd}`,
];

/**
 * Signed transaction (docs/ACCEL.md "Job classes"): measure the job's own data with the TPM, attest the measurement, hash the data
 * in protected mode (RAM outside the program is off limits and every access pays the encryption surcharge), seal the digest, unseal
 * it and print its low 6 bits. Needs a TPM; the reference interpreter runs it against an instant fake.
 */
export const secureSign: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const count = 4 * p.scale;
  const { vals, hash: digest } = hashedWords(rng, count);
  const data = b.ns('data');
  const cmd = b.add(tpmCommand(b.ns('tpm')));
  const hash = b.add(K.checksum(b.ns('checksum')), 4 * count);
  const handle = p.jobId + 1;
  const o = openLine(b, p, { label: 'secure ', digits: 2 });
  b.emit(`li a0, ${TpmCmd.Measure}`, `la a1, ${data}`, `li a2, ${count}`, `call ${cmd}`, 'mv s1, a0'); // the measurement
  b.emit(`li a0, ${TpmCmd.Attest}`, 'mv a1, s1', 'li a2, 0', `call ${cmd}`); // a quote binding it (not shown: it depends on the machine)
  b.emit(...protectAsm(cmd));
  b.emit(`la a1, ${data}`, `li a2, ${count}`, `call ${hash}`, 'mv s2, a0'); // the digest, in protected mode
  b.emit(`li a0, ${TpmCmd.Unprotect}`, 'li a1, 0', 'li a2, 0', `call ${cmd}`);
  b.emit(`li a0, ${TpmCmd.Seal}`, `li a1, ${handle}`, 'mv a2, s2', `call ${cmd}`);
  b.emit(`li a0, ${TpmCmd.Unseal}`, `li a1, ${handle}`, 'li a2, 0', `call ${cmd}`);
  b.addData(words(data, vals));
  return closeLine(o, 'secure.sign request', digest);
};
