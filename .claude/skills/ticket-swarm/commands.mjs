// The commands that need the board config but start no run.
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { findClaude } from './agents.mjs';
import { privateDeps } from './deps.mjs';
import { gc } from './gc.mjs';
import { MODELS, STOPPED } from './ladder.mjs';
import { opt, REQUEST_FILE } from './options.mjs';
import { probeUsage } from './proc.mjs';
import { usageLine } from './usage.mjs';
import { watch, WATCH_MATCH } from './watch.mjs';

const stateDir = (cfg) => path.join(cfg.root, '.claude', 'swarm');

/** Mark a stopped ticket to resume on the next run, from the branches its stop kept. */
function retry(cfg, [key, n, ...rest]) {
  const model = opt(rest, '--model');
  if (model && !MODELS.includes(model)) {
    throw new Error(`retry: --model must be one of ${MODELS.join(', ')}`);
  }
  const dir = stateDir(cfg);
  const f = path.join(dir, `${key}.json`);
  const s = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
  const T = s?.tickets[n];
  if (!T || !STOPPED.has(T.phase)) {
    throw new Error(`retry: #${n} in ${key} is not a stopped ticket`);
  }
  // A request file, not a state edit: a live runner would overwrite the edit. The runner applies it on load or at its next queue scan.
  writeFileSync(path.join(dir, `${key}.retry-${n}.json`), JSON.stringify({ model: model ?? null }));
  console.log(
    `#${n} will resume at round ${T.rounds + 1}${model ? ` from ${model} medium` : ''} on the next queue scan (a run in progress takes it within 2 min)`,
  );
}

function status(cfg, [key]) {
  const dir = stateDir(cfg);
  const files = existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith('.json') && !REQUEST_FILE.test(f) && (!key || f === `${key}.json`))
    : [];
  for (const f of files) {
    const s = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
    console.log(`${s.key} (base ${s.base})`);
    for (const [n, T] of Object.entries(s.tickets)) {
      console.log(
        `  #${n} ${T.phase} rounds=${T.rounds} failures=${T.failures} cost=$${(T.cost || 0).toFixed(2)}${T.reason ? ` (${T.reason})` : ''}`,
      );
    }
  }
}

function slots(cfg, [key, count]) {
  const k = Number(count);
  if (!key || !(k > 0)) {
    throw new Error('slots needs a run key and a number, like: slots p115 3');
  }
  // A request file, as for retry: the live runner takes it at its next queue scan.
  writeFileSync(path.join(stateDir(cfg), `${key}.slots.json`), JSON.stringify({ slots: k }));
  console.log(`${key}: ${k} slots from the next queue scan (within 2 min); a new run uses swarm.slots or --slots`);
}

async function usage(cfg) {
  const claude = findClaude(cfg);
  console.log(usageLine(await probeUsage(claude)));
}

async function watchRun(cfg, a) {
  if (!a[0]) {
    throw new Error('watch needs a run key, like p115');
  }
  await watch(cfg, a[0], { match: opt(a, '--match', WATCH_MATCH), min: Number(opt(a, '--min', '29')) });
}

function collect(cfg, a) {
  for (const line of gc(cfg, { dry: a.includes('--dry') })) {
    console.log(line);
  }
}

export const COMMANDS = {
  status,
  retry,
  slots,
  usage,
  watch: watchRun,
  gc: collect,
  deps: privateDeps,
};
