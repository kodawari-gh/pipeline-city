// A fault of the reference interpreter.

// oxlint-disable-next-line unicorn/custom-error-definition -- `RefFault` is the name that callers, tests and error texts use
export class RefFault extends Error {
  constructor(
    public pc: number,
    msg: string,
  ) {
    super(`pc=0x${pc.toString(16)}: ${msg}`);
    this.name = 'RefFault';
  }
}
