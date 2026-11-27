// The flags of `tools/bench3d.mjs` (that file's header says what each one is).

const args = process.argv.slice(2);
const flag = (/** @type {string} */ name, /** @type {string} */ fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : (args[i + 1] ?? fallback);
};
const has = (/** @type {string} */ name) => args.includes(`--${name}`);

/** The JSON file to write. Empty: none is named. */
export const OUT = args.find((a, i) => a.endsWith('.json') && !(args[i - 1] ?? '').startsWith('--')) ?? '';

/** The viewport, in CSS px. */
export const [W = Number.NaN, H = Number.NaN] = flag('size', '1920x1080').split('x').map(Number);
export const DPR = Number(flag('dpr', '1'));
export const LOW = has('lowpower');
/** How many of the hottest functions a scenario prints. */
export const TOP = Number(flag('top', '6'));
/** The scenarios to run: parts of their names. Empty: all. */
export const ONLY = flag('only', '')
  .split(',')
  .filter((o) => o !== '');
export const PRESET = flag('preset', '');
/** The preset's name in the report. */
export const PRESET_NAME = flag('preset', 'default');
export const SCALE = flag('scale', '');
export const GPU_RE = flag('gpu', '');
export const BASELINE = flag('baseline', '');
export const NEED_TIMERS = has('need-timers');
export const PROFILE = !has('no-profile');
export const NO_VSYNC_OFF = has('no-vsync-off');

const envPort = process.env.PORT ?? '';
export const PORT = Number(envPort === '' ? 5197 : envPort);
export const GAME_URL = `http://localhost:${PORT}/?3d${LOW ? '&lowpower' : ''}`;
