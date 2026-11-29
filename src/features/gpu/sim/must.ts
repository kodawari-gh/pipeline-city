// Checks that replace non-null assertions in the GPU code.

/** The default of a switch over every member of a union: the compiler rejects a member left out. */
export function unreachable(value: never, what: string): never {
  throw new Error(`gpu: unknown ${what} ${JSON.stringify(value)}`);
}

/** `value`, or a thrown error that names `what` was missing: for values an invariant guarantees. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`gpu: no ${what}`);
  }
  return value;
}
