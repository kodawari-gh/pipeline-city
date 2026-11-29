// The page side of `tools/buildstills.mjs`: plays a start on the open Build my PC stage and takes its picture.

/**
 * Runs in the page (serialised, so self-contained): puts `globalThis.__start` on it. Returns the keys of the starts with a picture.
 * @param {{ w: number, h: number, quality: number }} shot the pictures' size and WebP quality
 */
export async function installStart({ w, h, quality }) {
  if (globalThis.__build === undefined) {
    throw new Error('window.__build is only there on the dev server');
  }
  const [{ PICTURE_KEYS, presetKey, recipeOf }, { BUILD_PRESETS }] = await Promise.all([
    import('/src/features/board/sim/buildpreset.ts'),
    import('/src/features/board/sim/buildspecs.ts'),
  ]);
  /** @type {(ms: number) => Promise<void>} */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- the page gets the source of `installStart` alone
  const wait = async (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  globalThis.__start = async (key) => {
    const s = globalThis.__build;
    if (s === undefined) {
      throw new Error('the Build my PC stage is gone');
    }
    s.speed.value = 4;
    if (key === 'full') {
      await s.reset();
    } else {
      const preset = BUILD_PRESETS.find((x) => presetKey(x) === key);
      if (preset === undefined) {
        throw new Error(`no start "${key}"`);
      }
      await s.buildPreset(preset);
    }
    for (let i = 0; i < 400 && s.status.value.busy; i++) {
      await wait(50);
    }
    // (the machine's art and the eye's exposure settle)
    await wait(2500);
    return {
      data: await s.capture(w, h, { type: 'image/webp', quality }),
      recipe: recipeOf(s.game, s.shown.value),
    };
  };
  return PICTURE_KEYS;
}
