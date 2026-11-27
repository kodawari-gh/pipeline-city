import { signal } from '@preact/signals';

// The baked pictures of the Start list in Build my PC (`tools/buildstills.mjs` takes them from the stage to `public/stills/builds/`). Their list is a small
// manifest: each key's file hash, so a new bake is a new URL. Until it is in (or when it is not there) a row keeps its icon.

const DIR = `${import.meta.env.BASE_URL}stills/builds/`;

/** Each baked picture's file hash by start key; null while the list loads, `{}` when there is none. */
const buildStills = signal<Record<string, string> | null>(null);
let asked = false;

const isHashes = (v: unknown): v is Record<string, string> =>
  typeof v === 'object' && v !== null && Object.values(v).every((h) => typeof h === 'string');

/** The manifest's hashes, or `{}` when it is not there or not readable. */
async function fetchStills(): Promise<Record<string, string>> {
  try {
    const r = await fetch(`${DIR}manifest.json`);
    if (!r.ok) {
      return {};
    }
    const manifest: unknown = await r.json();
    return typeof manifest === 'object' && manifest !== null && 'stills' in manifest && isHashes(manifest.stills)
      ? manifest.stills
      : {};
  } catch {
    return {};
  }
}

async function showStills(): Promise<void> {
  buildStills.value = await fetchStills();
}

/** Load the list of the baked pictures (once). */
export function loadBuildStills(): void {
  if (asked || typeof document === 'undefined') {
    return;
  }
  asked = true;
  void showStills();
}

/** The URL of a start's picture (`START_KEYS`), or null while the list loads and when the start has none. Reads a signal: a component that calls it redraws when the list is in. */
export function buildStillUrl(key: string): string | null {
  const hash = buildStills.value?.[key];
  return hash !== undefined && hash !== '' ? `${DIR}${key}.webp?${hash}` : null;
}
