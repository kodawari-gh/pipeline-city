// What the status bar and the activity bar say about a view model. No DOM.

/** The ticket phases that end a ticket with no PASS. `permission` only waits for an answer. */
const STOPPED = new Set(['blocked', 'exhausted', 'critical']);

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const money = (usd) => `$${(usd ?? 0).toFixed(2)}`;

/** The number of things that wait for the owner. */
export const inboxCount = (model) => model.decisions.length + (model.run?.alerts.length ?? 0);

/** The lead segment: the worst state first. */
export function lead(model) {
  const died = model.runs.filter((r) => r.died && !r.old).length;
  if (died > 0) {
    return { tone: 'red', text: plural(died, 'runner died', 'runners died') };
  }
  const stopped = model.run?.tickets.filter((T) => STOPPED.has(T.phase)).length ?? 0;
  if (stopped > 0) {
    return { tone: 'red', text: plural(stopped, 'ticket stopped', 'tickets stopped') };
  }
  const needs = inboxCount(model);
  if (needs > 0) {
    return { tone: 'amber', text: plural(needs, 'needs you', 'need you') };
  }
  return model.runs.some((r) => r.live) ? { tone: 'blue', text: 'Live' } : { tone: 'grey', text: 'Idle' };
}

function agentsText(agents) {
  const free = agents.filter((a) => a.state === 'free').length;
  return `${plural(agents.length - free, 'agent')} · ${plural(free, 'free slot')}`;
}

function lastEvent(run) {
  const event = run?.events.at(-1);
  if (!event) {
    return 'No event';
  }
  const ticket = event.ticket ? `#${event.ticket} ` : '';
  return `${eventTime(event.t)} ${ticket}${event.text}`;
}

/** The local hour and minute of a log time; the text itself when it is no date. */
export function eventTime(t) {
  const date = new Date(t);
  return Number.isNaN(date.getTime()) ? String(t ?? '') : date.toTimeString().slice(0, 5);
}

/** The texts of the status bar, and the share of the plan limit (null when no run read it). */
export function statusTexts(model) {
  const { run } = model;
  const usage = run?.usage;
  return {
    branch: run?.base ?? model.runs.find((r) => r.key === model.hud.selected)?.base ?? 'no run',
    live: plural(model.runs.filter((r) => r.live).length, 'run live', 'runs live'),
    agents: agentsText(run?.agents ?? []),
    share: usage?.rateLimit?.utilization ?? null,
    spend: `${money(usage?.today.costUsd)} today · ${money(usage?.burnUsdPerHour)}/h`,
    last: lastEvent(run),
  };
}
