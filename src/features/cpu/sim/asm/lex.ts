// The assembler's reading of one line of text: comments, operands, labels, numbers and strings (shared with the GPU assembler).

export class AsmError extends Error {
  constructor(
    public line: number,
    msg: string,
  ) {
    super(`line ${line}: ${msg}`);
    this.name = 'AsmError';
  }
}

export const LABEL_RE = /^[A-Za-z_.][\w.]*$/u;

/** Strip a `#` or `;` comment, ignoring those characters inside quotes. */
export function stripComment(s: string): string {
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (q !== null) {
      if (c === '\\') {
        i++;
      } else if (c === q) {
        q = null;
      }
    } else if (c === '"' || c === "'") {
      q = c;
    } else if (c === '#' || c === ';') {
      return s.slice(0, i);
    }
  }
  return s;
}

/** Split on commas outside quotes. */
export function splitOps(s: string): string[] {
  const out: string[] = [];
  let q: string | null = null;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (q !== null) {
      cur += c;
      if (c === '\\') {
        cur += s[++i] ?? '';
      } else if (c === q) {
        q = null;
      }
    } else if (c === '"' || c === "'") {
      q = c;
      cur += c;
    } else if (c === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  if (cur.trim() !== '' || out.length > 0) {
    out.push(cur.trim());
  }
  return out;
}

const ESC: Record<string, number> = { n: 10, t: 9, r: 13, '0': 0, '\\': 92, '"': 34, "'": 39 };

/** The bytes of a "quoted string" operand (no terminating zero). */
export function parseString(line: number, s: string): number[] {
  if (s.length < 2 || !s.startsWith('"') || !s.endsWith('"')) {
    throw new AsmError(line, `expected a "quoted string", got ${s}`);
  }
  const bytes: number[] = [];
  for (let i = 1; i < s.length - 1; i++) {
    let c = s.charAt(i);
    if (c === '\\') {
      c = s.charAt(++i);
      const e = ESC[c];
      if (e === undefined) {
        throw new AsmError(line, `unknown escape \\${c}`);
      }
      bytes.push(e);
    } else {
      const code = c.codePointAt(0) ?? 0;
      if (code > 127) {
        throw new AsmError(line, 'only ASCII is supported in strings');
      }
      bytes.push(code);
    }
  }
  return bytes;
}

/** Numeric literal (decimal, 0x, 0b, 'c') or null. */
export function parseNum(s: string): number | null {
  if (/^[-+]?(?:0x[0-9a-f]+|0b[01]+|\d+)$/iu.test(s)) {
    const neg = s.startsWith('-');
    const body = s.replace(/^[-+]/u, '');
    const v = Number(body);
    return neg ? -v : v;
  }
  const t = /^'(?<ch>\\.|[^\\])'$/u.exec(s)?.groups?.['ch'];
  if (t === undefined) {
    return null;
  }
  // Two units are an escape (a character outside the basic plane is two units too, and no escape).
  return t.length === 2 ? (ESC[t.charAt(1)] ?? null) : (t.codePointAt(0) ?? null);
}
