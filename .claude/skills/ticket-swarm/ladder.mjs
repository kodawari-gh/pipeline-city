// The model and effort ladder, and the ticket phases.

export const MODELS = ['haiku', 'sonnet', 'opus'];
export const EFFORTS = ['medium', 'high', 'xhigh'];
/** Phases a rerun resumes: their worktrees are kept. */
export const RESUMABLE = new Set(['running', 'critical', 'permission']);
/** Phases `retry` can resume: every stop. */
export const STOPPED = new Set(['critical', 'permission', 'blocked', 'exhausted']);

/** Tier for a ticket after `failures` reviewer FAILs, starting at the planned model. null = exhausted. */
export function tierAt(planned, failures) {
  const m = MODELS.indexOf(String(planned).toLowerCase());
  if (m === -1) {
    throw new Error(`Planned model "${planned}" is not swarmable`);
  }
  const i = m * EFFORTS.length + failures;
  if (i >= MODELS.length * EFFORTS.length) {
    return null;
  }
  return { model: MODELS[Math.floor(i / EFFORTS.length)], effort: EFFORTS[i % EFFORTS.length] };
}
export const tierName = (t) => `${t.model} ${t.effort}`;

/**
 * Count a FAIL round on the ladder. A hard failure climbs one tier. A soft one (a repo gate, or only small new
 * findings) climbs only on every `perTier`-th soft failure in a row, so the ladder still ends.
 */
export function softOrHardFail(T, soft, perTier) {
  T.softStreak = soft ? (T.softStreak ?? 0) + 1 : 0;
  if (!soft || T.softStreak >= perTier) {
    T.failures++;
    T.softStreak = 0;
  }
}

/** The ticket's tier now. A retry with a model restarts the ladder there: small findings need no top tier. */
export function ladderTier(T, planned) {
  return tierAt(T.restart?.model ?? planned, T.failures - (T.restart?.at ?? 0));
}

/**
 * Mark a stopped ticket to resume. With a model: restart the ladder there. Without: an exhausted ticket gets one
 * more top-tier round. With `split`: the optimizer runs first.
 */
export function applyRetry(T, { model, split }) {
  delete T.askSplit;
  if (split) {
    // The optimizer looks at the ticket first; the ladder does not move.
    T.askSplit = true;
  } else if (model) {
    T.restart = { model, at: T.failures };
  } else if (T.phase === 'exhausted' && T.failures > 0) {
    T.failures--;
  }
  T.phase = 'resume';
  delete T.reason;
}
