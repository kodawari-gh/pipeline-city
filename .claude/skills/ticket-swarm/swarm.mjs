#!/usr/bin/env node
// Ticket swarm runner. Drives coder + tester -> round merge -> reviewer -> squash for tickets on a
// GitHub Projects board, escalating model and effort per reviewer FAIL. Prints one event line per stage.
// Config: <repo>/docs/agents/board.json (see update-gh-board). Run with no args for help.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import {
  existsSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdirSync,
  rmSync,
  readdirSync,
  statSync,
  lstatSync,
  symlinkSync,
  unlinkSync,
  rmdirSync,
  openSync,
  readSync,
  closeSync,
} from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  loadConfig,
  getIssue,
  setStatus,
  setCost,
  done,
  comment,
  sync,
  run,
  repoRoot,
} from '../update-gh-board/board.mjs';
import { parseStream, overLimit, usageLine, parseUsageText, usageText, hhmm, PROBE_ARGS } from './usage.mjs';
import { reviewParts, partTask, mergeReviews } from './review.mjs';

/**
 * @typedef {{ keys: string[], dirs: string[] }} ShareDeps
 * @typedef {{ slots: number, permissionMode: string, agentTimeoutMin: number, testFile: string, locked: string[],
 *   coAuthor: Record<string, string>, install?: string, shareDeps?: ShareDeps, log?: string, claudeBin?: string,
 *   checks?: string[], rerun?: string[], allow?: string[], gateFailsPerTier: number, reviewMaxLines: number,
 *   roleModels?: Record<string, string>, autoPause?: false | { atPercent: number } }} SwarmConfig
 */

/** A git or tool failure: the ticket stops, its worktrees stay for diagnosis, a rerun resumes it. */
class Critical extends Error {}
/**
 * The ticket cannot go on as written (`blocked`), every tier failed (`exhausted`), or an agent needs a
 * command the permission rules refuse (`permission`: worktrees stay, a rerun resumes it).
 */
class Stop extends Error {
  constructor(msg, kind) {
    super(msg);
    this.kind = kind;
  }
}

const HERE = dirname(fileURLToPath(import.meta.url));
const SELF = join(HERE, 'swarm.mjs');
const MODELS = ['haiku', 'sonnet', 'opus'];
const EFFORTS = ['medium', 'high', 'xhigh'];
/** Phases a rerun resumes: their worktrees are kept. */
const RESUMABLE = new Set(['running', 'critical', 'permission']);
/** Phases `retry` can resume: every stop. */
const STOPPED = new Set(['critical', 'permission', 'blocked', 'exhausted']);
/** Permission rules for every swarm agent; `swarm.allow` adds the repo's own commands. */
const AGENT_ALLOW = [
  'Bash(git status:*)',
  'Bash(git diff:*)',
  'Bash(git log:*)',
  'Bash(git show:*)',
  'Bash(git blame:*)',
  'Bash(git grep:*)',
  'Bash(git ls-files:*)',
  'Bash(git rev-parse:*)',
  'Bash(git merge-base:*)',
  'Bash(git add:*)',
  'Bash(git rm:*)',
  'Bash(git mv:*)',
  'Bash(git commit:*)',
  'Bash(git restore:*)',
  'Bash(git checkout --ours:*)',
  'Bash(git checkout --theirs:*)',
  'Bash(git merge --abort)',
  `Bash(node "${SELF}" lock:*)`,
  `Bash(node "${SELF}" deps)`,
];
const AGENT_DENY = [
  'Bash(git push:*)',
  'Bash(git rebase:*)',
  'Bash(git branch -D:*)',
  'Bash(git worktree:*)',
  'Bash(gh issue close:*)',
  'Bash(gh issue edit:*)',
  'Bash(gh issue comment:*)',
  'Bash(gh project:*)',
  'Bash(gh pr:*)',
];
const PERMISSION_FIELD = {
  type: 'string',
  description:
    'empty, or the exact command or tool you need that the permission rules refused, and why. Fill it only when no allowed way exists; the runner asks the user to allow it.',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toTimeString().slice(0, 5);

// ---------- ladder ----------

/** Tier for a ticket after `failures` reviewer FAILs, starting at the planned model. null = exhausted. */
export function tierAt(planned, failures) {
  const m = MODELS.indexOf(String(planned).toLowerCase());
  if (m < 0) {
    throw new Error(`Planned model "${planned}" is not swarmable`);
  }
  const i = m * EFFORTS.length + failures;
  if (i >= MODELS.length * EFFORTS.length) {
    return null;
  }
  return { model: MODELS[Math.floor(i / EFFORTS.length)], effort: EFFORTS[i % EFFORTS.length] };
}
export const tierName = (t) => `${t.model} ${t.effort}`;

/** Cut `s` to at most `max` chars at a word end: a cut word fails the spell gate on the log. */
export function clip(s, max) {
  if (s.length <= max) {
    return s;
  }
  const cut = s.slice(0, max + 1).replace(/\s+\S*$/u, '');
  return `${cut || s.slice(0, max)} ...`;
}

// ---------- process helpers ----------

/** Wait for every worker before a stop, so none is cut off mid-commit. */
async function settleWorkers(jobs, blockers) {
  const settled = await Promise.allSettled(jobs);
  const err = settled.find((r) => r.status === 'rejected');
  if (err) {
    throw err.reason;
  }
  if (blockers.length > 0) {
    throw new Stop(blockers.join(' | '), 'blocked');
  }
}

/** Live child processes. The runner kills them on exit, so no agent outlives it in a worktree. */
const live = new Set();
function killTree(p) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true });
  } else {
    p.kill('SIGKILL');
  }
}
process.on('exit', () => {
  for (const p of live) {
    killTree(p);
  }
});

function sh(cmd, args, { cwd, input, timeoutMs, shell = false } = {}) {
  return new Promise((res) => {
    const p = spawn(cmd, args, { cwd, shell, windowsHide: true });
    live.add(p);
    let out = '',
      err = '',
      timedOut = false;
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    const t = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          killTree(p);
        }, timeoutMs)
      : null;
    p.on('error', (e) => {
      err += String(e);
    });
    p.on('close', (code) => {
      live.delete(p);
      if (t) {
        clearTimeout(t);
      }
      res({ code: timedOut ? -1 : code, out, err, timedOut });
    });
    if (input != null) {
      p.stdin.end(input);
    } else {
      p.stdin.end();
    }
  });
}
/** The plan usage from `claude -p /usage` (no model call, no cost), or null when it gives none. */
async function probeUsage(claude) {
  const r = await sh(claude, PROBE_ARGS, { cwd: tmpdir(), timeoutMs: 120e3 });
  return parseUsageText(usageText(r.out));
}
const git = (cwd, ...args) => run('git', args, { cwd });
const gitOk = (cwd, ...args) => {
  try {
    git(cwd, ...args);
    return true;
  } catch {
    return false;
  }
};

// ---------- shared dependency helpers ----------

/** Short hash of the dependency key files in worktree `p`. */
function depsHash(share, p) {
  const h = createHash('sha256');
  for (const k of share.keys) {
    const f = join(p, k);
    h.update(`${k}\0`);
    if (existsSync(f)) {
      h.update(readFileSync(f));
    }
    h.update('\0');
  }
  return h.digest('hex').slice(0, 12);
}
const depsDir = (root, h) => join(root, '.claude', 'worktrees', `deps-${h}`);
/** Marker in the worktree's own git dir: `shared <hash>` or `private <hash>`. */
const depsMarker = (p) => join(git(p, 'rev-parse', '--absolute-git-dir'), 'swarm-deps');
function isLink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}
/** Remove a dir, or only the link when it is a symlink or junction (never its target). */
function removeDir(p) {
  if (isLink(p)) {
    try {
      unlinkSync(p);
    } catch {
      rmdirSync(p);
    }
  } else if (existsSync(p)) {
    rmSync(p, { recursive: true, force: true });
  }
}
/** Remove only the dependency links in worktree `p`, so no later recursive delete can reach the shared install. */
function unlinkDeps(share, p) {
  for (const d of share?.dirs ?? []) {
    if (isLink(join(p, d))) {
      removeDir(join(p, d));
    }
  }
}
/** Remove a worktree (dependency links first). False when it is still there, e.g. a process holds it open. */
function removeWorktree(root, share, p) {
  if (!existsSync(p)) {
    return true;
  }
  unlinkDeps(share, p);
  if (!gitOk(root, 'worktree', 'remove', '--force', p)) {
    try {
      rmSync(p, { recursive: true, force: true });
    } catch {
      // In use: the caller reports it and gc retries.
    }
  }
  return !existsSync(p);
}
/** Exclusive lock file; a lock older than 30 minutes is stale and taken over. */
async function takeLock(file) {
  for (;;) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return;
    } catch {
      try {
        if (Date.now() - statSync(file).mtimeMs > 30 * 60e3) {
          rmSync(file, { force: true });
        }
      } catch {
        // The holder released it between the two calls.
      }
      await sleep(2000);
    }
  }
}

function findClaude(cfg) {
  const cands = [process.env.CLAUDE_BIN, cfg.swarm?.claudeBin].filter(Boolean);
  try {
    cands.push(run(process.platform === 'win32' ? 'where' : 'which', ['claude']).split(/\r?\n/)[0]);
  } catch {}
  const ext = join(homedir(), '.vscode', 'extensions');
  if (existsSync(ext)) {
    const dirs = readdirSync(ext)
      .filter((d) => d.startsWith('anthropic.claude-code-'))
      .sort()
      .reverse();
    for (const d of dirs) {
      cands.push(join(ext, d, 'resources', 'native-binary', process.platform === 'win32' ? 'claude.exe' : 'claude'));
    }
  }
  cands.push(join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'));
  const hit = cands.find((c) => c && existsSync(c));
  if (!hit) {
    throw new Error('claude CLI not found. Set CLAUDE_BIN or swarm.claudeBin in board.json.');
  }
  return hit;
}

// ---------- agents ----------

const WORK_SCHEMA = {
  type: 'object',
  properties: {
    commit: { type: 'string', description: 'hash of your one commit this round, or empty' },
    summary: { type: 'string', description: 'one line: what changed, or what failed' },
    unmet: {
      type: 'array',
      items: { type: 'string' },
      description: 'per item not met: the item, why, the next action',
    },
    blocker: {
      type: 'string',
      description: 'empty, or what blocks the ticket and the decision or change that unblocks it',
    },
    permission: PERMISSION_FIELD,
  },
  required: ['commit', 'summary', 'unmet', 'blocker', 'permission'],
};
const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['PASS', 'FAIL'] },
    commands: { type: 'array', items: { type: 'string' }, description: 'per check: the command and pass or fail' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string', enum: ['coder', 'tester'], description: 'whose branch must fix it' },
          file: { type: 'string' },
          line: { type: 'integer' },
          problem: { type: 'string', description: 'what is wrong and the fix, at most 2 sentences' },
          acceptance: { type: 'string' },
          size: {
            type: 'string',
            enum: ['small', 'large'],
            description:
              'small: a local fix (a few lines, a moved test, a removed export); large: a design or behavior fix',
          },
        },
        required: ['role', 'file', 'problem', 'size'],
      },
    },
    permission: PERMISSION_FIELD,
  },
  required: ['verdict', 'commands', 'findings', 'permission'],
};
const MERGE_SCHEMA = {
  type: 'object',
  properties: {
    resolved: { type: 'boolean' },
    summary: { type: 'string', description: 'one line: what you settled, or the decision still needed' },
    permission: PERMISSION_FIELD,
  },
  required: ['resolved', 'summary', 'permission'],
};

/** Nobody reads an agent's text: the runner takes the structured result, and the tool calls show the work. */
const SILENT_RULE = `Output: write no text between or after tool calls. No plans, progress notes, explanations or recaps. Your only output is tool calls and the structured result. Keep each result field short and actionable.`;
/** The tools an agent gets. Every other tool schema, skill and MCP server only fills its context. */
const AGENT_TOOLS = 'Bash,Read,Edit,Write,Grep,Glob,Monitor,TaskStop';

/** Agent definitions read from the main checkout, so worktrees on older bases still get current rules. */
function agentsJson(root) {
  const defs = {};
  const dir = join(root, '.claude', 'agents');
  for (const f of readdirSync(dir).filter((f) => /^swarm-.*\.md$/.test(f))) {
    const txt = readFileSync(join(dir, f), 'utf8');
    const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    const desc = m?.[1].match(/^description:\s*(.*)$/m)?.[1] ?? f;
    const prompt = [(m?.[2] ?? txt).trim(), SILENT_RULE].join('\n\n');
    defs[f.replace(/\.md$/, '')] = { description: desc, prompt };
  }
  return JSON.stringify(defs);
}

/** The end of a gate's output, without a test runner's progress-dot lines: they push the failure out. */
function gateTail(out) {
  return out
    .split('\n')
    .filter((line) => !/^[·.x*-]{20,}\s*$/u.test(line))
    .join('\n')
    .trim()
    .slice(-2500);
}

// ---------- state ----------

class Swarm {
  constructor(cfg, key, base) {
    this.cfg = cfg;
    /** @type {string} */
    this.root = cfg.root;
    /** @type {SwarmConfig} */
    this.sw = {
      slots: 2,
      permissionMode: 'auto',
      agentTimeoutMin: 60,
      testFile: '(^|/)(test_[^/]+|[^/]+_test)\\.\\w+$|\\.(test|spec)\\.\\w+$',
      gateFailsPerTier: 2,
      reviewMaxLines: 4000,
      locked: [],
      coAuthor: {},
      ...cfg.swarm,
    };
    this.dir = join(this.root, '.claude', 'swarm');
    mkdirSync(this.dir, { recursive: true });
    this.key = key;
    this.statePath = join(this.dir, `${key}.json`);
    this.logPath = join(this.dir, `${key}.log`);
    this.state = existsSync(this.statePath)
      ? JSON.parse(readFileSync(this.statePath, 'utf8'))
      : { key, base, tickets: {} };
    if (base && this.state.base && base !== this.state.base) {
      throw new Error(`State ${this.statePath} uses base ${this.state.base}, not ${base}. Delete it to change base.`);
    }
    this.state.base ||= base;
    this.base = this.state.base;
    this.claude = findClaude(cfg);
    this.agentSettings = JSON.stringify({
      permissions: { allow: [...AGENT_ALLOW, ...(this.sw.allow ?? [])], deny: AGENT_DENY },
    });
    this.testRe = new RegExp(this.sw.testFile);
  }
  save() {
    writeFileSync(this.statePath, JSON.stringify(this.state, null, 2));
  }
  /** Apply the `retry` requests a CLI call left while this runner holds the state (it would overwrite a direct edit). */
  takeSlots() {
    const f = join(this.dir, `${this.key}.slots.json`);
    if (!existsSync(f)) {
      return;
    }
    const { slots } = JSON.parse(readFileSync(f, 'utf8'));
    rmSync(f);
    if (slots > 0 && slots !== this.sw.slots) {
      this.sw.slots = slots;
      this.emit(`slots now ${slots}`);
    }
  }
  takeRetries(running = new Map()) {
    const pre = `${this.key}.retry-`;
    for (const f of readdirSync(this.dir).filter((x) => x.startsWith(pre) && x.endsWith('.json'))) {
      const n = Number(f.slice(pre.length, -5));
      const T = this.state.tickets[n];
      if (running.has(n)) {
        continue;
      }
      if (T && STOPPED.has(T.phase)) {
        const req = readFileSync(join(this.dir, f), 'utf8');
        applyRetry(T, JSON.parse(req));
        this.save();
        this.emit(`#${n} retry taken: resumes at round ${T.rounds + 1}${T.restart ? ` from ${T.restart.model}` : ''}`);
      }
      rmSync(join(this.dir, f));
    }
  }
  emit(line) {
    const l = `${stamp()} ${line}`;
    console.log(l);
    appendFileSync(this.logPath, l + '\n');
  }
  t(n) {
    return (this.state.tickets[n] ||= { phase: 'new', failures: 0, rounds: 0, rows: [], findings: [] });
  }
  wt(n, role) {
    return join(this.root, '.claude', 'worktrees', `t${n}-${role}`);
  }
  br(n, role) {
    return role === 'merge' ? `ticket/${n}` : `ticket/${n}-${role}`;
  }
  coAuthor(model) {
    const name = this.sw.coAuthor[model] ?? `Claude ${model[0].toUpperCase()}${model.slice(1)}`;
    return `Co-Authored-By: ${name} <noreply@anthropic.com>`;
  }

  agentArgs(role, tier, schema) {
    const mcp = join(this.root, '.mcp.json'); // the repo's MCP servers only, not the user's
    return [
      '-p',
      '--agents',
      agentsJson(this.root), // read at each call: a rule fix reaches a live run
      '--agent',
      role,
      '--model',
      this.sw.roleModels?.[role.replace(/^swarm-/u, '')] ?? tier.model, // a pinned role skips the ladder's model
      '--effort',
      (role === 'swarm-coder' && process.env.SWARM_EFFORT) || tier.effort,
      '--output-format',
      'stream-json', // carries the plan usage (rate_limit_event) for the usage pause; the last line is the result
      '--verbose',
      '--json-schema',
      JSON.stringify(schema),
      '--permission-mode',
      this.sw.permissionMode,
      '--permission-prompts',
      'none',
      '--settings',
      this.agentSettings,
      '--tools',
      AGENT_TOOLS,
      '--disable-slash-commands',
      '--strict-mcp-config',
      ...(existsSync(mcp) ? ['--mcp-config', mcp] : []),
    ];
  }

  async agent(role, n, cwd, tier, prompt, schema) {
    const args = this.agentArgs(role, tier, schema);
    const limit = { who: `#${n} ${role}`, why: '', waits: 0 };
    let ask = prompt;
    let extra = 3; // timeouts that made a commit and so cost no attempt
    for (let attempt = 1; attempt <= 2; attempt++) {
      await this.usageGate();
      const head = git(cwd, 'rev-parse', 'HEAD');
      const r = await sh(this.claude, args, { cwd, input: ask, timeoutMs: this.sw.agentTimeoutMin * 60e3 });
      const { result: j, limit: usage } = parseStream(r.out);
      this.noteUsage(usage);
      const so = j?.structured_output;
      if (j?.total_cost_usd) {
        const T = this.t(n);
        T.cost = (T.cost || 0) + j.total_cost_usd;
        this.save();
      }
      if (r.code === 0 && so && !j.is_error) {
        this.reportDenials(n, role, j.permission_denials ?? []);
        if (so.permission) {
          throw new Stop(`${role} needs permission: ${so.permission}`, 'permission');
        }
        return so;
      }
      const why = r.timedOut
        ? 'timed out'
        : (j?.result || r.err || r.out).toString().trim().split(/\r?\n/).slice(-3).join(' | ').slice(0, 300);
      if (await this.limitWait(why, limit)) {
        attempt--;
        continue;
      }
      this.emit(`#${n} ${role} attempt ${attempt} failed: ${why}`);
      const progress = r.timedOut && git(cwd, 'rev-parse', 'HEAD') !== head;
      ask = prompt + this.retryNote(cwd, r, progress);
      if (progress && extra > 0) {
        extra--;
        attempt--;
      }
    }
    throw new Critical(`${role} agent failed twice`);
  }

  /** Keep the newest usage reading, from an agent stream or a `/usage` read. */
  noteUsage(info) {
    if (info) {
      this.usage = info;
      this.usageAt = Date.now();
    }
  }

  /**
   * A usage-limit error is no failure. When a fresh read shows the window, the usage gate pauses to its reset.
   * Else wait 10 min, at most 36 times per limit message (a new reset time starts a new count).
   */
  async limitWait(why, limit) {
    if (!/hit your .*limit/iu.test(why)) {
      return false;
    }
    if (await this.overUsage()) {
      this.emit(`${limit.who} usage limit hit: ${why}`);
      return true;
    }
    if (why !== limit.why) {
      limit.why = why;
      limit.waits = 0;
    }
    if (++limit.waits > 36) {
      return false;
    }
    this.emit(`${limit.who} usage limit hit, waiting 10 min: ${why}`);
    await sleep(600e3);
    return true;
  }

  /** Read the plan usage with `claude -p /usage`: no model call, no cost. Parallel callers share one read. */
  refreshUsage() {
    this.probing ||= this.readUsage();
    return this.probing;
  }

  async readUsage() {
    try {
      this.noteUsage(await probeUsage(this.claude));
    } finally {
      this.probing = null;
    }
  }

  /** `swarm.autoPause.atPercent` (default 95), or 0 when `swarm.autoPause` is false. */
  pauseAt() {
    return this.sw.autoPause === false ? 0 : (this.sw.autoPause?.atPercent ?? 95);
  }

  /** After a usage-limit error: true when a fresh read shows a window over the pause threshold. */
  async overUsage() {
    await this.refreshUsage();
    return Boolean(this.pauseAt() && overLimit(this.usage, this.pauseAt()));
  }

  /**
   * Before each agent start: when a usage window is at the pause threshold, start nothing until it resets.
   * Running agents finish their run. Usage comes free with each agent stream; a stale reading is read again.
   */
  async usageGate() {
    const at = this.pauseAt();
    if (!at) {
      return;
    }
    if (!this.usageAt || Date.now() - this.usageAt > 10 * 60e3) {
      await this.refreshUsage();
    }
    for (let over = overLimit(this.usage, at); over; over = overLimit(this.usage, at)) {
      this.pausing ||= this.pauseUntil(over);
      await this.pausing;
    }
  }

  /** One pause shared by every waiting agent: log, sleep to the reset, read usage again. */
  async pauseUntil(over) {
    try {
      this.emit(`PAUSED usage ${over.window} ${over.percent}% until ${hhmm(over.resetsAt)}: no agent starts`);
      await sleep(Math.max(0, over.resetsAt - Date.now()) + 60e3);
      await this.refreshUsage();
      this.emit(`RESUMED usage reset: ${usageLine(this.usage)}`);
    } finally {
      this.pausing = null;
    }
  }

  /** A timeout leaves the edits on disk: tell the next attempt to keep them instead of starting over. */
  retryNote(cwd, r, committed) {
    if (!r.timedOut || !(committed || git(cwd, 'status', '--porcelain'))) {
      return '';
    }
    return `\nYour previous attempt timed out after ${this.sw.agentTimeoutMin} min. Its work is still in this worktree: commits (git log) and uncommitted edits (git status). Keep it: check the edits, commit them first, then go on. Commit after each small step, so a timeout loses little.`;
  }

  /** Log each refused tool call with its command or path, so a missing allow rule is easy to see. */
  reportDenials(n, role, denials) {
    if (denials.length === 0) {
      return;
    }
    const what = denials
      .map((d) => `${d.tool_name}(${String(d.tool_input?.command ?? d.tool_input?.file_path ?? '').slice(0, 100)})`)
      .join(', ');
    this.emit(`#${n} ${role}: ${denials.length} permission denial(s): ${what}`);
  }

  /** Repo gates as a quoted list, or '' when `swarm.checks` is empty. */
  gatesList() {
    return (this.sw.checks ?? []).map((c) => `"${c}"`).join(', ');
  }

  facts(n, issue, role, tier, extra = '') {
    const lockLine = this.sw.locked.length
      ? `Shared-resource lock: run any command starting with ${this.sw.locked.map((c) => `"${c}"`).join(', ')} as: node "${SELF}" lock -- <command>\n`
      : '';
    const depsLine = this.sw.shareDeps
      ? `Dependencies: ${this.sw.shareDeps.dirs.join(', ')} link to an install other worktrees share. Never run "${this.sw.install}" or a package add/remove command there. To change dependencies, first run: node "${SELF}" deps (it makes a private install in your worktree).\n`
      : '';
    const gates = this.gatesList();
    const checksLine = gates
      ? `Repo gates the runner runs on the integration branch after the round merge: ${gates}. Do not run them yourself; run only the checks for what you touched.\n`
      : '';
    const at = role === 'reviewer' || role === 'merge' ? this.intRole(n) : role;
    return `Ticket #${n} in ${this.cfg.repo}: "${issue.title}". Its full text is below; do not fetch it again.
<ticket>
${(issue.body ?? '').trim()}
</ticket>
Your worktree (cwd): ${this.wt(n, at)}
Commands already run in this worktree. Run each one bare, with no "cd ... &&" prefix and no "&&" chain: allow rules match only a bare command, and a chained one is refused.
Commit hooks always run. When a hook fails, fix the cause (a hook that says to update a baseline means run that update) and commit again.
Your branch: ${this.br(n, at)}
Base branch: ${this.base}
Round ${this.t(n).rounds}, tier ${tierName(tier)}.
Co-author line for commits: ${this.coAuthor(tier.model)}
${lockLine}${depsLine}${role === 'reviewer' ? '' : checksLine}${extra}`;
  }

  // ---------- worktrees ----------

  /**
   * Worktree roles a ticket needs. `Tests: none` means no tester, and with one worker the coder's branch
   * is the integration branch: no merge worktree.
   */
  roles(n) {
    return this.t(n).noTests ? ['coder'] : ['coder', 'tester', 'merge'];
  }
  /** The role whose worktree and branch hold the integration branch. */
  intRole(n) {
    return this.t(n).noTests ? 'coder' : 'merge';
  }

  async ensureWorktrees(n) {
    const fresh = [];
    for (const role of this.roles(n)) {
      const p = this.wt(n, role),
        b = this.br(n, role);
      if (existsSync(join(p, '.git'))) {
        continue;
      }
      // A folder without .git is a leftover of a failed removal: git there would act on the main checkout.
      if (!removeWorktree(this.root, this.sw.shareDeps, p)) {
        throw new Critical(`${p} is a leftover folder in use`);
      }
      gitOk(this.root, 'worktree', 'prune');
      if (gitOk(this.root, 'rev-parse', '--verify', `refs/heads/${b}`)) {
        git(this.root, 'worktree', 'add', p, b);
        this.restoreWip(n, role, p);
      } else {
        git(this.root, 'worktree', 'add', p, '-b', b, this.base);
      }
      fresh.push(p);
    }
    if (!this.sw.install) {
      return;
    }
    if (this.sw.shareDeps) {
      for (const role of this.roles(n)) {
        await this.ensureDeps(n, this.wt(n, role));
      }
      return;
    }
    if (fresh.length) {
      this.emit(`#${n} install in ${fresh.length} worktree(s)`);
      const rs = await Promise.all(
        fresh.map((p) => sh(this.sw.install, [], { cwd: p, shell: true, timeoutMs: 20 * 60e3 })),
      );
      const bad = rs.findIndex((r) => r.code !== 0);
      if (bad >= 0) {
        throw new Critical(`install failed in ${fresh[bad]}: ${rs[bad].err.slice(-300)}`);
      }
    }
  }

  // ---------- shared dependencies (swarm.shareDeps: { keys, dirs }) ----------

  /**
   * Link the worktree's dependency dirs to one install per hash of its key files.
   * The install runs once in a detached worktree at `.claude/worktrees/deps-<hash>`.
   * A worktree that holds a private install (`swarm.mjs deps`) keeps it while its key files are unchanged.
   */
  async ensureDeps(n, p) {
    if (!existsSync(join(p, '.git'))) {
      throw new Critical(`${p} is not a worktree`);
    }
    const h = depsHash(this.sw.shareDeps, p);
    const mark = depsMarker(p);
    const now = existsSync(mark) ? readFileSync(mark, 'utf8') : '';
    if (now === `private ${h}`) {
      return;
    }
    const cache = depsDir(this.root, h);
    if (
      now === `shared ${h}` &&
      this.sw.shareDeps.dirs.every((d) => !existsSync(join(cache, d)) || isLink(join(p, d)))
    ) {
      return;
    }
    if (git(p, 'status', '--porcelain', '--', ...this.sw.shareDeps.keys)) {
      throw new Critical(`${p}: dependency key files have uncommitted changes`);
    }
    await this.depsCache(n, h, git(p, 'rev-parse', 'HEAD'));
    for (const d of this.sw.shareDeps.dirs) {
      const target = join(cache, d);
      if (!existsSync(target)) {
        continue;
      }
      removeDir(join(p, d));
      symlinkSync(target, join(p, d), 'junction');
    }
    writeFileSync(mark, `shared ${h}`);
  }

  /** Build the shared install for hash `h` from commit `rev`, once. Concurrent callers wait on the same build. */
  depsCache(n, h, rev) {
    this.depsJobs ??= new Map();
    const cache = depsDir(this.root, h);
    if (existsSync(join(cache, '.swarm-deps-ok'))) {
      return Promise.resolve();
    }
    if (!this.depsJobs.has(h)) {
      const job = (async () => {
        const lockFile = `${cache}.lock`;
        await takeLock(lockFile);
        try {
          if (existsSync(join(cache, '.swarm-deps-ok'))) {
            return;
          }
          if (!removeWorktree(this.root, null, cache)) {
            throw new Critical(`${cache} is incomplete and in use`);
          }
          gitOk(this.root, 'worktree', 'prune');
          git(this.root, 'worktree', 'add', '--detach', cache, rev);
          this.emit(`#${n} install shared deps ${h}`);
          const r = await sh(this.sw.install, [], { cwd: cache, shell: true, timeoutMs: 20 * 60e3 });
          if (r.code !== 0) {
            throw new Critical(`install failed in ${cache}: ${r.err.slice(-300)}`);
          }
          writeFileSync(join(cache, '.swarm-deps-ok'), rev);
        } finally {
          rmSync(lockFile, { force: true });
          this.depsJobs.delete(h);
        }
      })();
      this.depsJobs.set(h, job);
    }
    return this.depsJobs.get(h);
  }
  clean(p) {
    if (existsSync(join(p, '.git')) && gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) {
      gitOk(p, 'merge', '--abort');
    }
    git(p, 'reset', '--hard', 'HEAD');
  }
  removeWorktrees(n, { branches }) {
    for (const role of ['coder', 'tester', 'merge']) {
      const p = this.wt(n, role);
      if (!removeWorktree(this.root, this.sw.shareDeps, p)) {
        this.emit(`#${n} could not remove ${p} (in use); gc retries`);
      }
      if (branches) {
        gitOk(this.root, 'branch', '-D', this.br(n, role));
      }
    }
    gitOk(this.root, 'worktree', 'prune');
  }

  // ---------- round merge ----------

  async mergeBranch(n, tier, issue, ref, side) {
    const p = this.wt(n, this.intRole(n));
    if (gitOk(p, 'merge', '--no-ff', '--no-edit', ref)) {
      return;
    }
    if (!gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) {
      this.clean(p);
      throw new Critical(`merge of ${ref} did not start`);
    }
    const files = git(p, 'diff', '--name-only', '--diff-filter=U').split(/\r?\n/).filter(Boolean);
    let why = `stopped on conflicts in: ${files.join(', ')}`;
    // Role branches: coder wins source files, tester wins test files.
    if (side !== 'base' && files.every((f) => this.takeSide(p, f, side))) {
      try {
        git(p, 'commit', '--no-edit');
        return;
      } catch (error) {
        why = `was refused by the commit hook:\n${`${error.stdout ?? ''}${error.stderr ?? ''}`.slice(-1500)}`;
      }
    }
    // Base conflicts, a file the rule cannot settle, or a hook refusal: a merger agent settles it once, else stop.
    const into = this.br(n, this.intRole(n));
    const out = await this.agent(
      'swarm-merger',
      n,
      p,
      tier,
      this.facts(
        n,
        issue,
        'merge',
        tier,
        `Task: the merge of ${ref} into ${into} is in progress and ${why}
Finish it: keep the ticket's intent and the other side's changes, make the repo's commit hooks pass, stage the paths, and commit with git commit --no-edit. If you cannot, run git merge --abort and report resolved=false.`,
      ),
      MERGE_SCHEMA,
    );
    if (out.resolved && !gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) return;
    this.clean(p);
    throw new Critical(`merge of ${ref} ${why.split('\n')[0]}: ${out.summary}`);
  }

  // ---------- parent catch-up ----------

  /**
   * Merge `ref` into the base in a worktree of its own, then run the repo gates. A merger agent settles
   * conflicts. A rerun resumes in the kept worktree. The worktree is detached, so a live runner's squashes
   * keep landing on the base meanwhile; `landCatchUp` takes them in at the end.
   */
  async catchUp(parent, ref, { tier, note }) {
    const p = join(this.root, '.claude', 'worktrees', `p${parent}-catchup`);
    if (!existsSync(join(p, '.git'))) {
      gitOk(this.root, 'worktree', 'prune');
      git(this.root, 'worktree', 'add', '--detach', p, this.base);
    }
    if (this.sw.shareDeps) {
      await this.ensureDeps(parent, p);
    } else if (this.sw.install) {
      await sh(this.sw.install, [], { cwd: p, shell: true, timeoutMs: 20 * 60e3 });
    }
    this.emit(`#${parent} catch-up: merge ${ref} into ${this.base}`);
    if (!gitOk(p, 'merge', '--no-ff', '--no-edit', ref)) {
      await this.settleCatchUp({ parent, p, ref, tier, note });
    }
    const failed = await this.runChecks(parent, p);
    if (failed) {
      throw new Critical(`catch-up gate failed: ${failed.cmd}\n${failed.tail.slice(-800)}`);
    }
    await this.landCatchUp(parent, p, tier);
    removeWorktree(this.root, this.sw.shareDeps, p);
    gitOk(this.root, 'worktree', 'prune');
    this.emit(`#${parent} catch-up DONE: ${this.base} at ${git(this.root, 'rev-parse', '--short', this.base)}`);
  }

  /**
   * Move the base to the catch-up tip. Tickets that landed meanwhile are merged in first (a conflict goes
   * to the merger, as in the first merge) and the gates rerun; update-ref checks the old tip.
   */
  async landCatchUp(parent, p, tier) {
    for (let i = 0; i < 5; i++) {
      const cur = git(this.root, 'rev-parse', this.base);
      if (!gitOk(this.root, 'merge-base', '--is-ancestor', cur, 'HEAD')) {
        const ref = `the new ${this.base} commits (${cur.slice(0, 8)})`;
        this.emit(`#${parent} catch-up: merge ${ref}`);
        if (!gitOk(p, 'merge', '--no-edit', cur)) {
          await this.settleCatchUp({ parent, p, ref, tier, note: undefined });
        }
        const failed = await this.runChecks(parent, p);
        if (failed) {
          throw new Critical(`catch-up gate failed: ${failed.cmd}\n${failed.tail.slice(-800)}`);
        }
      }
      if (gitOk(this.root, 'update-ref', `refs/heads/${this.base}`, git(p, 'rev-parse', 'HEAD'), cur)) {
        return;
      }
    }
    throw new Critical(`catch-up: ${this.base} kept moving; rerun to land`);
  }

  async settleCatchUp({ parent, p, ref, tier, note }) {
    if (!gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) {
      throw new Critical(`catch-up merge of ${ref} did not start`);
    }
    const files = git(p, 'diff', '--name-only', '--diff-filter=U').split(/\r?\n/u).filter(Boolean);
    this.emit(`#${parent} catch-up conflicts: ${files.join(', ')}`);
    const issue = getIssue(this.cfg, parent);
    const prompt = `Parent #${parent} in ${this.cfg.repo}: "${issue.title}". Branch ${this.base} holds its finished children.
<parent>
${(issue.body ?? '').trim()}
</parent>
Your worktree (cwd): ${p}
Commands already run in this worktree. Run each one bare, with no "cd ... &&" prefix and no "&&" chain.
Commit hooks always run. When a hook fails, fix the cause (a hook that says to update a baseline means run that update) and commit again.
Co-author line for commits: ${this.coAuthor(tier.model)}
Task: the merge of ${ref} into ${this.base} stopped on conflicts in: ${files.join(', ')}.
Keep the parent's changes and every change ${ref} made: when ${this.base} moved or rewrote code that ${ref} edited, apply the ${ref} edit to the new code. Stage the paths, and commit with git commit --no-edit. If you cannot, run git merge --abort and report resolved=false.${
      note
        ? `
Guidance from the orchestrator: ${note}`
        : ''
    }`;
    const out = await this.agent('swarm-merger', parent, p, tier, prompt, MERGE_SCHEMA);
    if (!out.resolved || gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) {
      // An aborted first merge leaves nothing to resume. Keep the worktree when its HEAD holds a settled
      // merge that is not on the base yet (an aborted landing merge).
      if (
        !gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD') &&
        !git(p, 'status', '--porcelain') &&
        gitOk(this.root, 'merge-base', '--is-ancestor', git(p, 'rev-parse', 'HEAD'), this.base)
      ) {
        removeWorktree(this.root, this.sw.shareDeps, p);
        gitOk(this.root, 'worktree', 'prune');
      }
      throw new Critical(`catch-up merge of ${ref} not settled: ${out.summary}`);
    }
    this.emit(`#${parent} catch-up merger: ${out.summary.split(/\r?\n/u)[0].slice(0, 200)}`);
  }

  /** Settle one conflicted file by the role rule. False when git cannot. */
  takeSide(p, f, side) {
    const theirs = this.testRe.test(f) ? side === 'tester' : side === 'coder';
    if (!gitOk(p, 'checkout', theirs ? '--theirs' : '--ours', '--', f)) return false;
    git(p, 'add', '--', f);
    return true;
  }

  /** After a reset or merge: relink shared dependencies when the key files changed. */
  async relinkDeps(n, p) {
    if (this.sw.install && this.sw.shareDeps) {
      await this.ensureDeps(n, p);
    }
  }

  /** A repo gate failed: count a FAIL round and send the output to every worker, each for its own files. */
  gateFail(n, tier, failed) {
    const T = this.t(n);
    const workers = this.roles(n).filter((r) => r !== 'merge');
    T.rows.push(
      `| #${n} | ${T.rounds} | ${tierName(tier)} | FAIL | runner check failed: ${failed.cmd.replaceAll('|', '/')} |`,
    );
    // The merged source is the contract: only the tester adapts to a name or shape. Else both rename to match each other, and swap places each round.
    const side = {
      tester:
        'Fix test files only. The exported names and shapes of the merged source are final: make the tests use them. Never ask for a rename.',
      coder:
        'Fix source and docs only. Keep every exported name and shape the merged source has; add, never rename or remove. A test that disagrees on a name is the tester to fix.',
    };
    // Route by the files the output names: when every one is a test file, only the tester reruns.
    // Else the coder adapts its names to the tests' last ones while the tester adapts to the coder's, round after round.
    const wt = this.wt(n, this.intRole(n));
    const paths = (failed.tail.match(/[\w.-]+(?:[/\\][\w.-]+)+\.\w+/gu) ?? []).filter((f) => existsSync(join(wt, f)));
    const owners = new Set(paths.map((f) => (this.testRe.test(f.replaceAll('\\', '/')) ? 'tester' : 'coder')));
    const only = owners.size === 1 ? [...owners][0] : null;
    const to = only && workers.includes(only) ? [only] : workers;
    T.findings = to.map((role) => ({
      role,
      file: '(repo gate)',
      problem: `"${failed.cmd}" failed after the round merge. ${side[role] ?? ''} Output tail:\n${failed.tail}`,
    }));
    // A gate failure is mostly a coder/tester mismatch, not a weak model.
    softOrHardFail(T, true, this.sw.gateFailsPerTier);
    this.save();
  }

  /** Review the integration branch: a diff over `swarm.reviewMaxLines` gets one reviewer per part, 3 at a time. */
  async review({ n, issue, cwd, tier }) {
    const parts = reviewParts(
      git(cwd, 'diff', '--numstat', '--no-renames', `${this.base}...HEAD`),
      this.sw.reviewMaxLines,
    );
    const total = Math.max(parts.length, 1);
    if (total > 1) {
      this.emit(`#${n} review split into ${total} parts`);
    }
    const reviews = [];
    for (let i = 0; i < total; i += 3) {
      const batch = Array.from({ length: Math.min(3, total - i) }, async (_, k) => {
        const task = this.reviewTask(n) + partTask(parts, i + k);
        const prompt = this.facts(n, issue, 'reviewer', tier, task);
        return this.agent('swarm-reviewer', n, cwd, tier, prompt, REVIEW_SCHEMA);
      });
      // Every part ends before a failure stops the ticket: no reviewer outlives its worktree.
      const settled = await Promise.allSettled(batch);
      const bad = settled.find((r) => r.status === 'rejected');
      if (bad) {
        throw bad.reason;
      }
      reviews.push(...settled.map((r) => r.value));
    }
    return mergeReviews(reviews);
  }

  reviewTask(n) {
    const gates = this.gatesList();
    const ran = gates
      ? `The runner ran these repo gates on this HEAD and they passed; do not rerun them: ${gates}. Run only the ticket's other checks.\n`
      : '';
    const tag = this.t(n).noTests
      ? 'The ticket says Tests: none. Tag every finding coder.'
      : 'Tag each finding with the role whose branch must fix it: tester for test files, coder for everything else.';
    return `Review: git diff ${this.base}...HEAD in your worktree. Do not edit, stage or commit.\n${ran}${tag}\n`;
  }

  /** Run `swarm.checks` in worktree `p`, in order. Returns the first failure, or null when all pass. */
  async runChecks(n, p) {
    for (const cmd of this.sw.checks ?? []) {
      const shared = this.sw.locked.some((l) => cmd.startsWith(l));
      // `swarm.rerun` gates time out when parallel tickets load the machine: one ticket at a time runs them.
      const heavy = !shared && (this.sw.rerun ?? []).includes(cmd);
      let lockName = heavy ? 'gates' : '';
      if (shared) {
        lockName = 'browser';
      }
      const line = lockName ? `node "${SELF}" lock --name ${lockName} -- ${cmd}` : cmd;
      const t0 = Date.now();
      const opts = { cwd: p, shell: true, timeoutMs: this.sw.agentTimeoutMin * 60e3 };
      let r = await sh(line, [], opts);
      if (r.code !== 0 && heavy) {
        // Agents still load the machine: rerun once before a round is spent.
        this.emit(`#${n} check failed, rerun: ${cmd}`);
        r = await sh(line, [], opts);
      }
      const secs = Math.round((Date.now() - t0) / 1000);
      if (r.code !== 0) {
        this.emit(`#${n} check failed (${secs}s): ${cmd}`);
        return { cmd, tail: gateTail(`${r.out}${r.err}`) };
      }
      this.emit(`#${n} check ok (${secs}s): ${cmd}`);
    }
    return null;
  }

  /** Put the work saveWip kept back into a re-made worktree, uncommitted, so a resumed agent goes on from it. */
  restoreWip(n, role, p) {
    const ref = `refs/swarm/wip/${n}-${role}`;
    if (!gitOk(this.root, 'rev-parse', '--verify', ref)) {
      return;
    }
    // Only when the wip sits on the branch tip: a moved branch makes the old diff unsafe to replay.
    if (git(this.root, 'rev-parse', `${ref}^`) !== git(p, 'rev-parse', 'HEAD')) {
      this.emit(`#${n} kept ${ref}: branch moved since it was saved`);
      return;
    }
    git(p, 'read-tree', '-m', '-u', ref);
    git(p, 'reset', '-q');
    git(this.root, 'update-ref', '-d', ref);
    this.emit(`#${n} restored uncommitted ${role} work from ${ref}`);
  }

  /**
   * Keep each worktree's uncommitted work as a commit under refs/swarm/wip/<n>-<role> before a stop drops it.
   * Uses a private index and commit-tree: no hooks run and the worktree and branch stay as they are.
   */
  saveWip(n) {
    const kept = [];
    for (const role of ['coder', 'tester', 'merge']) {
      const p = this.wt(n, role);
      if (!existsSync(join(p, '.git')) || !git(p, 'status', '--porcelain')) {
        continue;
      }
      const env = { ...process.env, GIT_INDEX_FILE: join(this.dir, `wip-${n}-${role}.index`) };
      try {
        run('git', ['read-tree', 'HEAD'], { cwd: p, env });
        run('git', ['add', '-A'], { cwd: p, env });
        const tree = run('git', ['write-tree'], { cwd: p, env });
        const sha = run('git', ['commit-tree', tree, '-p', 'HEAD', '-m', `swarm wip #${n} ${role}`], { cwd: p, env });
        const ref = `refs/swarm/wip/${n}-${role}`;
        git(this.root, 'update-ref', ref, sha);
        kept.push(ref);
      } catch (error) {
        this.emit(
          `#${n} could not save uncommitted ${role} work: ${String(error.stderr || error.message).slice(0, 200)}`,
        );
      } finally {
        rmSync(env.GIT_INDEX_FILE, { force: true });
      }
    }
    return kept;
  }

  /**
   * Prepare a role worktree for a round: drop leftovers and, from round 2, move it to `tip`.
   * After a cut-off run (`T.cut`), uncommitted work stays for the agent when `tip` fast-forwards over it.
   * Returns the prompt note about the work that stays.
   */
  prepare(n, p, tip) {
    const T = this.t(n);
    const keep =
      T.cut &&
      !gitOk(p, 'rev-parse', '-q', '--verify', 'MERGE_HEAD') &&
      Boolean(git(p, 'status', '--porcelain')) &&
      (T.rounds === 1 || gitOk(p, 'merge', '--ff-only', tip));
    if (keep) {
      return 'An earlier run was cut off. Its uncommitted work is in your worktree: check it, finish it, and commit after each few files.\n';
    }
    this.clean(p);
    if (T.rounds > 1) {
      git(p, 'reset', '--hard', tip);
    }
    return '';
  }

  /**
   * Open a ticket's integration worktree. Returns true when the round resumes at the merge.
   * After a cut-off run it saves uncommitted work first; with one worker that worktree is the coder's,
   * so `prepare` decides what happens to the work.
   */
  reopen(n, workers) {
    const T = this.t(n);
    const int = this.intRole(n);
    const merge = this.wt(n, int);
    if (T.cut) {
      this.saveWip(n);
    }
    // Resume after an interrupted round merge: review the role commits already made before any agent reruns.
    // A review cut off by a stop resumes at the review: the same merge, no new round.
    const pending = T.rounds > 0 && this.resumesAtMerge(n, merge, workers);
    if (pending || !T.cut || int === 'merge') {
      this.clean(merge);
    }
    return pending;
  }

  // ---------- one ticket ----------

  /**
   * True when a stop cut a round after its workers finished: a role commit is not merged yet, or the merge
   * stopped in the gates (`gateHead`) or in the review (`reviewHead`). The round then resumes at the merge.
   */
  /**
   * True when the last round passed review and a stop then cut the landing (a failed log commit or squash).
   * No role work came after the PASS, so the ticket lands with no new round.
   */
  passedBeforeStop(n, merge, workers) {
    const T = this.t(n);
    return (
      T.cut &&
      /\| PASS \|/u.test(T.rows.at(-1) ?? '') &&
      workers.every((r) => gitOk(merge, 'merge-base', '--is-ancestor', this.br(n, r), 'HEAD'))
    );
  }

  resumesAtMerge(n, merge, workers) {
    const head = git(merge, 'rev-parse', 'HEAD');
    const t = this.t(n);
    return (
      t.reviewHead === head ||
      t.gateHead === head ||
      workers.some((r) => !gitOk(merge, 'merge-base', '--is-ancestor', this.br(n, r), 'HEAD'))
    );
  }

  async runTicket(n) {
    const T = this.t(n);
    const issue = getIssue(this.cfg, n);
    const planned = issue.item?.planned;
    T.cut = T.phase === 'resume';
    T.phase = 'running';
    T.noTests = /^Tests:\s*none\b/imu.test(issue.body ?? '');
    this.save();
    setStatus(this.cfg, n, 'In progress');
    await this.ensureWorktrees(n);
    const workers = this.roles(n).filter((r) => r !== 'merge');
    if (T.noTests) {
      this.emit(`#${n} Tests: none, no tester`);
    }
    const routed = (findings) => {
      const r = [...new Set(findings.map((f) => (T.noTests ? 'coder' : f.role)))];
      return r.length ? r : workers;
    };
    let relaunch = T.findings.length ? routed(T.findings) : workers;
    const int = this.intRole(n);
    const merge = this.wt(n, int);
    if (this.passedBeforeStop(n, merge, workers)) {
      this.emit(`#${n} passed review before the stop: landing`);
      return this.land(n, issue, ladderTier(T, planned));
    }
    let pending = this.reopen(n, workers);
    for (;;) {
      const tier = ladderTier(T, planned);
      if (!tier) {
        throw new Stop('ladder exhausted', 'exhausted');
      }
      if (pending) {
        this.emit(`#${n} round ${T.rounds} resumes at the round merge`);
        relaunch = [];
      } else {
        T.rounds++;
        this.save();
        this.emit(`#${n} round ${T.rounds} ${tierName(tier)}: ${relaunch.join(' + ')}`);
      }
      pending = false;
      const findingsText = T.findings.length
        ? `Reviewer findings to fix on your branch:\n${T.findings
            .filter((f) => T.noTests || relaunch.includes(f.role))
            .map(
              (f, i) =>
                `${i + 1}. ${f.file}${f.line ? ':' + f.line : ''} ${f.problem}${f.acceptance ? ` (acceptance: ${f.acceptance})` : ''}${f.repeat ? ' [REPEATED: add a test that proves the fix]' : ''}`,
            )
            .join('\n')}\n`
        : '';
      const tip = git(merge, 'rev-parse', 'HEAD');
      const blockers = [];
      const jobs = relaunch.map(async (role) => {
        const p = this.wt(n, role);
        const keptText = this.prepare(n, p, tip);
        await this.relinkDeps(n, p);
        const out = await this.agent(
          `swarm-${role}`,
          n,
          p,
          tier,
          this.facts(n, issue, role, tier, keptText + findingsText),
          WORK_SCHEMA,
        );
        if (out.blocker && role === 'tester') {
          // A failing test is the coder's work, not a stop: the reviewer sends it back as a finding.
          this.emit(`#${n} tester note: ${out.blocker.slice(0, 200)}`);
        } else if (out.blocker) {
          blockers.push(`${role} blocker: ${out.blocker}`);
          return;
        }
        const dirty = git(p, 'status', '--porcelain', '--untracked-files=no');
        this.emit(
          `#${n} ${role} ${git(p, 'rev-parse', '--short', 'HEAD')}: ${out.summary.split(/\r?\n/)[0].slice(0, 160)}${out.unmet.length ? ` | unmet: ${out.unmet.length}` : ''}${dirty ? ' | WARNING: uncommitted changes dropped' : ''}`,
        );
      });
      await settleWorkers(jobs, blockers);
      T.cut = false;

      // Round merge: base first (keeps the review honest), then coder, then tester.
      this.clean(merge);
      await this.mergeBranch(n, tier, issue, this.base, 'base');
      // Merge every role branch the integration branch does not hold yet (covers commits from an earlier, interrupted run).
      for (const role of workers.filter((r) => r !== int)) {
        if (!gitOk(merge, 'merge-base', '--is-ancestor', this.br(n, role), 'HEAD')) {
          await this.mergeBranch(n, tier, issue, this.br(n, role), role);
        }
      }
      await this.relinkDeps(n, merge);

      // Repo gates run here, by the runner: a failure goes back to the workers without a reviewer run.
      T.gateHead = git(merge, 'rev-parse', 'HEAD');
      this.save();
      const failed = await this.runChecks(n, merge);
      delete T.gateHead;
      if (failed) {
        this.gateFail(n, tier, failed);
        relaunch = routed(T.findings);
        continue;
      }

      const head = git(merge, 'rev-parse', 'HEAD');
      T.reviewHead = head;
      this.save();
      setStatus(this.cfg, n, 'In review');
      const rv = await this.review({ n, issue, cwd: merge, tier });
      delete T.reviewHead;
      if (git(merge, 'rev-parse', 'HEAD') !== head || git(merge, 'status', '--porcelain', '--untracked-files=no')) {
        this.emit(`#${n} reviewer changed the worktree; reset`);
        git(merge, 'reset', '--hard', head);
      }
      const note =
        rv.verdict === 'PASS'
          ? clip(rv.commands.join('; '), 200)
          : clip(rv.findings.map((f) => `${f.file}: ${f.problem}`).join('; '), 300);
      T.rows.push(
        `| #${n} | ${T.rounds} | ${tierName(tier)} | ${rv.verdict} | ${note.replace(/\|/g, '/').replace(/\r?\n/g, ' ')} |`,
      );
      this.emit(`#${n} reviewer ${rv.verdict}${rv.verdict === 'FAIL' ? `: ${rv.findings.length} finding(s)` : ''}`);
      if (rv.verdict === 'PASS') {
        T.commands = [...(this.sw.checks ?? []).map((c) => `${c}: ok (runner)`), ...rv.commands];
        this.save();
        return this.land(n, issue, tier);
      }
      setStatus(this.cfg, n, 'In progress');
      const prev = new Set(T.findings.map((f) => `${f.file}|${f.problem}`));
      T.findings = rv.findings.map((f) => ({ ...f, repeat: prev.has(`${f.file}|${f.problem}`) }));
      // Small, new findings need no stronger model: they count as a soft failure, like a gate failure.
      softOrHardFail(
        T,
        T.findings.every((f) => f.size === 'small' && !f.repeat),
        this.sw.gateFailsPerTier,
      );
      this.save();
      relaunch = routed(T.findings);
    }
  }

  async land(n, issue, tier) {
    const T = this.t(n);
    setStatus(this.cfg, n, 'In review');
    const merge = this.wt(n, this.intRole(n));
    await this.mergeBranch(n, tier, issue, this.base, 'base');
    // Swarm log rows land with the squash.
    if (this.sw.log) {
      const lp = join(merge, this.sw.log);
      // A rerun after a failed log commit starts from the committed log, so rows do not repeat.
      spawnSync('git', ['checkout', 'HEAD', '--', this.sw.log], { cwd: merge, windowsHide: true });
      if (!existsSync(lp)) {
        mkdirSync(dirname(lp), { recursive: true });
        writeFileSync(
          lp,
          '# Swarm log\n\n| Ticket | Round | Tier | Result | Notes |\n| --- | --- | --- | --- | --- |\n',
        );
      }
      appendFileSync(lp, T.rows.join('\n') + '\n');
      git(merge, 'add', '--', this.sw.log);
      git(merge, 'commit', '-m', `Swarm log for #${n}`);
    }
    const subject = `#${n} ${issue.title}`.slice(0, 72);
    const msg = `${subject}\n\nSwarm: ${T.rounds} round(s), final tier ${tierName(tier)}.\n\n${this.coAuthor(tier.model)}`;
    const sha = await this.squash(n, msg);
    this.emit(`#${n} squashed as ${sha.slice(0, 8)} on ${this.base}`);
    const cost = T.cost || 0;
    done(
      this.cfg,
      n,
      T.rounds,
      `Squashed as ${sha} on \`${this.base}\` after ${T.rounds} round(s), API cost $${cost.toFixed(2)}.\n\nReviewer checks:\n${(T.commands || []).map((c) => `- ${c}`).join('\n')}`,
      cost,
    );
    this.removeWorktrees(n, { branches: true });
    T.phase = 'done';
    T.commit = sha;
    this.save();
    this.emit(`#${n} DONE rounds=${T.rounds} cost=$${cost.toFixed(2)}`);
  }

  /** Squash ticket/<n> onto base as one commit, without touching unrelated staged work. */
  async squash(n, msg) {
    const ref = this.br(n, this.intRole(n));
    const wl = git(this.root, 'worktree', 'list', '--porcelain');
    const block = wl.split(/\r?\n\r?\n/).find((b) => b.includes(`branch refs/heads/${this.base}`));
    const msgFile = join(this.dir, `msg-${n}.txt`);
    writeFileSync(msgFile, msg);
    if (!block) {
      const tree = git(this.root, 'rev-parse', `${ref}^{tree}`);
      const old = git(this.root, 'rev-parse', this.base);
      const sha = git(this.root, 'commit-tree', tree, '-p', old, '-F', msgFile);
      git(this.root, 'update-ref', `refs/heads/${this.base}`, sha, old);
      return sha;
    }
    const [, p] = block.match(/^worktree (.*)$/m);
    for (let i = 0; i < 30 && !gitOk(p, 'diff', '--cached', '--quiet'); i++) {
      if (i === 0) {
        this.emit(`#${n} waiting: ${p} has staged changes from another session`);
      }
      await sleep(10e3);
    }
    if (!gitOk(p, 'diff', '--cached', '--quiet')) {
      throw new Critical(`${p} index busy; squash not done`);
    }
    try {
      git(p, 'merge', '--squash', ref);
    } catch (error) {
      gitOk(p, 'reset', '--merge');
      throw new Critical(`merge --squash refused in ${p}: ${String(error.stderr || error.message).slice(0, 300)}`);
    }
    try {
      // The subject starts with "#<n>": the default cleanup would drop it as a comment line.
      git(p, 'commit', '--cleanup=whitespace', '-F', msgFile);
    } catch (error) {
      // Leave the checkout as it was: unstage the squash and restore the files.
      gitOk(p, 'reset', '--merge');
      throw new Critical(`squash commit refused in ${p}: ${`${error.stdout ?? ''}${error.stderr ?? ''}`.slice(-300)}`);
    }
    return git(p, 'rev-parse', 'HEAD');
  }

  async stop(n, err) {
    const T = this.t(n);
    T.phase = err instanceof Stop ? err.kind : 'critical';
    T.reason = err.message;
    this.save();
    this.emit(
      T.phase === 'permission'
        ? `#${n} NEED permission: ${err.message} (add a rule to swarm.allow in board.json, then rerun)`
        : `#${n} STOP ${T.phase}: ${err.message}`,
    );
    const wip = this.saveWip(n);
    if (wip.length > 0) {
      this.emit(`#${n} uncommitted work saved: ${wip.join(', ')}`);
    }
    try {
      setStatus(this.cfg, n, 'Backlog');
      if (T.cost) {
        setCost(this.cfg, n, T.cost);
      }
      const open = T.findings
        .map((f, i) => `${i + 1}. [${f.role}] ${f.file}${f.line ? ':' + f.line : ''} ${f.problem}`)
        .join('\n');
      comment(
        this.cfg,
        n,
        `Swarm stopped (${T.phase}): ${err.message}\n\nRounds: ${T.rounds}. Work kept on branch \`${this.br(n, this.intRole(n))}\`.${wip.length > 0 ? ` Uncommitted work: ${wip.map((r) => `\`${r}\``).join(', ')} (see it with \`git show --stat <ref>\`).` : ''}\n\n${open ? `Open findings:\n${open}\n\n` : ''}| Ticket | Round | Tier | Result | Notes |\n| --- | --- | --- | --- | --- |\n${T.rows.join('\n')}`,
      );
    } catch (error) {
      this.emit(`#${n} board/comment write failed: ${error.message}`);
    }
    if (!RESUMABLE.has(T.phase)) {
      this.removeWorktrees(n, { branches: false });
    }
  }

  // ---------- loop ----------

  async loop({ parent, only }) {
    const running = new Map();
    const warned = new Set();
    for (const [n, T] of Object.entries(this.state.tickets)) {
      // A critical or permission stop keeps its worktrees; a rerun resumes it once the cause is fixed.
      if (RESUMABLE.has(T.phase)) {
        T.phase = 'resume';
        delete T.reason;
        this.emit(`#${n} resuming at round ${T.rounds + 1}`);
      }
    }
    this.save();
    const start = (n) => {
      const p = this.runTicket(n)
        .catch((e) => this.stop(n, e))
        .finally(() => running.delete(n));
      running.set(n, p);
    };
    for (;;) {
      this.takeRetries(running);
      this.takeSlots();
      let ready = [];
      if (parent) {
        const r = sync(this.cfg, parent);
        for (const m of r.moves) {
          this.emit(`board ${m}`);
        }
        ({ ready } = r);
      }
      if (only) {
        ready = only.filter((n) => getIssue(this.cfg, n).state === 'OPEN');
      }
      const resume = Object.entries(this.state.tickets)
        .filter(([, T]) => T.phase === 'resume')
        .map(([n]) => Number(n));
      const queue = [...new Set([...resume, ...ready])].filter((n) => {
        if (running.has(n)) {
          return false;
        }
        const T = this.state.tickets[n];
        if (T && !['new', 'resume'].includes(T.phase)) {
          return false;
        }
        const issue = getIssue(this.cfg, n);
        if (issue.state !== 'OPEN') {
          if (T) {
            T.phase = 'closed';
            this.save();
            this.emit(`#${n} closed outside the swarm; not run`);
          }
          return false;
        }
        // A resumed or retried ticket waits for its open blockers too, like a ready one.
        if (issue.openBlockers?.length) {
          return false;
        }
        const planned = issue.item?.planned;
        if (!planned || !MODELS.includes(planned.toLowerCase())) {
          if (!warned.has(n)) {
            warned.add(n);
            this.emit(`#${n} NEED planned model (board.mjs planned ${n} <Haiku|Sonnet|Opus>)`);
          }
          return false;
        }
        return true;
      });
      while (running.size < this.sw.slots && queue.length) {
        start(queue.shift());
      }
      if (!running.size) {
        break;
      }
      await Promise.race([...running.values(), sleep(120e3)]);
    }
    const ts = Object.entries(this.state.tickets);
    this.emit(
      `FINISHED: ${ts.map(([n, T]) => `#${n} ${T.phase}${T.phase === 'done' ? ` ${T.commit?.slice(0, 8)} r${T.rounds}` : ''}`).join(', ') || 'nothing to run'}`,
    );
    if (warned.size) {
      this.emit(`waiting on planned model: ${[...warned].map((n) => '#' + n).join(' ')}`);
    }
    for (const line of gc(this.cfg)) {
      this.emit(`gc: ${line}`);
    }
  }
}

/** Remove the worktrees and branches of closed tickets; keep those of open ones. */
function gc(cfg) {
  const { root } = cfg;
  const out = [];
  const branches = git(root, 'branch', '--format=%(refname:short)')
    .split(/\r?\n/)
    .filter((b) => /^ticket\/\d+/.test(b));
  const nums = [...new Set(branches.map((b) => Number(b.match(/^ticket\/(\d+)/)[1])))];
  for (const n of nums) {
    if (getIssue(cfg, n).state === 'OPEN') {
      out.push(`keep #${n} (open)`);
      continue;
    }
    for (const role of ['coder', 'tester', 'merge']) {
      const p = join(root, '.claude', 'worktrees', `t${n}-${role}`);
      if (!removeWorktree(root, cfg.swarm?.shareDeps, p)) {
        out.push(`could not remove ${p} (in use)`);
      }
    }
    for (const br of branches.filter((b) => b === `ticket/${n}` || b.startsWith(`ticket/${n}-`))) {
      gitOk(root, 'branch', '-D', br);
    }
    out.push(`removed #${n} worktrees and branches`);
  }
  const wipRefs = git(root, 'for-each-ref', '--format=%(refname)', 'refs/swarm/wip/');
  for (const ref of wipRefs.split(/\r?\n/u).filter(Boolean)) {
    const n = Number(/wip\/(?<n>\d+)-/u.exec(ref)?.groups?.n);
    if (n && getIssue(cfg, n).state !== 'OPEN') {
      gitOk(root, 'update-ref', '-d', ref);
      out.push(`removed ${ref}`);
    }
  }
  gitOk(root, 'worktree', 'prune');
  if (cfg.swarm?.shareDeps) {
    out.push(...gcDeps(cfg));
  }
  return out;
}

/** Remove shared installs no ticket worktree links to, except the one for the main checkout's key files. */
function gcDeps(cfg) {
  const { root } = cfg;
  const wtDir = join(root, '.claude', 'worktrees');
  if (!existsSync(wtDir)) {
    return [];
  }
  const keep = new Set([depsHash(cfg.swarm.shareDeps, root)]);
  const names = readdirSync(wtDir);
  for (const d of names.filter((x) => !x.startsWith('deps-'))) {
    try {
      const m = readFileSync(depsMarker(join(wtDir, d)), 'utf8').split(' ');
      if (m[0] === 'shared') {
        keep.add(m[1]);
      }
    } catch {
      // Not a worktree or no marker: it links nothing.
    }
  }
  const out = [];
  for (const d of names.filter((x) => /^deps-[0-9a-f]+$/u.test(x))) {
    if (keep.has(d.slice(5)) || existsSync(join(wtDir, `${d}.lock`))) {
      continue;
    }
    const p = join(wtDir, d);
    out.push(removeWorktree(root, null, p) ? `removed shared deps ${d.slice(5)}` : `could not remove ${p} (in use)`);
  }
  gitOk(root, 'worktree', 'prune');
  return out;
}

/** `swarm.mjs deps`: replace the dependency links in the current worktree with a private install. */
async function privateDeps(cfg) {
  const share = cfg.swarm?.shareDeps;
  if (!share || !cfg.swarm.install) {
    return console.log('shareDeps is off: run the install command yourself.');
  }
  const p = resolve(git(process.cwd(), 'rev-parse', '--show-toplevel'));
  if (p === resolve(cfg.root)) {
    throw new Error('deps runs only in a swarm worktree');
  }
  unlinkDeps(share, p);
  const r = await sh(cfg.swarm.install, [], { cwd: p, shell: true, timeoutMs: 20 * 60e3 });
  process.stdout.write(r.out.slice(-2000));
  if (r.code !== 0) {
    throw new Error(`install failed: ${r.err.slice(-500)}`);
  }
  writeFileSync(depsMarker(p), `private ${depsHash(share, p)}`);
  console.log('private install done');
}

/** The parent's base branch parent/<n>, made from `from` when missing. Never checked out. */
function parentBranch(root, parent, from) {
  const b = `parent/${parent}`;
  if (!gitOk(root, 'rev-parse', '--verify', `refs/heads/${b}`)) {
    git(root, 'branch', b, from);
  }
  return b;
}
// ---------- lock ----------

/**
 * Join argv into one shell line and quote each word that holds a space or a shell character,
 * so `--click "a|b"` stays one argument and the shell never sees the `|` as a pipe.
 */
export function shellJoin(args, platform = process.platform) {
  if (args.length === 1) {
    return args[0];
  }
  return args
    .map((a) => {
      if (a !== '' && !/[\s"'`$&|<>^%()!;*?\\]/u.test(a)) {
        return a;
      }
      return platform === 'win32'
        ? `"${a.replaceAll('"', String.raw`\"`)}"`
        : `'${a.replaceAll("'", String.raw`'\''`)}'`;
    })
    .join(' ');
}

async function lock(name, cmd) {
  const common = resolve(run('git', ['rev-parse', '--git-common-dir']));
  const dir = join(tmpdir(), `swarm-${createHash('sha1').update(common).digest('hex').slice(0, 10)}-${name}.lock`);
  const staleMs = 30 * 60e3;
  for (let waited = 0; ; waited++) {
    try {
      mkdirSync(dir);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') {
        throw error;
      }
      let dead = false;
      try {
        const o = JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8'));
        try {
          process.kill(o.pid, 0);
        } catch {
          dead = true;
        }
        if (Date.now() - o.t > staleMs) {
          dead = true;
        }
      } catch {
        dead = Date.now() - statSync(dir).mtimeMs > 60e3;
      }
      if (dead) {
        rmSync(dir, { recursive: true, force: true });
        continue;
      }
      if (waited % 30 === 0) {
        console.error(`[lock ${name}] waiting...`);
      }
      await sleep(2000);
    }
  }
  writeFileSync(join(dir, 'owner.json'), JSON.stringify({ pid: process.pid, t: Date.now(), cmd }));
  const release = () => rmSync(dir, { recursive: true, force: true });
  process.on('SIGINT', () => {
    release();
    process.exit(130);
  });
  const code = await new Promise((res) => spawn(cmd, { shell: true, stdio: 'inherit' }).on('close', res));
  release();
  process.exit(code ?? 1);
}

// ---------- CLI ----------

const HELP = `swarm.mjs: ticket swarm runner (config docs/agents/board.json)
  run <parent> [--base <branch>] [--from <ref>] [--slots <k>]   swarm every ready child until none is left
  ticket <n>[,<n>...] [--base <branch>]          swarm the named tickets only
  catchup <parent> [--from <ref>] [--model <m>] [--effort <e>] [--note <text>]   merge <ref> (default: current branch) into parent/<parent>; a merger agent settles conflicts (--note: design guidance for it); then the gates
  status [<key>]                                 phase, rounds and tier of each ticket in a run
  retry <key> <n>                                [--model <m>]  resume a stopped ticket from its kept branches (--model: restart the ladder at <m>; else exhausted: one more top-tier round)
  slots <key> <k>                                run k tickets at once in a live run, from its next queue scan
  usage                                          plan usage per window and its reset time (claude -p /usage: no model call, no cost)
  watch <key> [--match <regex>] [--min <m>]      print new event-log lines that match (default: stops, needs, failures); exit at FINISHED or after <m> min (29)
  gc                                             remove worktrees and branches of closed tickets, and unused shared installs
  deps                                           in a swarm worktree: replace shared dependency links with a private install
  lock [--name <name>] -- <command...>           run a command under a machine-wide mutex (default name: browser)
run: base defaults to parent/<parent>, made from --from (default: the current branch) when missing; gc runs at the end.
ticket: base defaults to the current branch.
--no-install skips the install command in new worktrees. State and event log: .claude/swarm/<key>.{json,log}.`;

/** Mark a stopped ticket to resume on the next run, from the branches its stop kept. */
function retry(cfg, [key, n, ...rest]) {
  const model = opt(rest, '--model');
  if (model && !MODELS.includes(model)) {
    throw new Error(`retry: --model must be one of ${MODELS.join(', ')}`);
  }
  const dir = join(cfg.root, '.claude', 'swarm');
  const f = join(dir, `${key}.json`);
  const s = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
  const T = s?.tickets[n];
  if (!T || !STOPPED.has(T.phase)) {
    throw new Error(`retry: #${n} in ${key} is not a stopped ticket`);
  }
  // A request file, not a state edit: a live runner would overwrite the edit. The runner applies it on load or at its next queue scan.
  writeFileSync(join(dir, `${key}.retry-${n}.json`), JSON.stringify({ model: model ?? null }));
  console.log(
    `#${n} will resume at round ${T.rounds + 1}${model ? ` from ${model} medium` : ''} on the next queue scan (a run in progress takes it within 2 min)`,
  );
}

/**
 * Count a FAIL round on the ladder. A hard failure climbs one tier. A soft one (a repo gate, or only small new
 * findings) climbs only on every `perTier`-th soft failure in a row, so the ladder still ends.
 */
function softOrHardFail(T, soft, perTier) {
  T.softStreak = soft ? (T.softStreak ?? 0) + 1 : 0;
  if (!soft || T.softStreak >= perTier) {
    T.failures++;
    T.softStreak = 0;
  }
}

/** The ticket's tier now. A retry with a model restarts the ladder there: small findings need no top tier. */
function ladderTier(T, planned) {
  return tierAt(T.restart?.model ?? planned, T.failures - (T.restart?.at ?? 0));
}

/** Mark a stopped ticket to resume. With a model: restart the ladder there. Without: an exhausted ticket gets one more top-tier round. */
function applyRetry(T, { model }) {
  if (model) {
    T.restart = { model, at: T.failures };
  } else if (T.phase === 'exhausted' && T.failures > 0) {
    T.failures--;
  }
  T.phase = 'resume';
  delete T.reason;
}

const WATCH_MATCH = 'NEED|STOP|denial|FINISHED|DONE|failed|critical|PAUSED|RESUMED';

/**
 * Print each new matching line of a run's event log. Exit at FINISHED or after `min` minutes.
 * It replaces `tail -F | grep`: on Windows a killed Monitor shell leaves `tail` running forever.
 */
async function watch(cfg, key, { match, min }) {
  const file = join(cfg.root, '.claude', 'swarm', `${key}.log`);
  const re = new RegExp(match, 'u');
  const end = Date.now() + min * 60e3;
  let pos = existsSync(file) ? statSync(file).size : 0;
  let rest = '';
  while (Date.now() < end) {
    const size = existsSync(file) ? statSync(file).size : 0;
    if (size < pos) {
      pos = 0; // the log was replaced
    }
    if (size > pos) {
      const buf = Buffer.alloc(size - pos);
      const fd = openSync(file, 'r');
      readSync(fd, buf, 0, buf.length, pos);
      closeSync(fd);
      pos = size;
      const lines = (rest + buf.toString('utf8')).split(/\r?\n/u);
      rest = lines.pop() ?? '';
      for (const l of lines.filter((x) => re.test(x))) {
        console.log(l);
        if (/ FINISHED/u.test(l)) {
          return;
        }
      }
    }
    await sleep(1000);
  }
  console.log(`watch ${key}: ${min} min passed, re-arm to go on`);
}

function opt(a, name, def) {
  const i = a.indexOf(name);
  return i >= 0 ? a[i + 1] : def;
}

async function main(argv) {
  const [cmd, ...a] = argv;
  if (!cmd || cmd === 'help' || cmd === '--help') {
    return console.log(HELP);
  }
  if (cmd === 'lock') {
    const i = a.indexOf('--');
    if (i < 0) {
      throw new Error('lock needs -- <command>');
    }
    return lock(opt(a.slice(0, i), '--name', 'browser'), shellJoin(a.slice(i + 1)));
  }
  const root = repoRoot();
  const cfg = loadConfig(root);
  if (cmd === 'status') {
    const dir = join(cfg.root, '.claude', 'swarm');
    const files = existsSync(dir)
      ? readdirSync(dir).filter((f) => f.endsWith('.json') && (!a[0] || f === `${a[0]}.json`))
      : [];
    for (const f of files) {
      const s = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      console.log(`${s.key} (base ${s.base})`);
      for (const [n, T] of Object.entries(s.tickets)) {
        console.log(
          `  #${n} ${T.phase} rounds=${T.rounds} failures=${T.failures} cost=$${(T.cost || 0).toFixed(2)}${T.reason ? ` (${T.reason})` : ''}`,
        );
      }
    }
    return;
  }
  if (cmd === 'retry') {
    return retry(cfg, a);
  }
  if (cmd === 'slots') {
    const k = Number(a[1]);
    if (!a[0] || !(k > 0)) {
      throw new Error('slots needs a run key and a number, like: slots p115 3');
    }
    // A request file, as for retry: the live runner takes it at its next queue scan.
    writeFileSync(join(cfg.root, '.claude', 'swarm', `${a[0]}.slots.json`), JSON.stringify({ slots: k }));
    return console.log(
      `${a[0]}: ${k} slots from the next queue scan (within 2 min); a new run uses swarm.slots or --slots`,
    );
  }
  if (cmd === 'usage') {
    const usage = await probeUsage(findClaude(cfg));
    return console.log(usageLine(usage));
  }
  if (cmd === 'watch') {
    if (!a[0]) {
      throw new Error('watch needs a run key, like p115');
    }
    return watch(cfg, a[0], { match: opt(a, '--match', WATCH_MATCH), min: Number(opt(a, '--min', '29')) });
  }
  if (cmd === 'gc') {
    for (const line of gc(cfg)) {
      console.log(line);
    }
    return;
  }
  if (cmd === 'deps') {
    return privateDeps(cfg);
  }
  if (a.includes('--no-install')) {
    cfg.swarm = { ...cfg.swarm, install: '' };
  }
  /** @type {string} */
  const current = git(root, 'branch', '--show-current');
  if (cmd === 'run') {
    const parent = Number(a[0]);
    if (!parent) {
      throw new Error('run needs a parent issue number');
    }
    const s = new Swarm(
      cfg,
      `p${parent}`,
      opt(a, '--base') ?? parentBranch(root, parent, opt(a, '--from', current === '' ? 'HEAD' : current)),
    );
    if (a.includes('--slots')) {
      s.sw.slots = Number(opt(a, '--slots'));
    }
    s.emit(`START parent #${parent} base ${s.base} slots ${s.sw.slots}`);
    return s.loop({ parent });
  }
  if (cmd === 'catchup') {
    const parent = Number(a[0]);
    if (!parent) {
      throw new Error('catchup needs a parent issue number');
    }
    const s = new Swarm(cfg, `p${parent}-catchup`, `parent/${parent}`);
    const tier = { model: opt(a, '--model', 'opus'), effort: opt(a, '--effort', 'high') };
    return s.catchUp(parent, opt(a, '--from', current === '' ? 'HEAD' : current), { tier, note: opt(a, '--note', '') });
  }
  if (cmd === 'ticket') {
    const base = opt(a, '--base', current);
    if (!base) {
      throw new Error('No base branch: pass --base');
    }
    const only = String(a[0]).split(',').map(Number).filter(Boolean);
    const s = new Swarm(cfg, `t${only.join('-')}`, base);
    s.sw.slots = Math.max(s.sw.slots, only.length);
    s.emit(`START tickets ${only.map((n) => '#' + n).join(' ')} base ${s.base}`);
    return s.loop({ only });
  }
  throw new Error(`Unknown command "${cmd}".\n${HELP}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(String(e.stderr || e.message || e).trim());
    process.exit(1);
  });
}
