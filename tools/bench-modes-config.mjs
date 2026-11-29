// The command line of `tools/bench-modes.mjs` (its header lists the flags), read once, and the fixed tables behind it.

/** `--device`: CSS width, CSS height, DPR. @type {ReadonlyMap<string, [number, number, number]>} */
const DEVICES = new Map([
  ['phone', [412, 915, 2.6]],
  ['razr', [411, 914, 2.625]],
  ['razr-plus', [411, 914, 2.625]],
  ['razr-ultra', [408, 905, 3]],
  ['razr-fold', [1004, 967, 2.2]],
  ['razr-fold-folded', [485, 997, 2.225]],
]);

/** The stored graphics of each preset, in the order of the names in `PRESETS`. */
const PRESET_ROWS = /** @type {const} */ ([
  ['low', 0.6, 0, 0, 0, 1, 4, 0, 0, 2, 0, 0],
  ['medium', 0.75, 2, 0, 1, 2, 4, 1, 1, 4, 1, 1],
  ['high', 1, 4, 2, 2, 3, 0, 1, 2, 8, 2, 2],
  ['ultra', 1, 8, 3, 2, 4, 0, 1, 3, 16, 3, 2],
]);

export const PRESETS = new Map(
  PRESET_ROWS.map(
    ([name, scale, msaa, ao, bloom, shadows, lights, lightShadows, textures, filtering, live, particles]) => [
      name,
      { scale, msaa, ao, bloom, shadows, lights, lightShadows, textures, filtering, live, particles },
    ],
  ),
);

const args = process.argv.slice(2);
const flag = (/** @type {string} */ n, /** @type {string} */ d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : (args[i + 1] ?? '');
};
const has = (/** @type {string} */ n) => args.includes(`--${n}`);

export const OUT = args.find((a, i) => a.endsWith('.json') && !(args[i - 1] ?? '').startsWith('--'));
// `--device`: a phone's Chrome viewport (CSS px) and DPR; implies `--phone`. razr: Motorola razr 2025 (1080x2640 panel, 420 dpi in its user agent, so
// DPR 2.625 and a 411x1006 CSS screen, less about 92 px of status, address and gesture bars). razr-plus: razr+ 2025, the same panel (its density
// assumed the same). razr-ultra: razr ultra 2025, 1224x2992 panel, density not published (480 dpi, DPR 3, assumed). razr-fold: the razr fold's inner
// screen unfolded, 1004x967 CSS px measured on the owner's phone; DPR 2.2 is an ASSUMPTION (2232 px panel width / 1004 is about 2.22; 2.625 would make
// 2636 px, wider than the panel) until the real devicePixelRatio is reported. razr-fold-folded: the same phone folded (the cover screen), 485x997 CSS px
// at DPR 2.225 (an ASSUMPTION: the owner's Chrome canvas is 727x1495 at 485x997 CSS, and `pixelRatio` caps dpr at 2, so any dpr of 2 or more gives that
// same canvas; 2.225 is the unfolded razr-fold's value, assumed again until the real devicePixelRatio is reported). Default phone: 412x915 at 2.6.
export const DEVICE = flag('device', has('phone') ? 'phone' : '');
export const PHONE = DEVICE !== '';
const size = DEVICES.get(DEVICE);
if (PHONE && size === undefined) {
  throw new Error(`--device: one of ${[...DEVICES.keys()].join(', ')}`);
}
export const [W, H, DPR] = size ?? [1920, 1080, 1];
// `--tier low|medium|high`: that tier's settings, set in the page (`setTier`) with the frame limit off, so the frame time shows the headroom.
// `--keep-limit` (with `--tier`): keep that tier's own frame limit, so a cap shows in the FPS
export const TIER = flag('tier', '');
export const KEEP = has('keep-limit');
// `--views idle,zoom,late`: the views to measure. `late`: the frames 40 s after the last input (the pointer pokes stop for it; a build with a no-input cap drops to 30 here, the current build does not)
export const VIEWS = flag('views', 'idle,zoom').split(',');
if (VIEWS.some((v) => !['idle', 'zoom', 'late'].includes(v))) {
  throw new Error('--views: one of idle, zoom, late');
}
export const BUDGET = 1000 / 60;
export const THROTTLE = Number(flag('throttle', PHONE ? '4' : '1'));
export const MS = Number(flag('ms', '3500'));
// `--query "a=b&c=d"`: the page's query, e.g. `citycuts=far,fleet` to bench the Low city cuts one by one (`outside/detail.ts`)
const QUERY = flag('query', '');
const envPort = process.env.PORT ?? '';
export const PORT = Number(envPort === '' ? 5196 : envPort);
export const URL_BASE = `http://localhost:${PORT}/${QUERY === '' ? '' : `?${QUERY}`}`;
export const PRESET_NAMES = flag('presets', 'low,medium,high').split(',');
// `--tier` sets that tier in every page (`setTier`), so each row is that tier whatever its preset label says (the page's boot-time build is the
// preset's, its live settings and every Low cut are the tier's). Rows that differ by preset need no `--tier`: the stored presets already have the limit off.
if (TIER !== '' && PRESET_NAMES.length > 1) {
  throw new Error(
    '--tier runs every row at that tier: give one --presets value with it, or drop --tier to compare presets',
  );
}
export const MODES = flag('modes', 'menu,gallery,build').split(',');

export const FF = has('firefox');
// the CPU slow-down that is applied: Firefox has no CDP session, so none (the label says so)
export const CPU = FF ? 1 : THROTTLE;
export const CPU_LABEL = FF ? '1 (firefox: not throttled)' : String(THROTTLE);
