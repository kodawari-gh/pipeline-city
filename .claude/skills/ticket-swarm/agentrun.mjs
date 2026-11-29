// One agent run: the `claude -p` call with its retries, and the prompt facts every role gets.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { SELF, AGENT_TOOLS, agentsJson } from './agents.mjs';
import { branchName } from './base.mjs';
import { StopError, critical } from './errors.mjs';
import { tierName } from './ladder.mjs';
import { sh, git } from './proc.mjs';
import { parseStream } from './usage.mjs';
import { SwarmUsage } from './usagegate.mjs';

/** Why a run failed, in one line. */
function failureText(r, j) {
  if (r.timedOut) {
    return 'timed out';
  }
  return (j?.result || r.err || r.out).toString().trim().split(/\r?\n/u).slice(-3).join(' | ').slice(0, 300);
}

export class SwarmAgents extends SwarmUsage {
  agentArgs(role, tier, schema) {
    const mcp = path.join(this.root, '.mcp.json'); // the repo's MCP servers only, not the user's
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

  /** Run agent `role` for ticket `n` until it returns a result; two failed attempts stop the ticket. */
  async agent({ role, n, cwd, tier, prompt, schema }) {
    const args = this.agentArgs(role, tier, schema);
    const limit = { who: `#${n} ${role}`, why: '', waits: 0 };
    let ask = prompt;
    let extra = 3; // timeouts that made a commit and so cost no attempt
    let attempt = 1;
    while (attempt <= 2) {
      await this.usageGate();
      const head = git(cwd, 'rev-parse', 'HEAD');
      const r = await sh(this.claude, args, { cwd, input: ask, timeoutMs: this.sw.agentTimeoutMin * 60e3 });
      const j = this.takeResult(n, r.out);
      if (r.code === 0 && j?.structured_output && !j.is_error) {
        return this.accept(n, role, j);
      }
      const why = failureText(r, j);
      if (await this.limitWait(why, limit)) {
        continue;
      }
      this.emit(`#${n} ${role} attempt ${attempt} failed: ${why}`);
      const progress = r.timedOut && git(cwd, 'rev-parse', 'HEAD') !== head;
      ask = prompt + this.retryNote(cwd, r, progress);
      if (progress && extra > 0) {
        extra--;
      } else {
        attempt++;
      }
    }
    throw critical(`${role} agent failed twice`);
  }

  /** The result of an agent stream. Notes its usage reading and adds its cost to the ticket. */
  takeResult(n, out) {
    const { result: j, limit: usage } = parseStream(out);
    this.noteUsage(usage);
    if (j?.total_cost_usd) {
      const T = this.t(n);
      T.cost = (T.cost || 0) + j.total_cost_usd;
      this.save();
    }
    return j;
  }

  accept(n, role, j) {
    const so = j.structured_output;
    this.reportDenials(n, role, j.permission_denials ?? []);
    if (so.permission) {
      throw new StopError(`${role} needs permission: ${so.permission}`, 'permission');
    }
    return so;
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

  /** The prompt lines on shared resources, shared dependencies and repo gates. */
  ruleLines(role) {
    const lockLine =
      this.sw.locked.length > 0
        ? `Shared-resource lock: run any command starting with ${this.sw.locked.map((c) => `"${c}"`).join(', ')} as: node "${SELF}" lock -- <command>\n`
        : '';
    const depsLine = this.sw.shareDeps
      ? `Dependencies: ${this.sw.shareDeps.dirs.join(', ')} link to an install other worktrees share. Never run "${this.sw.install}" or a package add/remove command there. To change dependencies, first run: node "${SELF}" deps (it makes a private install in your worktree).\n`
      : '';
    const gates = this.gatesList();
    const checksLine = gates
      ? `Repo gates the runner runs on the integration branch after the round merge: ${gates}. Do not run them yourself; run only the checks for what you touched.\n`
      : '';
    return `${lockLine}${depsLine}${role === 'reviewer' ? '' : checksLine}`;
  }

  facts({ n, issue, role, tier, extra = '' }) {
    const at = role === 'reviewer' || role === 'merge' ? this.intRole(n) : role;
    return `Ticket #${n} in ${this.cfg.repo}: "${issue.title}". Its full text is below; do not fetch it again.
<ticket>
${(issue.body ?? '').trim()}
</ticket>
Your worktree (cwd): ${this.wt(n, at)}
Commands already run in this worktree. Run each one bare, with no "cd ... &&" prefix and no "&&" chain: allow rules match only a bare command, and a chained one is refused.
Commit hooks always run. When a hook fails, fix the cause (a hook that says to update a baseline means run that update) and commit again.
Your branch: ${branchName(n, at)}
Base branch: ${this.base}
Round ${this.t(n).rounds}, tier ${tierName(tier)}.
Co-author line for commits: ${this.coAuthor(tier.model)}
${this.ruleLines(role)}${extra}`;
  }
}
