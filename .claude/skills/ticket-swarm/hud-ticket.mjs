// The tickets of the HUD view model, from the state, the log and the board.
import { roundHistory } from './hud-history.mjs';
import { loggedTier } from './hud-log.mjs';
import { ladderTier, tierAt, MODELS, STOPPED } from './ladder.mjs';

/** Every tier, haiku medium first. */
const LADDER = Array.from({ length: MODELS.length * 3 }, (_, i) => tierAt(MODELS[0], i));

/**
 * The tickets of a state. One that was closed on GitHub shows `closed`: the state keeps the phase it had when
 * the run ended. A live runner still works on its tickets, so there only a stopped one changes.
 */
export function ticketStates(state, { live, closed }) {
  const entries = Object.entries(state?.tickets ?? {}).filter(([, T]) => T && typeof T === 'object');
  return Object.fromEntries(
    entries.map(([n, T]) => {
      const over = closed.has(Number(n)) && T.phase !== 'done' && (!live || STOPPED.has(T.phase));
      return [n, over ? { ...T, phase: 'closed' } : T];
    }),
  );
}

/** The place of a tier on the ladder: haiku medium is 0, opus xhigh is 8. Null for no known tier. */
function ladderIndex(tier) {
  const i = LADDER.findIndex((t) => t.model === tier?.model && t.effort === tier.effort);
  return i === -1 ? null : i;
}

/** The tier of the last logged round; before the first round, the one the board's planned model gives. */
function ticketTier(logged, T, planned) {
  if (logged || !MODELS.includes(String(planned).toLowerCase())) {
    return logged;
  }
  return ladderTier({ failures: T.failures ?? 0, restart: T.restart }, planned);
}

export function ticketModel(lines, [key, T], cards) {
  const n = Number(key);
  const card = cards.get(n);
  const tier = ticketTier(loggedTier(lines, n), T, card?.planned);
  return {
    n,
    title: card?.title ?? null,
    phase: T.phase ?? null,
    step: T.step ?? null,
    stepAt: T.stepAt ?? null,
    round: T.rounds ?? 0,
    tier,
    ladderIndex: ladderIndex(tier),
    softFails: T.softStreak ?? 0,
    costUsd: T.cost ?? 0,
    commit: T.commit ?? null,
    reason: T.reason ?? null,
    history: roundHistory(T),
  };
}
