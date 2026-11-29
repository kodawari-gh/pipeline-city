// Gallery acceptance, browser side (ticket #42; ACCEPTANCE §3 "08 Gallery" and §1). These criteria need a real browser and a real GPU, so the
// node test run checks the browser script's source: a script under tools/ that opens the Gallery (its dialog, `.gallery`), and in which the
// Gallery check runs over the viewports list. The look itself (no navy in a screenshot, the screenshots of dev and prod) is checked by hand
// with `npm run shot` and `node tools/menu-matrix.mjs`; the tests here only pin that the tooling covers it.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TOOLS = fileURLToPath(new URL('.', import.meta.url));

/** The browser scripts under tools/ that open the Gallery (its dialog or its root class). */
const galleryScripts = (): { file: string; src: string }[] =>
  readdirSync(TOOLS)
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => ({
      file: path.join(TOOLS, f),
      src: readFileSync(path.join(TOOLS, f), 'utf8'),
    }))
    .filter((s) => /['"]\.gallery['"]|aria-label=['"]Gallery['"]|\.gal-main/u.test(s.src));

/** The viewport entries of a script, as `{ w: 1920, h: 1080, ... }` in either order of the keys. */
const viewportsOf = (src: string): { w: number; h: number }[] => [
  ...[...src.matchAll(/\{[^{}]*\bw:\s*(?<w>\d+)[^{}]*\bh:\s*(?<h>\d+)[^{}]*\}/gu)].map((m) => ({
    w: Number(m.groups?.['w']),
    h: Number(m.groups?.['h']),
  })),
  ...[...src.matchAll(/\{[^{}]*\bh:\s*(?<h>\d+)[^{}]*\bw:\s*(?<w>\d+)[^{}]*\}/gu)].map((m) => ({
    w: Number(m.groups?.['w']),
    h: Number(m.groups?.['h']),
  })),
];

/** At least four viewports, the desktop and the phone reference among them. */
const coversViewports = (src: string): boolean => {
  const vp = viewportsOf(src);
  return vp.length >= 4 && vp.some((v) => v.w === 1920 && v.h === 1080) && vp.some((v) => v.w === 390 && v.h === 844);
};

const savesShot = (src: string): boolean => /gallery[^\n]{0,80}\.png|\.png[^\n]{0,80}gallery/iu.test(src);

const servesProd = (src: string): boolean =>
  /--prod\b|PROD\b/u.test(src) && /vite['"],\s*['"]preview|'preview'/u.test(src);

describe('Gallery acceptance, browser script (#42)', () => {
  it('covers Gallery in the four viewports: the desktop and the phone reference among them', () => {
    const scripts = galleryScripts();
    expect(scripts, 'a tools/ script opens the Gallery').not.toHaveLength(0);
    const covered = scripts.some(({ src }) => coversViewports(src));
    expect(covered, 'a Gallery script runs over at least four viewports, 1920 x 1080 and 390 x 844 among them').toBe(
      true,
    );
  });

  it('saves Gallery screenshots for the dev server and for the production build (--prod)', () => {
    const scripts = galleryScripts();
    expect(scripts, 'a tools/ script opens the Gallery').not.toHaveLength(0);
    const saves = scripts.some(({ src }) => savesShot(src));
    const prod = scripts.some(({ src }) => servesProd(src));
    expect(saves, 'the Gallery check saves a .png').toBe(true);
    expect(prod, 'the script can serve the production build (vite preview) for --prod').toBe(true);
  });
});
