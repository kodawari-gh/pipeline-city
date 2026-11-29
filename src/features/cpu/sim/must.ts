/** The default of a switch over every member of a union: the compiler rejects a member left out. */
export function unreachable(value: never, what: string): never {
  throw new Error(`cpu: unknown ${what} ${JSON.stringify(value)}`);
}

/** The value, or an error that names it: for data the CPU code relies on. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`cpu: no ${what}`);
  }
  return value;
}
