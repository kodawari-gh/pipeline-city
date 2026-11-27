// The Settings screen's tree (ticket #38; SPEC §5.6). The node test run has no DOM, so Settings is called as a plain function and its
// returned tree is walked. The hooks are a small stand-in: state persists between renders, and an effect runs after the render that
// changed its inputs. So Peek's hold and its release on the window are real here.
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as graphicsApi from '@/app/graphics';

const rt = vi.hoisted(() => ({
  at: 0,
  slots: [] as unknown[],
  effects: [] as ({ deps: unknown[] | undefined; cleanup?: (() => unknown) | undefined } | undefined)[],
  pending: [] as { k: number; fn: () => unknown; deps: unknown[] | undefined }[],
}));

/** A state updater or an effect cleanup: the stand-in calls it. */
function isCallback(v: unknown): v is (prev?: unknown) => unknown {
  return typeof v === 'function';
}

// @ts-expect-error -- partial fake of the hooks: only the ones the component calls, with simpler signatures
vi.mock(import('preact/hooks'), () => ({
  useRef: (init: unknown) => {
    const k = rt.at++;
    if (!(k in rt.slots)) {
      rt.slots[k] = { current: init };
    }
    return rt.slots[k];
  },
  useState: (init: unknown) => {
    const k = rt.at++;
    if (!(k in rt.slots)) {
      rt.slots[k] = init;
    }
    const set = (v: unknown) => {
      rt.slots[k] = isCallback(v) ? v(rt.slots[k]) : v;
    };
    return [rt.slots[k], set];
  },
  useEffect: (fn: () => unknown, deps?: unknown[]) => {
    const k = rt.at++;
    const prev = rt.effects[k];
    const changed = !prev || !deps || deps.some((d, j) => !Object.is(d, prev.deps?.[j]));
    if (changed) {
      rt.pending.push({ k, fn, deps });
    }
  },
  useLayoutEffect: (fn: () => unknown, deps?: unknown[]) => {
    const k = rt.at++;
    const prev = rt.effects[k];
    if (!prev || !deps || deps.some((d, j) => !Object.is(d, prev.deps?.[j]))) {
      rt.pending.push({ k, fn, deps });
    }
  },
}));

interface Props extends Record<string, unknown> {
  children?: unknown;
  class?: string;
  className?: string;
  onPointerDown?: (e: { type: string; button: number; pointerType: string }) => void;
}
interface VEl {
  type: unknown;
  props: Props;
}

const isVEl = (v: unknown): v is VEl => typeof v === 'object' && v !== null && 'props' in v;

const elements = (v: unknown): VEl[] => {
  if (Array.isArray(v)) {
    return v.flatMap((child: unknown) => elements(child));
  }
  return isVEl(v) ? [v] : [];
};
const childrenOf = (el: VEl): unknown => el.props.children;
function all(v: unknown): VEl[] {
  const out: VEl[] = [];
  for (const el of elements(v)) {
    out.push(el, ...all(childrenOf(el)));
  }
  return out;
}
function text(v: unknown): string {
  if (typeof v === 'string' || typeof v === 'number') {
    return String(v);
  }
  if (Array.isArray(v)) {
    return v.map((child: unknown) => text(child)).join('');
  }
  return isVEl(v) ? text(childrenOf(v)) : '';
}
const classOf = (el: VEl): string => el.props.class ?? el.props.className ?? '';
const styleOf = (el: VEl): string => JSON.stringify(el.props['style'] ?? '');

let Settings: () => unknown;
let graphics: typeof graphicsApi;
let winListeners: Record<string, ((e: unknown) => void)[]>;

beforeEach(async () => {
  vi.resetModules();
  rt.at = 0;
  rt.slots = [];
  rt.effects = [];
  rt.pending = [];
  // (state.ts reads `document` when it loads; no page is needed: the screen's refs stay empty)
  vi.stubGlobal('document', {});
  winListeners = {};
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      winListeners[type] = [...(winListeners[type] ?? []), fn];
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      winListeners[type] = (winListeners[type] ?? []).filter((f) => f !== fn);
    },
  });
  ({ Settings } = await import('@/core/ui/panels/Settings'));
  graphics = await import('@/app/graphics');
});

/** One render, as Preact does it here: the state slots are kept, and the effects whose inputs changed run after the render. */
function render(): unknown {
  rt.at = 0;
  rt.pending = [];
  const out = Settings();
  for (const p of rt.pending) {
    rt.effects[p.k]?.cleanup?.();
    const cleanup = p.fn();
    rt.effects[p.k] = {
      deps: p.deps,
      cleanup: isCallback(cleanup) ? cleanup : undefined,
    };
  }
  return out;
}

const tree = () => render();
const tabsOf = () => all(tree()).filter((el) => el.props['role'] === 'tab');
const peekButton = (): VEl => {
  const button = all(tree()).find((el) => el.type === 'button' && /peek/iu.test(text(childrenOf(el))));
  assert.exists(button);
  return button;
};
const peeking = (): boolean => {
  const dialog = all(tree()).find((el) => el.props['role'] === 'dialog');
  assert.exists(dialog);
  return classOf(dialog).split(/\s+/u).includes('peek');
};
/** A pointer press on the Peek button, with the mouse button `button`. */
const press = (button: number): void => {
  const { onPointerDown } = peekButton().props;
  assert.exists(onPointerDown, 'Peek takes a pointer press');
  onPointerDown({ type: 'pointerdown', button, pointerType: 'mouse' });
};
/** A window event, such as a release the pointer made off the Peek button. */
const onWindow = (type: string): void => {
  for (const fn of winListeners[type] ?? []) {
    fn({ type, key: undefined });
  }
};

describe('the five tabs', () => {
  it('are a tab list, Quality first and selected', () => {
    const tabs = tabsOf();
    expect(tabs.map((t) => text(childrenOf(t)).trim())).toStrictEqual([
      'Quality',
      'Display',
      'Light',
      'Detail',
      'Interface',
    ]);
    assert.exists(tabs[0]);
    expect(tabs[0].props['aria-selected']).toBe(true);
    expect(tabs.slice(1).every((t) => t.props['aria-selected'] === false)).toBe(true);
  });

  it('are one tab stop: the selected tab has tabIndex 0, the others -1', () => {
    const tabs = tabsOf();
    assert.exists(tabs[0]);
    expect(tabs[0].props['tabIndex']).toBe(0);
    for (const t of tabs.slice(1)) {
      expect(t.props['tabIndex']).toBe(-1);
    }
  });

  it('sit in a tab list', () => {
    const list = all(tree()).find((el) => el.props['role'] === 'tablist');
    expect(list).toBeDefined();
  });
});

describe('the Quality tab', () => {
  it('shows the four presets and the device tier', () => {
    const radios = all(tree())
      .filter((el) => el.props['role'] === 'radio')
      .map((el) => text(childrenOf(el)));
    // the preset row, then the device row: Auto and the three tiers
    expect(radios).toStrictEqual(['Low', 'Medium', 'High', 'Ultra', 'Auto', 'Low', 'Medium', 'High']);
  });
});

describe('the foot', () => {
  it('has Peek', () => {
    const buttons = all(tree())
      .filter((el) => el.type === 'button')
      .map((el) => text(childrenOf(el)).trim());
    expect(buttons.some((t) => /peek/iu.test(t))).toBe(true);
  });

  it('has a Back control', () => {
    const buttons = all(tree())
      .filter((el) => el.type === 'button')
      .map((el) => text(childrenOf(el)).trim());
    expect(buttons.some((t) => /back/iu.test(t))).toBe(true);
  });
});

describe('no alarm colour for low fps', () => {
  it('a 12 FPS reading shows its number with no red or warning class or colour', () => {
    graphics.frameStats.value = { fps: 12, ms: 83.3, w: 1440, h: 810 };
    graphics.graphics.value = { ...graphics.graphics.value, fps: 60 };
    const els = all(tree());
    const shown = els.map((el) => text(childrenOf(el)).trim()).join('|');
    expect(shown).toContain('12');
    for (const el of els) {
      const cls = classOf(el);
      expect(cls, `class "${cls}"`).not.toMatch(/\b(?:bad|warn|warning|alarm|danger|error)\b/iu);
      const style = styleOf(el);
      expect(style, `style ${style}`).not.toMatch(
        /red|--c-bad|--c-warn|--c-alarm|#f[0-9a-f]{2}[0-9a-f]{2}|rgb\(\s*2[0-9]{2}/iu,
      );
    }
  });
});

describe('Peek with the mouse: held while the button is down, and the release ends it, also off the button', () => {
  it('a mouse press holds Peek on, and the release lets go (the window hears it, so it need not be over the button)', () => {
    press(0);
    expect(peeking()).toBe(true);
    onWindow('pointerup');
    expect(peeking()).toBe(false);
  });

  it('a second press holds Peek on again, and its release lets go', () => {
    press(0);
    onWindow('pointerup');
    press(0);
    expect(peeking()).toBe(true);
    onWindow('pointerup');
    expect(peeking()).toBe(false);
  });

  it('a right-button press does not hold Peek on', () => {
    press(2);
    expect(peeking()).toBe(false);
  });
});
