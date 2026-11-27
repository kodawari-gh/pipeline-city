// The command line, the viewports and the fixed values of `tools/menu-matrix.mjs` (that file's header says what each one is).
import path from 'node:path';

const args = process.argv.slice(2);

export const PROD = args.includes('--prod');
/** Firefox (WebGL forced on, as shot.mjs) instead of Chrome. */
export const FIREFOX = args.includes('--firefox');

const envPort = process.env.PORT ?? '';
export const PORT = Number(envPort === '' ? 5199 : envPort);
export const url = `http://localhost:${PORT}/`;
export const outDir = path.resolve(
  args.find((a) => !a.startsWith('--')) ?? (PROD ? 'menu-matrix-prod' : 'menu-matrix'),
);

export const VIEWPORTS = [
  { w: 1920, h: 1080, name: 'desktop' },
  { w: 390, h: 844, name: 'phone' },
  { w: 360, h: 800, name: 'phone-small' },
  { w: 412, h: 915, name: 'phone-large' },
  { w: 844, h: 390, name: 'landscape' },
];

export const SAVE_KEY = 'pipeline-city.autosave';
export const SAVE_AT_KEY = 'pipeline-city.autosave.at';
/** `--c-bad`, #ff5a78. */
export const RED = 'rgb(255, 90, 120)';
