// The page side of `tools/stills.mjs`: draws a part's still.

/**
 * Runs in the page (serialised, so self-contained): puts `globalThis.__still` on it. Returns the ids of the stills.
 */
export async function installStill() {
  const [{ stillIds, artStillIds }, { buildShowcaseModel }, { renderStill }, baker, { drawThumb }, { builtinTheme }] =
    await Promise.all([
      import('/src/features/economy/ui/shop/shopdata.ts'),
      import('/src/features/board/render/three/showcase.ts'),
      import('/src/core/render/three/viewer.ts'),
      import('/src/features/board/render/three/bake.ts'),
      import('/src/features/board/render/thumbart.ts'),
      import('/src/core/render/theme.ts'),
    ]);
  const art = new Set(artStillIds());
  await document.fonts.ready;
  // the parts' 2D art (the labels, the die, the PCB) is drawn by the bake's Pixi renderer
  baker.startBaker();
  for (let i = 0; i < 200 && baker.bakeRenderer() === null; i++) {
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
  }
  globalThis.__still = async ({ id, w, h, quality }) => {
    if (!art.has(id)) {
      const model = buildShowcaseModel(id);
      if (model === null) {
        return null;
      }
      const still = await renderStill(model, w, h);
      return still.toDataURL('image/webp', quality);
    }
    // no 3D model: the board's own art, fitted into the still's shape
    const renderer = baker.bakeRenderer();
    if (renderer === null) {
      throw new Error('the bake renderer did not start');
    }
    const src = drawThumb(renderer, id, builtinTheme());
    if (!(src instanceof HTMLCanvasElement || src instanceof OffscreenCanvas)) {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const k = Math.min(w / src.width, h / src.height);
    const g = canvas.getContext('2d');
    g?.drawImage(src, (w - src.width * k) / 2, (h - src.height * k) / 2, src.width * k, src.height * k);
    return canvas.toDataURL('image/webp', quality);
  };
  return stillIds();
}
