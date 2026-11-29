// The constants of the "Pipeline" look (`Pipeline.tsx`).

/** The stage names on a spine, top to bottom. A row with no stage of its own (the utilities) takes the next one. */
export const STAGES = ['IF', 'ID', 'EX', 'MEM', 'WB'] as const;

/** The phone layout (SPEC §6.1). The same query is written in ui.css. */
export const PHONE_QUERY =
  '(max-width: 48em), (max-aspect-ratio: 3/4), (max-height: 37.5em) and (orientation: landscape)';
