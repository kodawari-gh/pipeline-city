// `node tools/leak3d.mjs [cycles]`: counts the WebGL2 objects the page holds across Low <-> High tier switches. The city's view
// (`outside/view.ts`) and the room are rebuilt on each switch, so a count that keeps rising is a leak. Start the dev server first
// (`npm run dev`, or set `URL`). It opens a sandbox game, flies to the room (so the city is built), then switches tier and counts.
// Exit code 1 when the framebuffers (the view's render targets and the sky's filtered copy) do not come back to their first count.
import { chromium } from 'playwright-core';

const envUrl = process.env['URL'],
  arg = process.argv.at(2);
const url = envUrl === undefined || envUrl === '' ? 'http://localhost:5173/' : envUrl;
const cycles = Number(arg === undefined || arg === '' ? 3 : arg);
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });

// (before the page's own code: every WebGL2 object created is in its set until it is deleted)
await p.addInitScript(() => {
  /** @type {Record<string, Set<unknown>>} */
  const live = {};
  globalThis.__live = live;
  const kinds = ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Program'];
  for (const kind of kinds) {
    /** @type {Set<unknown>} */
    const set = new Set();
    live[kind.charAt(0).toLowerCase() + kind.slice(1)] = set;
    if (!('WebGL2RenderingContext' in globalThis)) {
      continue;
    }
    const proto = globalThis.WebGL2RenderingContext.prototype;
    /** @type {unknown} */
    const create = Reflect.get(proto, `create${kind}`);
    /** @type {unknown} */
    const remove = Reflect.get(proto, `delete${kind}`);
    if (typeof create !== 'function' || typeof remove !== 'function') {
      continue;
    }
    Reflect.set(
      proto,
      `create${kind}`,
      /** @type {(this: unknown, ...a: unknown[]) => unknown} */
      function (...a) {
        /** @type {unknown} */
        const made = Reflect.apply(create, this, a);
        if (made !== null && made !== undefined) {
          set.add(made);
        }
        return made;
      },
    );
    Reflect.set(
      proto,
      `delete${kind}`,
      /** @type {(this: unknown, x: unknown) => unknown} */
      function (x) {
        set.delete(x);
        /** @type {unknown} */
        const done = Reflect.apply(remove, this, [x]);
        return done;
      },
    );
  }
});

await p.goto(url);
await p.waitForTimeout(1500);
await p.waitForSelector('text=Sandbox', { timeout: 120_000 });
await p.click('text=Sandbox');
await p.click('button:has-text("Start")');
await p.waitForFunction(() => Boolean(globalThis.__board), null, { timeout: 30_000 });
await p.waitForTimeout(4000);
await p.evaluate(() => globalThis.__board?.flyToRoom?.());
await p.waitForTimeout(8000);
// pin a night hour: the lamps' maps, the city's glow and the mirror exist only after dusk, so the baseline and the cycles see the same set
await p.evaluate(async () => {
  // (a path the dev server serves: the module is unknown to Node, so it is checked here)
  /** @type {unknown} */
  const room = await import('/src/features/room/render/shell/room.ts');
  /** @type {unknown} */
  const debug = typeof room === 'object' && room !== null ? Reflect.get(room, 'roomDebug') : null;
  if (typeof debug !== 'object' || debug === null) {
    throw new TypeError('room.ts exports no roomDebug');
  }
  Reflect.set(debug, 'hour', 21);
});
await p.waitForTimeout(6000);

const snap = async () =>
  p.evaluate(() => Object.fromEntries(Object.entries(globalThis.__live).map(([k, s]) => [k, s.size])));
/** @param {import('@/app/graphics').Tier} name */
const tier = async (name) =>
  p.evaluate(async (t) => {
    /** @type {unknown} */
    const graphics = await import('/src/app/graphics.ts');
    /** @type {unknown} */
    const set = typeof graphics === 'object' && graphics !== null ? Reflect.get(graphics, 'setTier') : null;
    if (typeof set !== 'function') {
      throw new TypeError('graphics.ts exports no setTier');
    }
    Reflect.apply(set, undefined, [t]);
  }, name);

const start = await snap();
console.log('start', JSON.stringify(start));
let ok = true;
for (let i = 1; i <= cycles; i++) {
  await tier('low');
  await p.waitForTimeout(6000);
  await tier('high');
  await p.waitForTimeout(6000);
  const now = await snap();
  console.log(`cycle ${i}`, JSON.stringify(now));
  if ((now['framebuffer'] ?? 0) > (start['framebuffer'] ?? 0)) {
    ok = false;
  }
}
await browser.close();
if (!ok) {
  console.log('LEAK: framebuffers grew across tier switches');
  process.exitCode = 1;
}
