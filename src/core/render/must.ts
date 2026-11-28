// Checks for data the render code relies on.

/** The value, or an error that names it. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`render: no ${what}`);
  }
  return value;
}
