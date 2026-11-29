// Which HUD alerts are new. The page loads this file too: keep it free of imports and of Node.

/** @typedef {{ id: string, kind: string, ticket: number | null, text: string, command: string | null }} Alert */

/**
 * The alerts to sound now: those of `next` that were not in `prev` and did not play yet.
 * @param {Alert[]} prev
 * @param {Alert[]} next
 * @param {Set<string>} played alert ids
 * @returns {Alert[]}
 */
export function newAlerts(prev, next, played) {
  const known = new Set([...played, ...prev.map((a) => a.id)]);
  return next.filter((a) => !known.has(a.id) && known.add(a.id));
}
