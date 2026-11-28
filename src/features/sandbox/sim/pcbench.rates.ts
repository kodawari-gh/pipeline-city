// The reference rates of the "Build my PC" benchmark (`pcbench.ts`). Pure data, no DOM.

/**
 * Rate of the reference machine per task (work per second; the drive test in bytes per second), measured by `measureTask` on `referenceRig(task.rig)`.
 * `pcbench.test.ts` checks every task scores about 1000 there: when the sim's balance moves it names the rate to put here.
 */
export const REFERENCE_RATE: Record<string, number> = {
  // everyday
  log: 1.77143,
  calc: 1.77778,
  checksum: 1.22,
  fib: 4.925,
  reverse: 3.37705,
  gcd: 6,
  popcount: 10.6349,
  sort: 7.87342,
  matmul: 13.2105,
  crc: 19.1266,
  // memory
  scan: 1.86139,
  chase: 1.15134,
  stream: 8.31338,
  stencil: 12.1754,
  transpose: 8.24375,
  sieve: 27.6903,
  db: 1.88924,
  hashtab: 4.15318,
  // network
  page: 5.65385,
  api: 2.51389,
  dns: 6.65517,
  form: 15.2874,
  search: 9.39167,
  upload: 4.45455,
  image: 9.54599,
  video: 6.52263,
  // trust
  secure: 8.21429,
  verify: 5.30435,
  measure: 5.78125,
  encrypt: 18.1667,
  vault: 6.84615,
  rotate: 6.7907,
  attest: 7.69231,
  // accelerators
  vadd: 286.821,
  saxpy: 297.161,
  thresh: 279.35,
  blur3: 331.095,
  poly: 303.014,
  mandel: 362.288,
  sphere: 314.473,
  perceptron: 24.1506,
  npu: 24.1381,
  deep: 26.8726,
  // high-performance
  'hpc-reduce': 4.2525,
  'hpc-matmul': 15.7363,
  'hpc-nbody': 16.7271,
  'hpc-montecarlo': 16.3443,
  'hpc-sort': 19.1457,
  'hpc-bfs': 10.672,
  'hpc-fft': 9.72032,
  // the drive test (bytes per second)
  disk: 20_605.2,
};
