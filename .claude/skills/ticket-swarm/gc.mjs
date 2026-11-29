// Remove what closed tickets left behind.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { getIssue } from '../update-gh-board/board.mjs';
import { depsHash, depsMarker, removeWorktree } from './deps.mjs';
import { git, gitOk } from './proc.mjs';

/** Remove the worktrees and branches of closed tickets; keep those of open ones. `dry` only lists them. */
export function gc(cfg, { dry = false } = {}) {
  const { root } = cfg;
  const out = gcTickets(cfg, dry);
  const wipRefs = git(root, 'for-each-ref', '--format=%(refname)', 'refs/swarm/wip/');
  for (const ref of wipRefs.split(/\r?\n/u).filter(Boolean)) {
    const n = Number(/wip\/(?<n>\d+)-/u.exec(ref)?.groups?.n);
    if (n && getIssue(cfg, n).state !== 'OPEN') {
      if (!dry) {
        gitOk(root, 'update-ref', '-d', ref);
      }
      out.push(`${dry ? 'would remove' : 'removed'} ${ref}`);
    }
  }
  if (!dry) {
    gitOk(root, 'worktree', 'prune');
  }
  if (cfg.swarm?.shareDeps) {
    out.push(...gcDeps(cfg, dry));
  }
  return out;
}

function removeTicket(cfg, n, branches) {
  const { root } = cfg;
  const out = [];
  for (const role of ['coder', 'tester', 'merge']) {
    const p = path.join(root, '.claude', 'worktrees', `t${n}-${role}`);
    if (!removeWorktree(root, cfg.swarm?.shareDeps, p)) {
      out.push(`could not remove ${p} (in use)`);
    }
  }
  for (const br of branches.filter((b) => b === `ticket/${n}` || b.startsWith(`ticket/${n}-`))) {
    gitOk(root, 'branch', '-D', br);
  }
  out.push(`removed #${n} worktrees and branches`);
  return out;
}

function gcTickets(cfg, dry) {
  const { root } = cfg;
  const out = [];
  const branches = git(root, 'branch', '--format=%(refname:short)')
    .split(/\r?\n/u)
    .filter((b) => /^ticket\/\d+/u.test(b));
  const nums = [...new Set(branches.map((b) => Number(/^ticket\/(?<n>\d+)/u.exec(b).groups.n)))];
  for (const n of nums) {
    if (getIssue(cfg, n).state === 'OPEN') {
      out.push(`keep #${n} (open)`);
      continue;
    }
    out.push(...(dry ? [`would remove #${n} worktrees and branches`] : removeTicket(cfg, n, branches)));
  }
  return out;
}

/** The hashes of the shared installs the main checkout and the worktrees `names` use. */
function usedDeps(cfg, wtDir, names) {
  const keep = new Set([depsHash(cfg.swarm.shareDeps, cfg.root)]);
  for (const d of names.filter((x) => !x.startsWith('deps-'))) {
    try {
      const m = readFileSync(depsMarker(path.join(wtDir, d)), 'utf8').split(' ');
      if (m[0] === 'shared') {
        keep.add(m[1]);
      }
    } catch {
      // Not a worktree or no marker: it links nothing.
    }
  }
  return keep;
}

/** Remove shared installs no ticket worktree links to, except the one for the main checkout's key files. */
function gcDeps(cfg, dry) {
  const { root } = cfg;
  const wtDir = path.join(root, '.claude', 'worktrees');
  if (!existsSync(wtDir)) {
    return [];
  }
  const names = readdirSync(wtDir);
  const keep = usedDeps(cfg, wtDir, names);
  const out = [];
  for (const d of names.filter((x) => /^deps-[0-9a-f]+$/u.test(x))) {
    if (keep.has(d.slice(5)) || existsSync(path.join(wtDir, `${d}.lock`))) {
      continue;
    }
    const p = path.join(wtDir, d);
    if (dry) {
      out.push(`would remove shared deps ${d.slice(5)}`);
    } else {
      out.push(removeWorktree(root, null, p) ? `removed shared deps ${d.slice(5)}` : `could not remove ${p} (in use)`);
    }
  }
  if (!dry) {
    gitOk(root, 'worktree', 'prune');
  }
  return out;
}
