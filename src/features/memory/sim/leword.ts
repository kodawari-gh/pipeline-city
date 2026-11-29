/** The little-endian word at `a`; a byte outside the RAM reads as 0. */
export const leWord = (ram: Uint8Array, a: number): number =>
  ((ram[a] ?? 0) | ((ram[a + 1] ?? 0) << 8) | ((ram[a + 2] ?? 0) << 16) | ((ram[a + 3] ?? 0) << 24)) >>> 0;
