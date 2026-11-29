/** Element `i` of an array of numbers the caller knows is in range (0 past the end). */
export const elem = (a: ArrayLike<number>, i: number): number => a[i] ?? 0;
