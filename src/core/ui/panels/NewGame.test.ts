// The New game screen (ticket #37; SPEC §5.1 and §5.4). The node test run has no DOM, so MainMenu and NewGameScreen are called as plain
// functions and their returned trees are walked. Hooks are stubbed. Written before the coder's changes: the two-click and red-label rules
// fail until they land. Copy is the SPEC text the player sees, not class names.
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '@/worker/game/game';
import type * as storeApi from '@/app/store';
import type * as mainMenuApi from '@/core/ui/panels/MainMenu';
import type * as newGameApi from '@/core/ui/panels/NewGame';

// @ts-expect-error -- partial fake of the hooks: only the ones the component calls, with simpler signatures
vi.mock(import('preact/hooks'), () => ({
  useEffect: () => {
    /* no-op */
  },
  useRef: () => ({ current: null }),
  useState: (v: unknown) => [
    v,
    () => {
      /* no-op */
    },
  ],
}));
vi.mock(import('@/app/store'), async (importOriginal) => ({
  ...(await importOriginal<typeof storeApi>()),
  startNewGame: vi.fn<typeof storeApi.startNewGame>(),
}));

interface Props extends Record<string, unknown> {
  children?: unknown;
  class?: string;
  onClick?: () => void;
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
function all(v: unknown): VEl[] {
  const out: VEl[] = [];
  for (const el of elements(v)) {
    out.push(el, ...all(el.props.children));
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
  return isVEl(v) ? text(v.props.children) : '';
}
const titleOf = (row: VEl) => text(row.props.children).trim();
/** Presses a button or a menu row. */
const click = (el: VEl): void => {
  assert.exists(el.props.onClick, 'the control has a click handler');
  el.props.onClick();
};

let MainMenu: typeof mainMenuApi.MainMenu;
let NewGameScreen: typeof newGameApi.NewGameScreen;
let store: typeof storeApi;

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
    contains: () => false,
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
  ({ MainMenu } = await import('@/core/ui/panels/MainMenu'));
  ({ NewGameScreen } = await import('@/core/ui/panels/NewGame'));
  store = await import('@/app/store');
  store.autosaveOffer.value = null;
  store.previousOffer.value = null;
});

const save = () =>
  // oxlint-disable-next-line unicorn/prefer-structured-clone, typescript/no-unsafe-type-assertion -- the menu gets a save as JSON gives it back, in the shape it was given
  JSON.parse(JSON.stringify(new Game({ seed: 7 }).toSave())) as ReturnType<Game['toSave']>;

/** The main menu's nav rows, as rendered with the current signals. */
function menuRows() {
  const tree = MainMenu({ ready: true });
  const nav = all(tree).find((el) => el.props['aria-label'] === 'Main menu');
  if (!nav) {
    throw new Error('no Main menu nav');
  }
  return elements(nav.props.children).filter((el) => el.props.class?.includes('mm-btn') === true);
}

/** The New game screen's buttons, as rendered with the current signals. */
function screenButtons(): VEl[] {
  const tree: unknown = NewGameScreen();
  if (tree === null || tree === undefined || tree === false) {
    throw new Error('New game screen did not open');
  }
  return all(tree).filter((el) => el.type === 'button');
}
const buttonNamed = (buttons: VEl[], re: RegExp) => {
  const hit = buttons.filter((b) => re.test(text(b.props.children).trim()));
  if (hit.length !== 1) {
    throw new Error(`expected one button matching ${String(re)}, found ${hit.length}`);
  }
  assert.exists(hit[0]);
  return hit[0];
};
/** Opens the New game screen the way the player does: the menu row. */
const openFromMenu = (): void => {
  const newGameMenuRow = menuRows().find((r) => titleOf(r).startsWith('New game'));
  assert.exists(newGameMenuRow);
  click(newGameMenuRow);
};

describe('New game reaches the game in two clicks', () => {
  it('no save: New game, then Start starts the game once, with no second confirm', () => {
    const rows = menuRows();
    const newGame = rows.find((r) => titleOf(r).startsWith('New game'));
    assert.exists(newGame);
    click(newGame); // click 1: opens the screen
    const buttons = screenButtons();
    expect(buttons.map((b) => text(b.props.children).trim())).not.toContain('Replace and start');
    click(buttonNamed(buttons, /^Start$/u)); // click 2: starts
    expect(vi.mocked(store.startNewGame)).toHaveBeenCalledOnce(); // one call: no confirm step in between
  });

  it('with a save: New game, then Replace save and start starts the game once, with no second confirm', () => {
    store.autosaveOffer.value = save();
    const rows = menuRows();
    const newGame = rows.find((r) => titleOf(r).startsWith('New game'));
    assert.exists(newGame);
    click(newGame); // click 1
    const buttons = screenButtons();
    expect(buttons.map((b) => text(b.props.children).trim())).not.toContain('Replace and start');
    click(buttonNamed(buttons, /^Replace save and start$/u)); // click 2
    expect(vi.mocked(store.startNewGame)).toHaveBeenCalledOnce(); // one call: no confirm step in between
  });
});

describe('the hero label names what is replaced', () => {
  it('with a save: the hero reads Replace save and start, and the meta names the autosave', () => {
    store.autosaveOffer.value = save();
    openFromMenu();
    const buttons = screenButtons();
    buttonNamed(buttons, /^Replace save and start$/u);
    expect(text(NewGameScreen())).toMatch(/Overwrites your autosave: Level \d+ · \$[\d,]+/u);
  });

  it('with no save: the hero reads Start and there is no warning', () => {
    openFromMenu();
    const buttons = screenButtons();
    buttonNamed(buttons, /^Start$/u);
    expect(text(NewGameScreen())).not.toContain('Overwrites your autosave');
  });
});

describe('Back returns to the opener', () => {
  it('Back closes the screen and the main menu shows its New game row again', () => {
    openFromMenu();
    click(buttonNamed(screenButtons(), /^← Back/u));
    expect(() => screenButtons()).toThrow(/New game screen did not open/u);
    expect(menuRows().some((r) => titleOf(r).startsWith('New game'))).toBe(true);
  });
});
