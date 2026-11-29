/** A part's name without its bracketed detail. */
export const shortName = (name: string): string => name.split(' (')[0] ?? name;

/** `x` held between 0 and 1. */
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
