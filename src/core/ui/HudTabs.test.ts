// HUD in Edge tabs (ticket #39). Same node seam as Hud.test.ts: Hud is called as a plain function, its child components are
// found in the tree and called by hand, and their effects are run. Covered here: the speed rail (steps, pause state, slow
// motion) and the inset reporter (the bar's box is reported so cards and the camera keep clear of it).
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '@/worker/game/game';
import type { Snapshot } from '@/worker/protocol';
import type * as stateApi from '@/core/ui/state';
import type * as storeApi from '@/app/store';
import type * as hoverApi from '@/app/hover';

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
  title?: string;
  onClick?: () => void;
}
interface VEl {
  type: unknown;
  props: Props;
}
type Component = (p: Props) => unknown;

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
/** Text content of a node, for reading what the player sees. */
function text(v: unknown): string {
  if (Array.isArray(v)) {
    return v.map((child: unknown) => text(child)).join('');
  }
  if (isVEl(v)) {
    return text(v.props.children);
  }
  if (typeof v === 'string' || typeof v === 'number') {
    return String(v);
  }
  return '';
}

/** True when the title of a control starts with `start`. */
const titleStarts =
  (start: string) =>
  (p: Props): boolean =>
    p.title?.startsWith(start) === true;

/** A `querySelectorAll` that finds the bar as the HUD side and nothing else. */
const sideBars =
  <T>(bar: T) =>
  (sel: string): T[] =>
    sel === '.hud-side' ? [bar] : [];

let Hud: () => unknown;
let st: typeof stateApi;
let store: typeof storeApi;
let hover: typeof hoverApi;
let base: Snapshot;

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
  vi.stubGlobal('document', {
    activeElement: null,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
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
  vi.stubGlobal('window', {
    innerWidth: 1920,
    innerHeight: 1080,
    addEventListener: () => {
      /* no-op */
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
  hover = await import('@/app/hover');
  base = new Game({ seed: 7 }).snapshot();
  store.snapshot.value = base;
});

/** Finds a child component by its function name in the HUD tree, and runs it with its effects. */
function mount(name: string): VEl {
  const el = all(Hud()).find((e) => typeof e.type === 'function' && e.type.name === name);
  expect(el, `${name} is in the HUD`).toBeDefined();
  hooks.effects = [];
  assert.exists(el);
  assert(isComponent(el.type), `${name} is a component`);
  const out = el.type(el.props);
  for (const fn of hooks.effects) {
    fn();
  }
  return { type: 'out', props: { children: out } };
}

const rail = (): VEl => mount('SpeedControl');
const button = (root: VEl, pred: (p: Props) => boolean): VEl => {
  const b = all(root.props.children).find((e) => e.type === 'button' && pred(e.props));
  expect(b, 'the control is on the rail').toBeDefined();
  assert.exists(b);
  return b;
};
/** Presses a control of the rail. */
const click = (el: VEl): void => {
  assert.exists(el.props.onClick, 'the control has a click handler');
  el.props.onClick();
};
/** The speed steps of the rail: the buttons that run the game at a speed. */
const speedSteps = (root: VEl): VEl[] =>
  all(root.props.children).filter((e) => e.type === 'button' && titleStarts('Run at ')(e.props));

describe('HUD speed rail keeps its controls', () => {
  it('offers the campaign speeds 0.25x, 0.5x, 1x, 2x, 3x (no 0 step)', () => {
    const labels = speedSteps(rail()).map((e) => text(e.props.children).trim());
    expect(labels).toStrictEqual(['0.25x', '0.5x', '1x', '2x', '3x']);
  });

  it('a speed step runs the game at that speed', () => {
    store.setSpeed(4);
    const r = rail();
    click(button(r, (p) => p.title === 'Run at 2x'));
    expect(store.speed.value).toBe(8);
  });

  it('the pause button pauses a running game and resumes a paused one', () => {
    store.setSpeed(4);
    click(button(rail(), (p) => p.title === 'Pause (Space)'));
    expect(store.speed.value).toBe(0);
    click(button(rail(), (p) => p.title === 'Resume (Space)'));
    expect(store.speed.value).toBeGreaterThan(0);
  });

  it('the rail says "Paused" while paused by the player', () => {
    store.setSpeed(0);
    st.holdActive.value = false;
    expect(text(rail().props.children)).toContain('Paused');
  });

  it('the rail says "Held" while a popup or the menu holds the clock, and the pause button does nothing', () => {
    store.setSpeed(0);
    st.setHold('menu', true);
    expect(text(rail().props.children)).toContain('Held');
    click(button(rail(), titleStarts('Held')));
    expect(store.speed.value, 'a held clock is not lifted from the rail').toBe(0);
  });

  it('slow motion switch toggles zoomSlowOn', () => {
    const before = store.zoomSlowOn.value;
    click(button(rail(), titleStarts('Slow motion when zoomed in')));
    expect(store.zoomSlowOn.value).toBe(!before);
  });
});

describe('HUD reports its tabs to the inset reporter', () => {
  it('the bar bottom plus half a rem is the top inset, so the overview frames under it', () => {
    const bar = {
      getBoundingClientRect: () => ({
        top: 0,
        bottom: 84,
        height: 84,
        left: 0,
        right: 1920,
        width: 1920,
      }),
      style: {
        setProperty: () => {
          /* no-op */
        },
      },
      classList: { contains: () => false },
    };
    vi.stubGlobal('document', {
      activeElement: null,
      getElementById: () => ({
        style: {
          setProperty: () => {
            /* no-op */
          },
        },
      }),
      querySelector: () => null,
      querySelectorAll: sideBars(bar),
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
    vi.stubGlobal('getComputedStyle', () => ({ fontSize: '16px' }));
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe = vi.fn<() => void>();
        disconnect = vi.fn<() => void>();
      },
    );
    hover.viewInset.value = { top: 0, right: 0, bottom: 0, left: 0 };
    mount('InsetReporter');
    expect(hover.viewInset.value.top).toBe(92);
  });
});
