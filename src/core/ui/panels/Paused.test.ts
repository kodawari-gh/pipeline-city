// The Paused screen and the menu family (ticket #40; SPEC §5.10, §9, §10, §11.2; ACCEPTANCE 10).
// Written before src/core/ui/panels/Paused.ts exists: the Paused-screen tests fail until it lands. That module is loaded by a
// dynamic import, so the family and Space tests run on their own. Signatures assumed here:
//   PAUSE_SPINE: readonly string[]: the primary spine labels in order, Resume first, then the utilities.
//   PAUSED_ANNOUNCE: string: the screen-reader text on open, 'Paused. Clock stopped.'.
//   utilityLists(phone: boolean): { files, tools, help }: the labels of each utility list.
//   escTarget(layers: { list: boolean; menu: boolean }): 'list' | 'menu' | null: what one Esc closes (the inner list first).
//   Paused(): the screen's component. Its tree has a role="status" element and role="menuitem" rows.
// The menu family (state.ts) and the Space key (Hud.tsx PauseKey) exist already and are driven directly here.
import { batch, effect } from '@preact/signals';
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '@/worker/game/game';
import type { Snapshot } from '@/worker/protocol';
import type * as stateApi from '@/core/ui/state';
import type * as storeApi from '@/app/store';

const hooks = vi.hoisted(() => ({ effects: [] as (() => unknown)[] }));
// @ts-expect-error -- partial fake of the hooks: only the ones the component calls, with simpler signatures
vi.mock(import('preact/hooks'), () => ({
  useEffect: (fn: () => unknown) => {
    hooks.effects.push(fn);
  },
  useRef: () => ({ current: null }),
  useState: (v: unknown) => [
    v,
    () => {
      /* no-op */
    },
  ],
}));

interface Props extends Record<string, unknown> {
  children?: unknown;
  role?: string;
  onClick?: () => void;
  onKeyDown?: (e: { key: string; code: string; target: null; preventDefault: () => void }) => void;
}
interface VEl {
  type: unknown;
  props: Props;
}
type Component = () => unknown;
interface Key {
  type: 'keydown' | 'keyup';
  code: string;
  key: string;
  target: object;
  repeat: boolean;
  preventDefault: () => void;
}
type State = typeof stateApi;
type Store = typeof storeApi;

let st: State;
let store: Store;
let Hud: () => unknown;
let base: Snapshot;
let onPage: Set<string>;
let listeners: Record<string, ((e: Key) => void)[]>;

const isVEl = (v: unknown): v is VEl => typeof v === 'object' && v !== null && 'props' in v;
const isComponent = (v: unknown): v is Component => typeof v === 'function';

const elements = (v: unknown): VEl[] => {
  if (Array.isArray(v)) {
    return v.flatMap((child: unknown) => elements(child));
  }
  return isVEl(v) ? [v] : [];
};
function all(v: unknown): VEl[] {
  const out: VEl[] = [];
  for (const el of elements(v)) {
    out.push(el, ...all(el.props.children));
  }
  return out;
}
/** The text a rendered node shows, in order. */
function textOf(v: unknown): string {
  if (typeof v === 'string' || typeof v === 'number') {
    return String(v);
  }
  if (Array.isArray(v)) {
    return v.map((child: unknown) => textOf(child)).join('');
  }
  return isVEl(v) ? textOf(v.props.children) : '';
}
/** The first menu row of a tree whose text holds the label. */
const menuRow = (tree: unknown, label: string): VEl | undefined =>
  all(tree).find((el) => el.props.role === 'menuitem' && textOf(el.props.children).includes(label));

// The first import of the HUD transforms its whole module graph (over 1 s): done at load, so no test pays for it.
await import('@/core/ui/Hud');
await import('@/app/store');

const importPaused = async () => import('@/core/ui/panels/Paused');
/** Opens the Paused menu and returns the text of its Save now row. */
const saveRowText = async (): Promise<string> => {
  const P = await importPaused();
  st.gameMenuOpen.value = true;
  const row = menuRow(P.Paused(), 'Save now');
  expect(row, 'a Save now row').toBeDefined();
  assert.exists(row);
  return textOf(row.props.children);
};

beforeEach(async () => {
  vi.resetModules();
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
  onPage = new Set();
  vi.stubGlobal('document', {
    activeElement: null,
    querySelector: (sel: string) => (sel.split(',').some((part) => onPage.has(part.trim())) ? {} : null),
    documentElement: {
      setAttribute: () => {
        /* no-op */
      },
      style: {
        setProperty: () => {
          /* no-op */
        },
      },
      classList: {
        toggle: () => {
          /* no-op */
        },
        add: () => {
          /* empty */
        },
        remove: () => {
          /* empty */
        },
      },
    },
  });
  listeners = {};
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: Key) => void) => {
      (listeners[type] ??= []).push(fn);
    },
    removeEventListener: () => {
      /* no-op */
    },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {
        /* no-op */
      },
    }),
  });
  hooks.effects = [];
  ({ Hud } = await import('@/core/ui/Hud'));
  st = await import('@/core/ui/state');
  store = await import('@/app/store');
  base = new Game({ seed: 7 }).snapshot();
  store.snapshot.value = base;
});

/** Calls the HUD's PauseKey child by hand, so its window key listeners are added. */
function mountPauseKey(): void {
  const pk = all(Hud()).find((el) => typeof el.type === 'function' && el.type.name === 'PauseKey');
  expect(pk, 'PauseKey is in the HUD').toBeDefined();
  hooks.effects = [];
  assert.exists(pk);
  assert(isComponent(pk.type), 'PauseKey is a component');
  pk.type();
  for (const fn of hooks.effects) {
    fn();
  }
}
const press = (type: 'keydown' | 'keyup'): void => {
  const e: Key = {
    type,
    code: 'Space',
    key: ' ',
    target: { tagName: 'BODY', isContentEditable: false },
    repeat: false,
    preventDefault: () => {
      /* no-op */
    },
  };
  for (const fn of listeners[type] ?? []) {
    fn(e);
  }
};
const speed = () => store.speed.value;

describe('the menu family holds the clock as one holder', () => {
  it('Paused, Settings, Paused and Resume: the clock stops once and restarts once, at its speed', () => {
    store.setSpeed(2);
    const seen: number[] = [];
    const stop = effect(() => {
      seen.push(store.speed.value);
    });
    st.gameMenuOpen.value = true;
    expect(speed()).toBe(0);
    // The Paused Settings row: the menu closes and Settings opens in one batch, so the clock is never released between them.
    batch(() => {
      st.gameMenuOpen.value = false;
      st.openSettings('paused');
    });
    expect(speed()).toBe(0);
    expect(st.holdActive.value).toBe(true);
    st.closeSettings();
    expect(st.gameMenuOpen.value).toBe(true);
    expect(speed()).toBe(0);
    st.gameMenuOpen.value = false;
    expect(speed()).toBe(2);
    stop();
    expect(seen, 'no speed change between the menu and Settings').toStrictEqual([2, 0, 2]);
  });

  it('Paused, Controls and back to Paused: the clock stays stopped and one holder stays on', () => {
    store.setSpeed(2);
    st.gameMenuOpen.value = true;
    st.openControlsFromMenu();
    expect(speed()).toBe(0);
    expect(st.holdActive.value).toBe(true);
    st.closeControls();
    expect(st.gameMenuOpen.value).toBe(true);
    expect(speed()).toBe(0);
    expect(st.holdActive.value).toBe(true);
  });
});

describe('Space while the menu is open', () => {
  it('does not resume a clock that the menu stopped, and does not toggle it', () => {
    store.setSpeed(2);
    st.gameMenuOpen.value = true;
    mountPauseKey();
    press('keydown');
    press('keyup');
    expect(speed(), 'Space must not resume the game').toBe(0);
    expect(st.gameMenuOpen.value).toBe(true);
  });

  it('does not resume while Controls opened from Paused is open', () => {
    store.setSpeed(2);
    st.gameMenuOpen.value = true;
    st.openControlsFromMenu();
    mountPauseKey();
    press('keydown');
    press('keyup');
    expect(speed()).toBe(0);
    expect(st.controlsOpen.value).toBe(true);
  });
});

describe('the Save now row while a save is in flight (SPEC 5.10)', () => {
  it('shows "saving" while pending and "saved" once it completes', async () => {
    store.autosaveAt.value = Date.now() - 10_000;
    store.saving.value = true;
    await expect(saveRowText()).resolves.toMatch(/saving/u);
    store.saving.value = false;
    const after = await saveRowText();
    expect(after).toMatch(/saved/u);
    expect(after).not.toMatch(/saving/u);
  });
});

describe('Enter activates and Space does nothing on the open menu', () => {
  it('Resume closes the menu on activation; Space on the menu layer is not handled as a key', async () => {
    const P = await importPaused();
    st.gameMenuOpen.value = true;
    const tree = P.Paused();
    const layer = all(tree).find((el) => typeof el.props.onKeyDown === 'function');
    let prevented = false;
    layer?.props.onKeyDown?.({
      key: ' ',
      code: 'Space',
      target: null,
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented, 'the menu does not act on Space').toBe(false);
    expect(st.gameMenuOpen.value).toBe(true);
    const resume = menuRow(tree, 'Resume');
    expect(resume?.props.onClick, 'Resume is a button, so Enter clicks it').toBeTypeOf('function');
    assert.exists(resume?.props.onClick);
    resume.props.onClick();
    expect(st.gameMenuOpen.value).toBe(false);
  });
});

describe('Esc closes the inner layer first', () => {
  it('with a utility list open, Esc closes the list and Paused stays open', async () => {
    const P = await importPaused();
    expect(P.escTarget({ list: true, menu: true })).toBe('list');
  });

  it('with no list open, Esc closes Paused', async () => {
    const P = await importPaused();
    expect(P.escTarget({ list: false, menu: true })).toBe('menu');
  });

  it('with nothing open, Esc takes no action here', async () => {
    const P = await importPaused();
    expect(P.escTarget({ list: false, menu: false })).toBeNull();
  });
});

describe('the Paused screen', () => {
  it('the spine lists Resume first, then Save now, Settings, Controls, Main menu, then Files, Tools and Help', async () => {
    const P = await importPaused();
    expect(P.PAUSE_SPINE.slice(0, 5)).toStrictEqual(['Resume', 'Save now', 'Settings', 'Controls', 'Main menu']);
    expect(P.PAUSE_SPINE.slice(5)).toStrictEqual(['Files', 'Tools', 'Help']);
  });

  it('the first menu row rendered is Resume', async () => {
    const P = await importPaused();
    st.gameMenuOpen.value = true;
    const rows = all(P.Paused()).filter((el) => el.props.role === 'menuitem');
    expect(rows.length).toBeGreaterThan(0);
    assert.exists(rows[0]);
    expect(textOf(rows[0].props.children)).toContain('Resume');
  });

  it('opening it announces "Paused. Clock stopped." as a status', async () => {
    const P = await importPaused();
    expect(P.PAUSED_ANNOUNCE).toBe('Paused. Clock stopped.');
    st.gameMenuOpen.value = true;
    const status = all(P.Paused()).find((el) => el.props.role === 'status');
    expect(status, 'a role="status" element on open').toBeDefined();
    assert.exists(status);
    expect(textOf(status.props.children)).toBe('Paused. Clock stopped.');
  });
});

describe("every item of today's menu has a place in Files, Tools or Help", () => {
  it('Files holds Export game, Import game and New game', async () => {
    const P = await importPaused();
    const { files } = P.utilityLists(false);
    for (const item of ['Export game', 'Import game', 'New game']) {
      expect(files).toContain(item);
    }
  });

  it("Tools holds Stats, Trace and Levels (today's labels, with the toggled wording)", async () => {
    const P = await importPaused();
    const tools = P.utilityLists(false).tools.map((t) => t.toLowerCase());
    for (const item of ['stats', 'trace', 'levels']) {
      expect(tools.some((t) => t.includes(item))).toBe(true);
    }
  });

  it('Help holds Replay tutorial and Show hints again', async () => {
    const P = await importPaused();
    const { help } = P.utilityLists(false);
    expect(help).toContain('Replay tutorial');
    expect(help).toContain('Show hints again');
  });

  it('Settings and Controls stay on the spine, not in a utility list', async () => {
    const P = await importPaused();
    const L = P.utilityLists(false);
    expect(P.PAUSE_SPINE).toContain('Settings');
    expect(P.PAUSE_SPINE).toContain('Controls');
    expect([...L.files, ...L.tools, ...L.help]).not.toContain('Controls');
  });

  it('the phone Tools list adds Zoom slow and the HUD segments (OS, net, power bill, machine state)', async () => {
    const P = await importPaused();
    const desktop = P.utilityLists(false).tools;
    const phone = P.utilityLists(true).tools;
    expect(desktop.some((t) => /zoom slow/iu.test(t))).toBe(false);
    expect(phone.some((t) => /zoom slow/iu.test(t))).toBe(true);
    expect(phone.some((t) => /^OS\b/u.test(t))).toBe(true);
    expect(phone.length).toBeGreaterThan(desktop.length);
  });
});
