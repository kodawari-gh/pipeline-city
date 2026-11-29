// Space on the Settings screen opened from the paused game (ticket #38). The node test run has no DOM, so Hud is called as a
// plain function: its PauseKey child is found in the tree and called, its effect is captured and run by hand, and the window
// key listeners that effect adds are the ones a player's Space reaches.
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

interface VEl {
  type: unknown;
  props: { children?: Node; [key: string]: unknown };
}
type Node = VEl | string | number | boolean | null | undefined | Node[];
interface Key {
  type: 'keydown' | 'keyup';
  code: string;
  key: string;
  target: object;
  repeat: boolean;
  preventDefault: () => void;
}

const elements = (v: Node): VEl[] => {
  if (Array.isArray(v)) {
    return v.flatMap((child) => elements(child));
  }
  if (typeof v === 'object' && v !== null && 'props' in v) {
    return [v];
  }
  return [];
};
function all(v: Node): VEl[] {
  const out: VEl[] = [];
  for (const el of elements(v)) {
    out.push(el, ...all(el.props.children));
  }
  return out;
}
/** An element whose type is a function: a component the test can call by hand. */
interface ComponentEl extends VEl {
  type: () => unknown;
}
const isNamed = (el: VEl, name: string): el is ComponentEl => typeof el.type === 'function' && el.type.name === name;

/** Compound selectors that match an element on the fake page. The stub document answers querySelector by checking the real selector list. */
let onPage: Set<string>;
let Hud: () => Node;
let st: typeof stateApi;
let store: typeof storeApi;
let base: Snapshot;
let listeners: Record<string, ((e: Key) => void)[]>;

// (the first load of the HUD's module graph takes about 1 s: it goes with the file's load, not with the first test)
await import('@/core/ui/Hud');
await import('@/app/store');

beforeEach(async () => {
  vi.resetModules();
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
  // The HUD's document reads are PauseKey's. Nothing is on the page at first, so a Space reaches the pause.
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
  const pk = all(Hud()).find((el): el is ComponentEl => isNamed(el, 'PauseKey'));
  expect(pk, 'PauseKey is in the HUD').toBeDefined();
  hooks.effects = [];
  assert.exists(pk);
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

describe('Space on the Settings screen opened from the paused game', () => {
  it('pauses the running game when nothing is open (the key works)', () => {
    store.setSpeed(2);
    mountPauseKey();
    press('keydown');
    expect(speed()).toBe(0);
  });

  it('does not toggle the pause while Settings is open from the paused menu', () => {
    store.setSpeed(2);
    st.gameMenuOpen.value = true; // the player opens the in-game menu: the clock stops
    st.gameMenuOpen.value = false; // the menu's Settings item closes it ...
    st.openSettings('paused'); // ... and opens Settings from it: the clock stays held
    expect(st.settingsOpen.value).toBe(true);
    expect(speed()).toBe(0);
    mountPauseKey();
    press('keydown');
    press('keyup');
    expect(speed(), 'Space must not resume the game').toBe(0);
    expect(st.gameMenuOpen.value).toBe(false);
  });

  it('ignores Space while an element matching .pl-menu.settings is on the page, even with the clock free', () => {
    store.setSpeed(2);
    onPage.add('.pl-menu.settings');
    mountPauseKey();
    press('keydown');
    press('keyup');
    expect(speed(), 'the settings guard must stop the toggle').toBe(2);
  });

  it('toggles the pause when no .pl-menu.settings element is on the page and the clock is free', () => {
    store.setSpeed(2);
    onPage.add('.unrelated');
    mountPauseKey();
    press('keydown');
    expect(speed()).toBe(0);
  });
});
