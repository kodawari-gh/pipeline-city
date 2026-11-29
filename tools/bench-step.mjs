// A timed log for a bench tool: every step logs its start and its end, and fails with its name after its own limit, so a stall shows as an
// error, not as silence.
import { setTimeout as sleep } from 'node:timers/promises';

const T0 = Date.now();

/** One line, after the seconds since the tool started. @param {string} m */
export function log(m) {
  console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`);
}

/** An error's message, its first line only. @param {unknown} e */
export function firstLine(e) {
  return (e instanceof Error ? e.message : String(e)).split('\n')[0] ?? '';
}

/**
 * @template T
 * @param {string} name
 * @param {number} ms the limit
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function step(name, ms, fn) {
  const s = Date.now();
  log(`${name} ...`);
  const done = new AbortController();
  const limit = async () => {
    await sleep(ms, undefined, { signal: done.signal });
    throw new Error(`"${name}" did not finish in ${ms / 1000} s`);
  };
  try {
    const result = await Promise.race([fn(), limit()]);
    log(`${name} ok (${((Date.now() - s) / 1000).toFixed(1)} s)`);
    return result;
  } catch (error) {
    log(`${name} FAILED: ${firstLine(error)}`);
    throw error;
  } finally {
    done.abort();
  }
}
