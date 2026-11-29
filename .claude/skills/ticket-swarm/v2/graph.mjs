// The places of the tickets of a graph: columns by dependency depth. No DOM.

/** @typedef {{ n: number, blockedBy?: number[] }} GraphTicket */

/**
 * A ticket goes one column after its last blocker; the rows of a column keep the order of the list. A blocker
 * that is not in the list counts for nothing. An edge goes from the blocker to the blocked ticket; it `skips`
 * when a column lies between them.
 * @param {GraphTicket[]} tickets
 * @returns {{ nodes: { n: number, col: number, row: number }[],
 *   edges: { from: number, to: number, skips: boolean }[] }}
 */
export function layout(tickets) {
  const byNumber = new Map(tickets.map((t) => [t.n, t]));
  const blockers = (t) => [...new Set(t.blockedBy)].filter((n) => n !== t.n && byNumber.has(n));
  const cols = new Map();
  const column = (t) => {
    if (!cols.has(t.n)) {
      // The mark ends a cycle of blocked-by links.
      cols.set(t.n, 0);
      cols.set(t.n, Math.max(0, ...blockers(t).map((n) => column(byNumber.get(n)) + 1)));
    }
    return cols.get(t.n);
  };
  for (const t of tickets) {
    column(t);
  }
  const rows = new Map();
  const nodes = tickets.map(({ n }) => {
    const col = cols.get(n);
    const row = rows.get(col) ?? 0;
    rows.set(col, row + 1);
    return { n, col, row };
  });
  const edges = tickets.flatMap((t) =>
    blockers(t).map((from) => ({ from, to: t.n, skips: cols.get(t.n) - cols.get(from) > 1 })),
  );
  return { nodes, edges };
}
