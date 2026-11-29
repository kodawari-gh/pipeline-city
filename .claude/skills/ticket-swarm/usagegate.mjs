// The plan usage pause: no agent starts while a usage window is at the threshold.
import { setTimeout as sleep } from 'node:timers/promises';
import { SwarmBase } from './base.mjs';
import { probeUsage } from './proc.mjs';
import { overLimit, usageLine, hhmm } from './usage.mjs';

export class SwarmUsage extends SwarmBase {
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
  async refreshUsage() {
    this.probing ||= this.readUsage();
    await this.probing;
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
   * Returns the milliseconds it paused.
   */
  async usageGate() {
    const at = this.pauseAt();
    if (!at) {
      return 0;
    }
    if (!this.usageAt || Date.now() - this.usageAt > 10 * 60e3) {
      await this.refreshUsage();
    }
    const t0 = Date.now();
    let paused = false;
    for (let over = overLimit(this.usage, at); over; over = overLimit(this.usage, at)) {
      paused = true;
      this.pausing ||= this.pauseUntil(over);
      await this.pausing;
    }
    return paused ? Date.now() - t0 : 0;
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
}
