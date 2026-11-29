// Swarm runner state: config, the state file, the event log and the names of a ticket's worktrees.
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { AGENT_ALLOW, AGENT_DENY, findClaude } from './agents.mjs';
import { STOPPED, applyRetry } from './ladder.mjs';
import { heartbeat } from './stream.mjs';

/**
 * @typedef {{ keys: string[], dirs: string[] }} ShareDeps
 * @typedef {{ slots: number, permissionMode: string, agentTimeoutMin: number, testFile: string, locked: string[],
 *   coAuthor: Record<string, string>, install?: string, shareDeps?: ShareDeps, log?: string, claudeBin?: string,
 *   checks?: string[], rerun?: string[], allow?: string[], gateFailsPerTier: number, reviewMaxLines: number,
 *   roleModels?: Record<string, string>, autoPause?: false | { atPercent: number } }} SwarmConfig
 */

const stamp = () => new Date().toTimeString().slice(0, 5);

const DEFAULTS = {
  slots: 2,
  permissionMode: 'auto',
  agentTimeoutMin: 60,
  testFile: String.raw`(^|/)(test_[^/]+|[^/]+_test)\.\w+$|\.(test|spec)\.\w+$`,
  gateFailsPerTier: 2,
  reviewMaxLines: 4000,
};

/** The branch of a ticket role. The merge role holds the ticket branch itself. */
export const branchName = (n, role) => (role === 'merge' ? `ticket/${n}` : `ticket/${n}-${role}`);

export class SwarmBase {
  constructor(cfg, key, base) {
    this.cfg = cfg;
    /** @type {string} */
    this.root = cfg.root;
    /** @type {SwarmConfig} */
    this.sw = { ...DEFAULTS, locked: [], coAuthor: {}, ...cfg.swarm };
    this.dir = path.join(this.root, '.claude', 'swarm');
    mkdirSync(this.dir, { recursive: true });
    this.key = key;
    this.statePath = path.join(this.dir, `${key}.json`);
    this.logPath = path.join(this.dir, `${key}.log`);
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
    this.testRe = new RegExp(this.sw.testFile, 'u');
  }
  save() {
    writeFileSync(this.statePath, JSON.stringify(this.state, null, 2));
  }
  /** Save what ticket `n` does now (`null`: no step runs) and when that step started. */
  setStep(n, step) {
    const T = this.t(n);
    T.step = step;
    T.stepAt = step ? new Date().toISOString() : null;
    this.save();
  }
  /**
   * Run `work` while `<key>.alive` says that this runner holds the run, with a new beat every 10 s.
   * Only a normal end removes the file: a crash leaves it stale.
   */
  async holdRun(work) {
    const file = path.join(this.dir, `${this.key}.alive`);
    const cmd = process.argv.slice(2).join(' ');
    const beat = () => {
      const content = heartbeat(process.pid, new Date(), cmd);
      writeFileSync(file, JSON.stringify(content));
    };
    beat();
    const timer = setInterval(() => {
      try {
        beat();
      } catch (error) {
        // A reader can lock the file: the next beat writes it. A missed beat must not end the run.
        console.error(`heartbeat not written: ${error.message}`);
      }
    }, 10e3);
    try {
      await work();
      rmSync(file, { force: true });
    } finally {
      clearInterval(timer);
    }
  }
  /** Apply the `retry` requests a CLI call left while this runner holds the state (it would overwrite a direct edit). */
  takeSlots() {
    const f = path.join(this.dir, `${this.key}.slots.json`);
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
        const req = readFileSync(path.join(this.dir, f), 'utf8');
        applyRetry(T, JSON.parse(req));
        this.save();
        this.emit(`#${n} retry taken: resumes at round ${T.rounds + 1}${T.restart ? ` from ${T.restart.model}` : ''}`);
      }
      rmSync(path.join(this.dir, f));
    }
  }
  emit(line) {
    const l = `${stamp()} ${line}`;
    console.log(l);
    appendFileSync(this.logPath, `${l}\n`);
  }
  t(n) {
    return (this.state.tickets[n] ||= { phase: 'new', failures: 0, rounds: 0, rows: [], findings: [] });
  }
  wt(n, role) {
    return path.join(this.root, '.claude', 'worktrees', `t${n}-${role}`);
  }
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
  coAuthor(model) {
    const name = this.sw.coAuthor[model] ?? `Claude ${model[0].toUpperCase()}${model.slice(1)}`;
    return `Co-Authored-By: ${name} <noreply@anthropic.com>`;
  }
  /** Repo gates as a quoted list, or '' when `swarm.checks` is empty. */
  gatesList() {
    return (this.sw.checks ?? []).map((c) => `"${c}"`).join(', ');
  }
}
