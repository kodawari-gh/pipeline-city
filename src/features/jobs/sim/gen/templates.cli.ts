/* oxlint-disable typescript/no-non-null-assertion -- every index is taken modulo the length of its list, or drawn below it */
// The "CLI request" family (log / calc / checksum, picked from the seed by `cli`) and the scan job.

import { DISPLAY_COLS, DISPLAY_ROWS } from '@/core/sim/memmap';
import { BUF_BASE, BUF_LIMIT, Builder, blankRows, emitStatic, layoutLine, pad2, rowAddr } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';
import { closeLine, hashedWords, openLine, words } from './lines';

const LOG_MESSAGES = [
  'user login',
  'disk sync',
  'cache warm',
  'mail queued',
  'backup done',
  'config reload',
  'index built',
  'queue drained',
];

/** Log line request: wait for the display to be idle, then write status lines (one per unit of scale). */
const cliLog: buildTypes.TemplateFn = (rng, p) => {
  if (p.row + p.scale > DISPLAY_ROWS) {
    throw new RangeError('scale does not fit on the display');
  }
  const b = new Builder();
  const first = rng.nextInt(LOG_MESSAGES.length);
  b.emit(`li s0, ${rowAddr(p.row)}`);
  const idle = b.add(K.pollIdle(b.ns('poll_idle')));
  b.emit(`call ${idle}`);
  const lines: string[] = [];
  for (let i = 0; i < p.scale; i++) {
    const msg = LOG_MESSAGES[(first + i) % LOG_MESSAGES.length]!;
    const text = `#${pad2(p.jobId)} ${msg} OK`;
    lines.push(text);
    emitStatic(b, layoutLine([text]), i * DISPLAY_COLS);
  }
  return b.finish('cli.log request', blankRows(p.row) + lines.join('\n'));
};

/** Compute request: a few rounds of x = x*m + a, shown as a two-digit result (low 6 bits). */
const cliCalc: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const x = 2 + rng.nextInt(8);
  const mulBy = [3, 5, 7, 9, 11][rng.nextInt(5)]!;
  const addBy = 1 + rng.nextInt(9);
  const rounds = (1 + rng.nextInt(2)) * p.scale;
  let v = x;
  for (let i = 0; i < rounds; i++) {
    // oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` wraps to 32 bits, as the kernel does; Math.trunc does not
    v = (Math.imul(v, mulBy) + addBy) | 0;
  }
  const o = openLine(b, p, { label: 'mul=', digits: 2 });
  const loop = b.add(K.mulLoop(b.ns('mul_loop'), mulBy, addBy));
  b.emit(`li a0, ${x}`, `li a1, ${rounds}`, `call ${loop}`);
  return closeLine(o, 'cli.calc request', v);
};

/** Tiny checksum job: hash `scale` data words embedded in the program, show the low 6 bits. */
const cliChecksum: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const count = p.scale;
  const { vals, hash } = hashedWords(rng, count);
  const data = b.ns('data');
  const o = openLine(b, p, { label: 'sum=', digits: 2 });
  const sum = b.add(K.checksum(b.ns('checksum')), 4 * count);
  b.emit(`la a1, ${data}`, `li a2, ${count}`, `call ${sum}`);
  b.addData(words(data, vals));
  return closeLine(o, 'cli.checksum request', hash);
};

/**
 * Scan job (heavier than the others, not part of the "cli" family; the economy mixes it in): fill a RAM table then sum it.
 * The stride is seeded, 64 B or 128 B: both are cache-hostile (every load of the sum loop misses the default 128 B
 * direct-mapped cache), so scan time is dominated by RAM latency, which is what makes RAM worth buying.
 */
const cliScan: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const stride = [64, 128][rng.nextInt(2)]!;
  const count = 4 * p.scale;
  const start = 1 + rng.nextInt(9);
  if (BUF_BASE + count * stride > BUF_LIMIT) {
    throw new RangeError('scale too large for scan');
  }
  let sum = 0;
  for (let i = 0; i < count; i++) {
    sum += start + 3 * i;
  }
  const region = count * stride;
  const o = openLine(b, p, { label: `scan ${count}x${stride}B ` });
  const fill = b.add(K.fillStride(b.ns('fill'), stride), region);
  b.emit(`li s1, ${BUF_BASE}`, 'mv a0, s1', `li a1, ${count}`, `li a2, ${start}`, `call ${fill}`);
  const total = b.add(K.arraySum(b.ns('array_sum'), stride), region);
  b.emit('mv a0, s1', `li a1, ${count}`, `call ${total}`);
  return closeLine(o, 'cli.scan request', sum);
};

const CLI_FAMILIES = [cliLog, cliCalc, cliChecksum];

/** Default CLI request: family picked from the seed. */
const cli: buildTypes.TemplateFn = (rng, p) => CLI_FAMILIES[rng.nextInt(CLI_FAMILIES.length)]!(rng, p);

export const CLI_TEMPLATES: Record<string, buildTypes.TemplateFn> = {
  cli,
  'cli.log': cliLog,
  'cli.calc': cliCalc,
  'cli.checksum': cliChecksum,
  'cli.scan': cliScan,
};
