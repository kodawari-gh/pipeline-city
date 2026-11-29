/** A descriptor the card cannot run: the launch ends with a Kernel fault. */
export class NpuFaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NpuFaultError';
  }
}
