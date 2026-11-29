// The commands that start a run: run, catchup and ticket.
import { Swarm } from './loop.mjs';
import { opt } from './options.mjs';
import { checkPipelineFile } from './pipeline.mjs';
import { git, gitOk } from './proc.mjs';

/** The parent's base branch parent/<n>, made from `from` when missing. Never checked out. */
function parentBranch(root, parent, from) {
  const b = `parent/${parent}`;
  if (!gitOk(root, 'rev-parse', '--verify', `refs/heads/${b}`)) {
    git(root, 'branch', b, from);
  }
  return b;
}

function parentNumber(cmd, a) {
  const parent = Number(a[0]);
  if (!parent) {
    throw new Error(`${cmd} needs a parent issue number`);
  }
  return parent;
}

async function run({ cfg, current }, a) {
  const parent = parentNumber('run', a);
  checkPipelineFile(cfg.root);
  const s = new Swarm(
    cfg,
    `p${parent}`,
    opt(a, '--base') ?? parentBranch(cfg.root, parent, opt(a, '--from', current === '' ? 'HEAD' : current)),
  );
  if (a.includes('--slots')) {
    s.sw.slots = Number(opt(a, '--slots'));
  }
  s.emit(`START parent #${parent} base ${s.base} slots ${s.sw.slots}`);
  await s.holdRun(async () => s.loop({ parent }));
}

async function catchup({ cfg, current }, a) {
  const parent = parentNumber('catchup', a);
  const s = new Swarm(cfg, `p${parent}-catchup`, `parent/${parent}`);
  const tier = { model: opt(a, '--model', 'opus'), effort: opt(a, '--effort', 'high') };
  const from = opt(a, '--from', current === '' ? 'HEAD' : current);
  await s.holdRun(async () => {
    s.joinPeers([]);
    await s.catchUp(parent, from, { tier, note: opt(a, '--note', '') });
  });
}

async function ticket({ cfg, current }, a) {
  const base = opt(a, '--base', current);
  if (!base) {
    throw new Error('No base branch: pass --base');
  }
  const only = String(a[0]).split(',').map(Number).filter(Boolean);
  checkPipelineFile(cfg.root);
  const s = new Swarm(cfg, `t${only.join('-')}`, base);
  s.sw.slots = Math.max(s.sw.slots, only.length);
  s.emit(`START tickets ${only.map((n) => `#${n}`).join(' ')} base ${s.base}`);
  await s.holdRun(async () => s.loop({ only }));
}

export const STARTS = { run, catchup, ticket };
