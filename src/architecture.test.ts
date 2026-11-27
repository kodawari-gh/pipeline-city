// Layer rules of the feature-first layout (see src/features/CLAUDE.md). Reads source text only.
// @ts-expect-error -- no @types/node in this project: the import is untyped (tests only)
import * as fsMod from 'node:fs';
// @ts-expect-error -- no @types/node in this project: the import is untyped (tests only)
import * as urlMod from 'node:url';
import { assert, describe, expect, it } from 'vitest';

interface DirEntry {
  name: string;
  isDirectory: () => boolean;
}
interface NodeUrl {
  fileURLToPath: (url: URL) => string;
}
interface NodeFs {
  readdirSync: (path: string, options: { withFileTypes: true }) => DirEntry[];
  readFileSync: (path: string, encoding: 'utf8') => string;
}
const isNodeUrl = (mod: unknown): mod is NodeUrl => typeof mod === 'object' && mod !== null && 'fileURLToPath' in mod;
const isNodeFs = (mod: unknown): mod is NodeFs => typeof mod === 'object' && mod !== null && 'readFileSync' in mod;
assert(isNodeUrl(urlMod), 'node:url loads');
assert(isNodeFs(fsMod), 'node:fs loads');
const fs = fsMod;
const SRC: string = urlMod.fileURLToPath(new URL('./', import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}${e.name}`;
    if (e.isDirectory()) {
      walk(`${p}/`, out);
    } else if (e.name.endsWith('.ts') || e.name.endsWith('.tsx')) {
      out.push(p.slice(SRC.length));
    }
  }
  return out;
}

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(?<quote>['"])(?<spec>[^'"]+)\k<quote>/gu;

/** Repo-relative (under src/) target of a relative or `@/` import, or null for a package. */
function target(file: string, spec: string): string | null {
  if (spec.startsWith('@/')) {
    return spec.slice(2);
  }
  if (!spec.startsWith('.')) {
    return null;
  }
  const parts = file.split('/').slice(0, -1);
  for (const s of spec.split('/')) {
    if (s === '..') {
      parts.pop();
    } else if (s !== '.') {
      parts.push(s);
    }
  }
  return parts.join('/');
}

const isSim = (f: string) => /^(?:worker|core\/sim|features\/[^/]+\/sim)\//u.test(f);
const isTest = (f: string) => /\.test\.tsx?$/u.test(f) || f.endsWith('/testkit.ts') || f.endsWith('/testdata.ts');
const files = walk(SRC).filter((f) => f !== 'architecture.test.ts');

function offenders(pick: (f: string) => boolean, bad: (t: string, spec: string) => boolean): string[] {
  const out: string[] = [];
  for (const f of files.filter((x) => pick(x) && !isTest(x))) {
    const text = fs.readFileSync(`${SRC}${f}`, 'utf8');
    for (const m of text.matchAll(IMPORT)) {
      const spec = m.groups?.['spec'];
      assert.exists(spec);
      if (bad(target(f, spec) ?? '', spec)) {
        out.push(`${f} -> ${spec}`);
      }
    }
  }
  return out;
}

/** True when an import of sim code reaches render, ui or app code, or a DOM library. */
const breaksSimLayer = (t: string, spec: string): boolean =>
  /(?:^|\/)(?:render|ui)\//u.test(t) || t.startsWith('app/') || /^(?:pixi\.js|preact)/u.test(spec);

const BASELINE = 82;

describe('architecture', () => {
  it('sim code imports no render, ui or app code and no DOM libraries', () => {
    const bad = offenders(isSim, breaksSimLayer);
    expect(bad).toStrictEqual([]);
  });

  // Known debt: core hubs (render/live, render/interact, sim/machine, ui/Hud) wire up features.
  // The count may only go down.
  it('core imports of feature code do not grow', () => {
    const bad = offenders(
      (f) => f.startsWith('core/'),
      (t) => t.startsWith('features/'),
    );
    expect(bad.length).toBeLessThanOrEqual(BASELINE);
  });
});
