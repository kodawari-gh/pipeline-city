// The hints of the UI: what triggers each toast and how they queue (logic.ts).

import type { Snapshot } from '../../worker/game/game';
import { totalStalls } from './logicStats';

// ---- hints ----

export interface Hint {
  id: string;
  text: string;
}

export const HINTS: Record<string, Hint> = {
  stall: { id: 'stall', text: 'The CPU is waiting instead of working. A faster CPU or faster memory wastes less.' },
  throttle: {
    id: 'throttle',
    text: 'Too hot: the processor slows itself down. Better cooling or a lower clock helps.',
  },
  overheat: { id: 'overheat', text: 'Overheating: errors are restarting jobs. Cool it down before it burns.' },
  queue: { id: 'queue', text: 'Keys are piling up. Slow answers cost reputation, and reputation brings demand.' },
  burnt: { id: 'burnt', text: 'A part burnt out. Buy a replacement of the same kind.' },
  trip: { id: 'trip', text: 'The power supply tripped. Power cycle it, then cut the load or buy a bigger one.' },
  brownout: {
    id: 'brownout',
    text: 'The power supply is overloaded and everything slows down. Upgrade it or lower the clock.',
  },
  looseFan: {
    id: 'looseFan',
    text: 'A fan is not plugged in, so it does not turn and cools less. Power off, then plug it into its header.',
  },
  keyIgnored: {
    id: 'keyIgnored',
    text: 'Without an OS the machine only looks for a program at boot: power off and on to load this key.',
  },
  osFull: { id: 'osFull', text: 'The OS queue is full. A plugged key waits until a job finishes.' },
  retiredKeys: {
    id: 'retiredKeys',
    text: 'The link is up: jobs come over the network now. Keys left in the tray expire without penalty.',
  },
  spoolFull: {
    id: 'spoolFull',
    text: 'The spool is full: new jobs wait and may expire. A bigger drive or OS holds more.',
  },
  linkDown: {
    id: 'linkDown',
    text: 'The link is down. Jobs on the drive are safe. After five minutes, keys come back at a third of the rate.',
  },
  saturated: {
    id: 'saturated',
    text: 'The link is saturated. More bandwidth will not help: a faster CPU, bigger OS or bigger router will.',
  },
};

/** Hint ids triggered by this snapshot (ignores whether they were already shown). */
export function triggeredHints(s: Snapshot): string[] {
  const out: string[] = [];
  if (totalStalls(s.counters) > 0) {
    out.push('stall');
  }
  if (s.devices.some((d) => !d.burnt && d.throttle < 1)) {
    out.push('throttle');
  }
  if (s.devices.some((d) => !d.burnt && d.unstable)) {
    out.push('overheat');
  }
  if (s.queueLength >= 3) {
    out.push('queue');
  }
  if (s.devices.some((d) => d.burnt)) {
    out.push('burnt');
  }
  if (s.power.tripped) {
    out.push('trip');
  } else if (s.power.psuFactor < 1 && !s.power.off) {
    out.push('brownout');
  }
  // A fitted fan whose cable is out (a cable with no fan to power is `blocked`, not loose).
  if (
    s.powered &&
    s.cables.some(
      (c) => /^(?:cpufan|vrmfan|ramfan|sysfan|fan:)/u.test(c.id) && !c.connected && (c.blocked ?? '') === '',
    )
  ) {
    out.push('looseFan');
  }
  if (s.keyIgnored) {
    out.push('keyIgnored');
  }
  // The OS has no free queue slot and keys are waiting (a plugged key stays stage "tray" then).
  if (s.os && s.os.queue.length >= s.os.queueSlots && s.tray.length > 0) {
    out.push('osFull');
  }
  out.push(...netHints(s));
  return out;
}

/** The network hints (docs/NETWORK.md): what the link does to the keys, the port, the spool and the line itself. */
function netHints(s: Snapshot): string[] {
  const out: string[] = [];
  const n = s.net;
  if (n.usbRetired && n.retiredKeys > 0) {
    out.push('retiredKeys');
  }
  if (s.os && (s.os.spoolFull ?? s.os.spool?.full) && (n.state === 'link-up' || n.state === 'saturated')) {
    out.push('spoolFull');
  }
  // The link was up once and is down now (not just the boot that every power-on goes through).
  if (n.state === 'down' && n.usbFallback.state !== 'off' && n.reason !== 'the OS is starting') {
    out.push('linkDown');
  }
  if (n.state === 'saturated') {
    out.push('saturated');
  }
  return out;
}

/** Hints shown at once. */
const MAX_TOASTS = 1;

/** Move queued hints into the visible list until `max` are visible. Pure. */
export function fillToasts(visible: Hint[], queue: Hint[], max = MAX_TOASTS): { visible: Hint[]; queue: Hint[] } {
  const room = Math.max(0, max - visible.length);
  return { visible: [...visible, ...queue.slice(0, room)], queue: queue.slice(room) };
}

export function newHints(s: Snapshot, seen: ReadonlySet<string>): Hint[] {
  return triggeredHints(s)
    .filter((id) => !seen.has(id))
    .flatMap((id) => {
      const hint = HINTS[id];
      return hint ? [hint] : [];
    });
}
