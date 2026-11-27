// Load file (ticket #37; SPEC §5.5). A readable file opens the Load confirm screen and starts nothing until the player answers it. An
// unreadable file gives no question and a toast. Written before the coder's changes: the first rule fails until they land.
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '@/worker/game/game';
import type * as storeApi from '@/app/store';
import type * as loadgameApi from '@/core/ui/panels/loadgame';

vi.mock(import('@/app/store'), async (importOriginal) => ({
  ...(await importOriginal<typeof storeApi>()),
  startSim: vi.fn<typeof storeApi.startSim>(),
}));
vi.mock(import('../leave'), () => ({ leaveGame: vi.fn<() => void>() }));

let loadFromFile: typeof loadgameApi.loadFromFile;
let store: typeof storeApi;

beforeEach(async () => {
  vi.resetModules();
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
  ({ loadFromFile } = await import('@/core/ui/panels/loadgame'));
  store = await import('@/app/store');
  store.autosaveOffer.value = null;
  store.lastError.value = null;
});

const goodFile = () =>
  new File([JSON.stringify(new Game({ seed: 7 }).toSave())], 'save.json', {
    type: 'application/json',
  });

describe('Load file', () => {
  it('an unreadable file starts nothing and says why in the toast', async () => {
    await loadFromFile(new File(['not json'], 'bad.json', { type: 'application/json' }));
    expect(vi.mocked(store.startSim)).not.toHaveBeenCalled();
    expect(store.lastError.value).toMatch(/not a Pipeline City save/u);
  });

  it('a readable file starts nothing until the Load confirm screen is answered (no autosave)', async () => {
    await loadFromFile(goodFile());
    expect(vi.mocked(store.startSim)).not.toHaveBeenCalled();
  });

  it('a readable file starts nothing until the Load confirm screen is answered (with an autosave)', async () => {
    // oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-type-assertion -- the store reads an autosave as JSON gives it back, in the shape it was given
    store.autosaveOffer.value = JSON.parse(JSON.stringify(new Game({ seed: 3 }).toSave())) as ReturnType<
      Game['toSave']
    >;
    await loadFromFile(goodFile());
    expect(vi.mocked(store.startSim)).not.toHaveBeenCalled();
  });
});

// Corrupt or incompatible save (ticket #45): no Load confirm screen opens, the game does not start, and the player stays on the menu with a
// plain message that says what to do next.
describe('a corrupt or incompatible save file', () => {
  const badFiles = {
    'not JSON': 'not json',
    'JSON of the wrong shape': '{"version": 99}',
  };
  const cases = Object.entries(badFiles).map(([name, body]) => ({ name, body }));
  it.each(cases)('($name) opens no Load confirm screen and starts nothing', async ({ body }) => {
    const { loadOffer } = await import('@/core/ui/panels/loadgame');
    await loadFromFile(new File([body], 'bad.json', { type: 'application/json' }));
    expect(loadOffer.value).toBeNull();
    expect(vi.mocked(store.startSim)).not.toHaveBeenCalled();
  });

  it.each(cases)('($name) shows a plain message with a way forward, not the raw error', async ({ body }) => {
    const { friendlyError } = await import('@/core/ui/logic');
    await loadFromFile(new File([body], 'bad.json', { type: 'application/json' }));
    assert.exists(store.lastError.value);
    const shown = friendlyError(store.lastError.value);
    expect(shown).not.toMatch(/^Not now:/u);
    expect(shown).toMatch(/pick|choose|another|menu|try/iu);
  });
});

// A bad file while a game is on screen ends the game, so the player is back at the main menu (ticket #45). With no game running, nothing ends.
/** A save file the game cannot read. */
const bad = () => new File(['not json'], 'bad.json', { type: 'application/json' });
describe('a bad save file and the main menu', () => {
  it('returns the player to the menu when a game is running', async () => {
    const { leaveGame } = await import('../leave');
    store.snapshot.value = new Game({ seed: 7 }).snapshot();
    await loadFromFile(bad());
    expect(vi.mocked(leaveGame)).toHaveBeenCalledOnce();
  });

  it('does not end anything when no game is running', async () => {
    const { leaveGame } = await import('../leave');
    store.snapshot.value = null;
    await loadFromFile(bad());
    expect(vi.mocked(leaveGame)).not.toHaveBeenCalled();
  });
});
