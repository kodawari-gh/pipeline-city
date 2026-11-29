// The flags and the tables of `tools/bench-groups.mjs` (that file's header says what each one is).

const args = process.argv.slice(2);
const flag = (/** @type {string} */ name, /** @type {string} */ fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

/** The JSON file to write, if one is named. */
export const OUT = args.find((a, i) => a.endsWith('.json') && !(args[i - 1] ?? '').startsWith('--'));

/** Each device: CSS width, CSS height, DPR. @type {Map<string, [number, number, number]>} */
const DEVICES = new Map([
  ['desktop', [1920, 1080, 1]],
  ['phone', [412, 915, 2.6]],
  ['razr', [411, 914, 2.625]],
  ['razr-fold', [1004, 967, 2.2]],
  ['razr-fold-folded', [485, 997, 2.225]],
]);
export const DEVICE = flag('device', 'razr-fold-folded') ?? '';
const size = DEVICES.get(DEVICE);
if (!size) {
  throw new Error(`--device: one of ${[...DEVICES.keys()].join(', ')}`);
}
export const [W, H, DPR] = size;
export const TOUCH = DEVICE !== 'desktop';

/** @typedef {import('@/app/graphics').Preset} Preset */
/** The settings of each preset. @type {[Preset, Record<string, number>][]} */
const PRESETS = [
  [
    'low',
    {
      scale: 0.6,
      msaa: 0,
      ao: 0,
      bloom: 0,
      shadows: 1,
      lights: 4,
      lightShadows: 0,
      textures: 0,
      filtering: 2,
      live: 0,
      particles: 0,
    },
  ],
  [
    'medium',
    {
      scale: 0.75,
      msaa: 2,
      ao: 0,
      bloom: 1,
      shadows: 2,
      lights: 4,
      lightShadows: 1,
      textures: 1,
      filtering: 4,
      live: 1,
      particles: 1,
    },
  ],
  [
    'high',
    {
      scale: 1,
      msaa: 4,
      ao: 2,
      bloom: 2,
      shadows: 3,
      lights: 0,
      lightShadows: 1,
      textures: 2,
      filtering: 8,
      live: 2,
      particles: 2,
    },
  ],
  [
    'ultra',
    {
      scale: 1,
      msaa: 8,
      ao: 3,
      bloom: 2,
      shadows: 4,
      lights: 0,
      lightShadows: 1,
      textures: 3,
      filtering: 16,
      live: 3,
      particles: 2,
    },
  ],
];
const presetName = flag('preset', 'low');
const chosen = PRESETS.find(([name]) => name === presetName);
if (!chosen) {
  throw new Error(`--preset: one of ${PRESETS.map(([name]) => name).join(', ')}`);
}
export const [PRESET, GRAPHICS] = chosen;

export const VIEWS = (flag('views', 'idle,zoom') ?? '').split(',');
for (const v of VIEWS) {
  if (!['idle', 'zoom'].includes(v)) {
    throw new Error('--views: idle, zoom');
  }
}
export const MS = Number(flag('ms', '3500'));
export const THROTTLE = Number(flag('throttle', '1'));
export const TOP = Number(flag('top', '20'));
const envPort = process.env.PORT ?? '';
export const PORT = Number(envPort === '' ? '5197' : envPort);
export const URL_BASE = `http://localhost:${PORT}/`;
