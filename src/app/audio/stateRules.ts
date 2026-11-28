// The director's state rules (SPEC §3.2): what changed between two snapshots, as cues. `director.ts` owns the director.
import type { CueId } from './mixTokens';
import type { DirectorSnap } from './director';
import type { KeyActivity, LinkState, Phase } from '../../worker/game/types';

/** The state a state rule compares with the one before. */
export interface SeenState {
  baseTick?: number | undefined;
  phase?: Phase | undefined;
  net?: LinkState | undefined;
  tripped?: boolean | undefined;
  /** The wall is cut for the bill now. */
  cut: boolean;
  postFailed: boolean;
  plugged: boolean;
  keyActivity?: KeyActivity | undefined;
  /** POST ran and the machine has not reached `running` or `idle-os` yet: the next `running` is this boot's `boot_ready`. */
  posted: boolean;
}

/** The state of one snapshot. `before`: the state of the one before (null: none). */
export function seenState(s: DirectorSnap, before: SeenState | null): SeenState {
  return {
    baseTick: s.baseTick,
    phase: s.phase,
    net: s.net?.state,
    tripped: s.power?.tripped,
    cut: s.bill?.cut === true,
    postFailed: s.postFailed === true,
    plugged: s.plugged !== null && s.plugged !== undefined,
    keyActivity: s.keyActivity,
    posted: s.phase === 'posting' || (before?.posted === true && s.phase !== 'running' && s.phase !== 'idle-os'),
  };
}

const LINK_DOWN: ReadonlySet<LinkState> = new Set<LinkState>(['down', 'no-cable', 'no-os', 'no-device']);

/**
 * A hard failure (burnt VRM, PSU trip, power cut): the error phase starts for a part that burnt (not a POST error, which is
 * soft), the PSU trips, or the wall is cut for the bill.
 */
export const hardFault = (before: SeenState, now: SeenState): boolean =>
  (now.phase === 'error' && before.phase !== 'error' && !now.postFailed) ||
  (now.tripped === true && before.tripped !== true) ||
  (now.cut && !before.cut);

/** The link's cues: up, saturated and down. */
function netCues(from: LinkState | undefined, to: LinkState | undefined): CueId[] {
  if (to === from) {
    return [];
  }
  const out: CueId[] = [];
  if (to === 'link-up' && from !== 'saturated') {
    out.push('net_link_up');
  }
  if (to === 'saturated') {
    out.push('net_saturated');
  }
  if ((from === 'link-up' || from === 'saturated') && to !== undefined && LINK_DOWN.has(to)) {
    out.push('net_down');
  }
  return out;
}

/** The boot's cues: POST starts, and the machine is booted. */
function phaseCues(before: SeenState, now: SeenState): CueId[] {
  if (now.phase === before.phase) {
    return [];
  }
  if (now.phase === 'posting') {
    return ['post_boot'];
  }
  // Booted: POST ran, then the OS idles or the no-OS flow runs. Once per boot: a later job's phases play nothing (`posted` is spent).
  if ((now.phase === 'idle-os' || now.phase === 'running') && before.posted) {
    return ['boot_ready'];
  }
  return [];
}

/** The key left: unplugged, or its job done. */
function keyEjected(before: SeenState, now: SeenState): boolean {
  const unplugged = before.plugged && !now.plugged;
  const done = before.keyActivity === 'done' && now.keyActivity === 'none';
  return unplugged || done;
}

/**
 * The state rules (SPEC §3.2) between the last snapshot and this one. A rule is skipped when a note of its family
 * already played a cue in this snapshot (`families`: the note kinds that played), so one fault gives one cue.
 */
export function stateCues(before: SeenState, now: SeenState, families: ReadonlySet<string>): CueId[] {
  const out = [...netCues(before.net, now.net), ...phaseCues(before, now)];
  if (!families.has('fault') && hardFault(before, now)) {
    out.push('fault_hard');
  }
  if (!families.has('key') && keyEjected(before, now)) {
    out.push('key_eject');
  }
  return out;
}
