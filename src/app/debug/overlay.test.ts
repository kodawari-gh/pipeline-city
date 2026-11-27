import type { WebGLRenderer } from 'three';
import { assert, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutsideView } from '@/features/room/render/three/outside/view';
import { debugOverride, effective, graphics, PRESETS, setAutoTier, setPreset, tierRecord } from '../graphics';
import { mountDebug, PANEL_MAX_WIDTH } from './overlay';

// the city's layers are the module's (`city-layers.ts`, tested with the view): here, a stub city keeps the layers that are off
vi.mock(import('./city-layers'), () => ({
  debugLayer: (v: { off: Set<string> }, k: string, o: boolean) => {
    if (o) {
      v.off.add(k);
    } else {
      v.off.delete(k);
    }
  },
  debugStats: () => ({ tris: 1234, calls: 7 }),
}));

// A stub DOM: enough of document and the elements the overlay makes (no DOM in node).
interface Fake {
  tag: string;
  style: { cssText: string };
  textContent: string;
  type?: string;
  children: Fake[];
  handlers: Record<string, (e?: unknown) => void>;
  append: (...nodes: Fake[]) => void;
  addEventListener: (type: string, fn: (e?: unknown) => void) => void;
  remove: () => void;
}

const made: Fake[] = [];
const fakeEl = (tag: string): Fake => {
  const el: Fake = {
    tag,
    style: { cssText: '' },
    textContent: '',
    children: [],
    handlers: {},
    append(...nodes) {
      el.children.push(...nodes);
    },
    addEventListener(type, fn) {
      el.handlers[type] = fn;
    },
    remove() {
      /* no-op */
    },
  };
  made.push(el);
  return el;
};

/** The button whose label is `label`. */
const button = (label: string): Fake => {
  const found = made.find((e) => e.tag === 'button' && e.textContent === label);
  assert.exists(found, `a "${label}" button`);
  return found;
};

/** Clicks the button whose label is `label`. */
const click = (label: string): void => {
  const handler = button(label).handlers['click'];
  assert.exists(handler, `"${label}" has a click handler`);
  handler();
};

/** The overlay's panel: the fixed-position div. */
const fixedPanel = (): Fake | undefined =>
  made.find((e) => e.tag === 'div' && e.style.cssText.includes('position:fixed'));

/** A renderer stub that draws nothing (the readout still runs). `render` is its call counter. */
function fakeRenderer(counter?: { calls: number }): WebGLRenderer {
  const render = counter ?? { calls: 0 };
  const fake = {
    info: {
      autoReset: true,
      render,
      reset() {
        render.calls = 0;
      },
    },
    getPixelRatio: () => 1,
  };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the fake stands in for the renderer, with the members the overlay uses
  return fake as unknown as WebGLRenderer;
}

/** A square canvas stub. */
const fakeCanvas = (size = 1): HTMLCanvasElement =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the fake stands in for the canvas, with the members the overlay uses
  ({ width: size, height: size }) as unknown as HTMLCanvasElement;

/** A city stub: the layers that are off (the module's `debugLayer` keeps them in `off`), and the module's fixed count. */
const cityStub = () => {
  const city = { off: new Set<string>() };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the stub stands in for the city view: the mocked `debugLayer` uses only `off`
  return city as unknown as OutsideView & typeof city;
};

/** The game draws every 4th rAF, in its own rAF, before the overlay reads the calls. */
function gameDraws(render: { calls: number }, i: number): void {
  if (i % 4 === 0) {
    render.calls = 10;
  }
}

describe('mountDebug (stub DOM, 120 Hz rAFs)', () => {
  let frame: ((now: number) => void) | null = null;
  const ms = 1000 / 120;

  beforeEach(() => {
    made.length = 0;
    frame = null;
    vi.stubGlobal('document', {
      createElement: fakeEl,
      body: {
        append: () => {
          /* no-op */
        },
      },
    });
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('requestAnimationFrame', (tick: (now: number) => void) => {
      frame = tick;
      return 1;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads about 30 fps when the game draws every 4th rAF at 120 Hz, not the rAF rate', () => {
    setAutoTier({ tier: 'low', reason: 'test' });
    const render = { calls: 0 };
    mountDebug({ renderer: fakeRenderer(render), canvas: fakeCanvas(100) });
    for (let i = 0; i < 600; i++) {
      gameDraws(render, i);
      assert.exists(frame);
      frame(i * ms);
    }
    const readout = made.find((e) => e.tag === 'pre');
    assert.exists(readout);
    const valueMatch = /fps (?<fps>[\d.]+)/u.exec(readout.textContent);
    assert.exists(valueMatch);
    const fps = Number(valueMatch[1]);
    expect(fps).toBeGreaterThan(29);
    expect(fps).toBeLessThan(31);
  });

  it('the Auto button goes to auto mode, and is lit only in auto mode', () => {
    setAutoTier({ tier: 'low', reason: 'test' });
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas() });
    assert.exists(frame);
    frame(0);
    const lit = '#3a7d44';
    expect(button('Auto').style.cssText).toContain(lit);

    // a scale tap is a toggle on top of the picture: Auto is no longer lit
    click('0.5');
    expect(tierRecord.value.mode).toBe('auto');
    frame(1000);
    expect(button('Auto').style.cssText).not.toContain(lit);

    click('Auto');
    expect(tierRecord.value.mode).toBe('auto');
    expect(button('Auto').style.cssText).toContain(lit);
  });

  it('the Shadows button turns the sun shadow off and back on, without touching the setting', () => {
    setPreset('high');
    debugOverride.value = {};
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas() });
    assert.exists(frame);
    frame(0);
    expect(button('Shadows on')).toBeDefined();
    click('Shadows on');
    expect(effective.value.shadows).toBe(0);
    expect(graphics.value.shadows).toBe(3);
    frame(1000);
    click('Shadows off');
    expect(effective.value.shadows).toBe(3);
  });

  it('the Lights button cycles 4, 1 and All; Auto drops the toggle', () => {
    setPreset('high');
    debugOverride.value = {};
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas() });
    assert.exists(frame);
    frame(0);
    click('Lights All');
    expect(effective.value.lights).toBe(4);
    frame(1000);
    click('Lights 4');
    expect(effective.value.lights).toBe(1);
    expect(graphics.value.lights).toBe(PRESETS.high.lights);
    frame(2000);
    click('Lights 1');
    expect(effective.value.lights).toBe(0);
    click('Lights All');
    click('Lights 4');
    expect(effective.value.lights).toBe(1);
    frame(3000);
    click('Auto');
    expect(debugOverride.value).toStrictEqual({});
    expect(tierRecord.value.mode).toBe('auto');
  });

  it('Auto shows the city and the machine again, and the hide buttons are off', () => {
    const city = { visible: true },
      machine = { visible: true };
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas(), roots: () => ({ city, machine }) });
    assert.exists(frame);
    frame(0);
    click('Hide city');
    click('Hide machine');
    expect([city.visible, machine.visible]).toStrictEqual([false, false]);
    click('Auto');
    expect([city.visible, machine.visible]).toStrictEqual([true, true]);
    // and they stay shown: the per-frame sync does not hide them again
    frame(1000);
    frame(2000);
    expect([city.visible, machine.visible]).toStrictEqual([true, true]);
    expect(button('Hide city').style.cssText).not.toContain('#3a7d44');
    expect(button('Hide machine').style.cssText).not.toContain('#3a7d44');
    // a new tap hides again (the hide flags were reset, not stuck)
    click('Hide city');
    expect(city.visible).toBe(false);
  });

  it('Hide city hides only the city root, and Hide machine only the machine root; neither touches the saved settings', () => {
    setPreset('high');
    const city = { visible: true },
      machine = { visible: true };
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas(), roots: () => ({ city, machine }) });
    assert.exists(frame);
    frame(0);
    const before = graphics.value;
    click('Hide city');
    expect([city.visible, machine.visible]).toStrictEqual([false, true]);
    click('Hide machine');
    expect([city.visible, machine.visible]).toStrictEqual([false, false]);
    expect(graphics.value).toBe(before);
    click('Hide city');
    click('Hide machine');
    expect([city.visible, machine.visible]).toStrictEqual([true, true]);
  });

  it('a machine root that is replaced while hidden is hidden too', () => {
    let machine = { visible: true };
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas(), roots: () => ({ city: null, machine }) });
    assert.exists(frame);
    frame(0);
    click('Hide machine');
    const next = { visible: true };
    machine = next;
    frame(1000);
    expect(next.visible).toBe(false);
  });

  it.each([
    ['No city lights', 'lights'],
    ['No buildings', 'buildings'],
    ['No trees', 'trees'],
    ['No streets', 'streets'],
    ['Freeze city', 'freeze'],
    ['No cars', 'cars'],
    ['No city sky', 'sky'],
    ['No glow', 'glow'],
    ['No steam', 'steam'],
    ['No mirror', 'mirror'],
    ['City 1x', 'flat'],
  ])('the %s button turns off only the %s layer, lights up, and Auto turns it on again', (label, key) => {
    const layers = cityStub(),
      city = { visible: true };
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas(), roots: () => ({ city, machine: null, layers }) });
    assert.exists(frame);
    frame(0);
    const lit = '#3a7d44';
    click(label);
    expect([...layers.off]).toStrictEqual([key]);
    expect(city.visible).toBe(true);
    frame(1000);
    expect(button(label).style.cssText).toContain(lit);
    click('Auto');
    expect(layers.off.size).toBe(0);
    frame(2000);
    expect(button(label).style.cssText).not.toContain(lit);
    // a second tap on a layer turns it off again, a third on
    click(label);
    click(label);
    expect(layers.off.size).toBe(0);
  });

  it('Hide city still hides the city root only, and leaves the layers as they were', () => {
    const layers = cityStub(),
      city = { visible: true };
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas(), roots: () => ({ city, machine: null, layers }) });
    assert.exists(frame);
    frame(0);
    click('Hide city');
    expect(city.visible).toBe(false);
    expect(layers.off.size).toBe(0);
  });

  it('a city built after a layer was turned off gets it at the next frame', () => {
    let layers: ReturnType<typeof cityStub> | null = null;
    mountDebug({
      renderer: fakeRenderer(),
      canvas: fakeCanvas(),
      roots: () => ({ city: null, machine: null, layers }),
    });
    assert.exists(frame);
    frame(0);
    click('No cars');
    layers = cityStub();
    frame(1000);
    expect([...layers.off]).toStrictEqual(['cars']);
  });

  it('the readout has the city tris line when the city is built, and not before', () => {
    let layers: ReturnType<typeof cityStub> | null = null;
    mountDebug({
      renderer: fakeRenderer(),
      canvas: fakeCanvas(),
      roots: () => ({ city: null, machine: null, layers }),
    });
    assert.exists(frame);
    frame(0);
    const pre = made.find((e) => e.tag === 'pre');
    assert.exists(pre);
    expect(pre.textContent).not.toContain('city tris');
    layers = cityStub();
    frame(1000);
    expect(pre.textContent).toContain('city tris 1234, calls 7');
  });

  it('at 1920x1080 the panel does not reach the main menu New game button (its left edge, ui.css .mm-btn)', () => {
    vi.stubGlobal('window', {
      devicePixelRatio: 1,
      innerWidth: 1920,
      innerHeight: 1080,
      screen: { width: 1920, height: 1080 },
    });
    const city = { visible: true };
    const roots = () => ({ city, machine: null, layers: cityStub() });
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas(), roots });
    assert.exists(frame);
    frame(0);
    const panel = fixedPanel();
    assert.exists(panel);
    expect(panel.style.cssText).toContain(`max-width:${PANEL_MAX_WIDTH};`);
    expect(panel.style.cssText).toContain('box-sizing:border-box;');

    // px at a 16px root: the panel's right edge at its widest, and the New game button's left edge (the .mainmenu is centred;
    // .mm-btn is clamp(13rem, 24vw, 17rem) wide). Both use the same 1920px window.
    const rem = 16,
      vw = 1920 / 100;
    const left = 0.25 * rem;
    const cap = 50 * vw - 9.5 * rem;
    // the box model: the cap is a border-box width (checked above), so it includes the padding
    const panelRight = left + cap;
    const btnWidth = Math.min(Math.max(13 * rem, 24 * vw), 17 * rem);
    const newGameLeft = 1920 / 2 - btnWidth / 2;
    expect(panelRight).toBeLessThan(newGameLeft);
    // and a few pixels of clearance, not a touch
    expect(newGameLeft - panelRight).toBeGreaterThanOrEqual(8);
  });

  it('the readout has the viewport line: the window, the screen and the orientation', () => {
    vi.stubGlobal('window', {
      devicePixelRatio: 1,
      innerWidth: 485,
      innerHeight: 997,
      screen: { width: 485, height: 997 },
    });
    mountDebug({ renderer: fakeRenderer(), canvas: fakeCanvas() });
    assert.exists(frame);
    frame(0);
    const preMade = made.find((e) => e.tag === 'pre');
    assert.exists(preMade);
    expect(preMade.textContent).toContain('view 485x997, screen 485x997, portrait (by size)');
  });
});
