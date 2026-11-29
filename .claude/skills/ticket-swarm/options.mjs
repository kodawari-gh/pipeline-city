// Command line options.

/** The value after option `name`, or `def` when the option is missing. */
export function opt(a, name, def) {
  const i = a.indexOf(name);
  return i === -1 ? def : a[i + 1];
}
