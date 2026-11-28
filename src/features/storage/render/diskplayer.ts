// What happens inside a drive when it runs a command, as a script the view replays (pure, no Pixi). The sim logs each command the port ran (`StorageCmd`:
// read or write, the block, the seek and transfer ticks); `scriptFor` (diskscript.ts) turns one into the steps the drive really takes, in order, each with
// the links the data crosses and the blocks and cells that work. `DiskPlayer` plays the scripts one after another on its own clock, like the CPU die
// replays its instructions (die/dieview.ts). A drive that runs nothing shows nothing moving. Tested in diskplayer.test.ts.
//
//   flash read    host -> controller (command) | controller looks the block up in the map (DRAM) | command and address go down the channel to the die |
//                 the die senses the page | the data comes up the channel and out to the host
//   flash write   host -> controller (command and data) | the map picks a page, the data waits in the DRAM cache | the channel carries it to the die |
//                 the die programs the page | the status goes back to the host
//   hard disk     host -> controller | the servo plans the move | the arm seeks to the track (as long as the sim's seek ticks say) | the platter turns the
//                 sector under the head | the head reads or writes it, through the preamp | the data (or the status) goes back to the host

import type { StorageCmd } from '../sim/storage';
import { headTrack } from './diskplan';
import * as diskScript from './diskscript';
import type { Script } from './steps';

export { channelOf, dieOf, scriptFor, stepAt, trackAt, turnLeft } from './diskscript';
export type { Drive } from './diskscript';

/** Most commands waiting to play; older ones are skipped, so the picture never lags the sim by long. */
const BACKLOG = 5;

/** A link to send a packet on, from the step that just began. */
export interface Spawn {
  id: string;
  rev: boolean;
  dur: number;
  data: boolean;
  write: boolean;
}

/** What a snapshot says of a drive's work: its newest commands, its size and the block under its head. */
export interface Feed {
  cmds: readonly StorageCmd[];
  totalBlocks: number;
  headLba: number;
}

/** Plays the scripts of a drive's commands one after another. */
export class DiskPlayer {
  private lastSeq = -1;
  private queue: Script[] = [];
  private cur: Script | null = null;
  private t = 0;
  private started = -1;
  /** The track the arm rests on (the end of the last script). */
  private rest = 0;
  private prevTrack = 0;

  /** Takes the commands in a snapshot: the new ones are queued. The first look only notes where the drive stands. */
  ingest(drive: diskScript.Drive, { cmds, totalBlocks, headLba }: Feed): void {
    if (this.lastSeq < 0) {
      const { platter } = drive.plan;
      this.lastSeq = cmds.length > 0 ? cmds.at(-1)!.seq : 0;
      this.rest = platter ? headTrack(headLba, totalBlocks, platter.tracks) : 0;
      this.prevTrack = this.rest;
      return;
    }
    for (const c of cmds) {
      if (c.seq <= this.lastSeq) {
        continue;
      }
      this.lastSeq = c.seq;
      const s = diskScript.scriptFor(drive, c, { track: this.prevTrack, totalBlocks });
      this.prevTrack = s.toTrack;
      this.queue.push(s);
    }
    while (this.queue.length > BACKLOG) {
      this.queue.shift();
    }
  }

  /** Whether a script is playing. */
  get playing(): boolean {
    return this.cur !== null;
  }

  /** The script on show, and the time into it. */
  get now(): { script: Script; t: number } | null {
    return this.cur ? { script: this.cur, t: this.t } : null;
  }

  /** The track the arm is at now. */
  get track(): number {
    return this.cur ? diskScript.trackAt(this.cur, this.t) : this.rest;
  }

  /** Advances `dtMs`. A backlog plays faster. Returns the packets to send as steps begin. */
  step(dtMs: number): Spawn[] {
    const out: Spawn[] = [];
    let left = dtMs;
    for (let guard = 0; left > 0 && guard < 8; guard++) {
      if (!this.cur) {
        const next = this.queue.shift();
        if (!next) {
          break;
        }
        this.cur = next;
        this.t = 0;
        this.started = -1;
      }
      const speed = 1 + this.queue.length * 0.6,
        s = this.cur,
        room = (s.total - this.t) / speed;
      const used = Math.min(left, room);
      this.t += used * speed;
      left -= used;
      for (let i = this.started + 1; i < s.steps.length; i++) {
        const st = s.steps[i]!;
        if (st.at > this.t + 1e-6) {
          break;
        }
        this.started = i;
        for (const l of st.links) {
          out.push({ id: l.id, rev: l.rev, dur: st.dur / speed, data: st.data, write: s.cmd.op === 'w' });
        }
      }
      if (this.t >= s.total - 1e-6) {
        this.rest = s.toTrack;
        this.cur = null;
      }
    }
    return out;
  }
}
