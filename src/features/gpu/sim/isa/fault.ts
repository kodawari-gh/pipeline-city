// A kernel fault of the GPU reference interpreter and of the engines built on it.

// oxlint-disable-next-line unicorn/custom-error-definition -- `GpuFault` is the name that callers, tests and error texts use
export class GpuFault extends Error {
  constructor(
    public pc: number,
    msg: string,
  ) {
    super(`gpu pc=0x${pc.toString(16)}: ${msg}`);
    this.name = 'GpuFault';
  }
}
