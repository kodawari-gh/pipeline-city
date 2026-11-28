// A number out of an array, for the bake's index arithmetic. Pure.

/** The number at `i`; 0 outside the array (the bake's indices stay inside). */
export const num = (a: ArrayLike<number>, i: number): number => a[i] ?? 0;
