// The page's memory for `tools/bench-modes.mjs` (PHONE-03), read after a screen settles: the JS heap, and the GPU memory estimated from
// sizes (see that file's header). Playwright sends each function's source alone, so each one holds all it needs; they share the page's
// global `__bmm`, typed with the other dev hooks.

/* oxlint-disable unicorn/consistent-function-scoping -- Playwright sends each installer's source alone */

/** @typedef {{ byteLength: number }} Bytes */
/**
 * What a texture's image can be (an image, a canvas, a video, raw data).
 * @typedef {{ data?: Bytes; width?: number; height?: number; naturalWidth?: number; naturalHeight?: number; videoWidth?: number;
 *   videoHeight?: number; currentSrc?: string; src?: string }} Img
 */
/**
 * @typedef {{ isTexture?: boolean; isCompressedTexture?: boolean; mipmaps?: { data?: Bytes }[]; generateMipmaps: boolean;
 *   minFilter: number; image?: Img | Img[] | null; name: string; source?: { data?: Img | null }; uuid: string }} Tex
 */
/** @typedef {{ bytes: number; name: string; owner: string; size?: string }} Entry one texture or buffer */
/**
 * @typedef {object} Memory what the walk has found
 * @property {Map<Tex, Entry>} texs
 * @property {Map<Bytes, Entry>} bufs
 * @property {Set<object>} seen the geometries and materials already walked
 * @property {(t: unknown, owner: string) => void} tex adds a texture (anything else is left out)
 * @property {(arr: Bytes | undefined, owner: string) => void} buf adds a buffer
 */
/** @typedef {{ array?: Bytes; data?: { array?: Bytes } }} Attribute */
/**
 * @typedef {{ attributes: Record<string, Attribute>; morphAttributes: Record<string, Attribute[]>; index?: Attribute | null }} Geometry
 */
/** @typedef {{ name: string; type: string; uniforms?: Record<string, { value?: unknown } | undefined> }} Material */

/** In the page: sets `__bmm`, empty. */
export function installMemory() {
  globalThis.__bmm = {
    texs: new Map(),
    bufs: new Map(),
    seen: new Set(),
    tex: (t, owner) => {
      globalThis.__bmTex(t, owner);
    },
    buf: (arr, owner) => {
      const { bufs } = globalThis.__bmm;
      if (arr && !bufs.has(arr)) {
        bufs.set(arr, { bytes: arr.byteLength, name: owner, owner });
      }
    },
  };
}

/** In the page: sets `__bmTex`, which adds one texture to `__bmm`. */
export function installTextures() {
  const mips = (/** @type {number} */ f) => f !== 1003 && f !== 1006; // (Nearest, Linear: no mip levels)
  const sizeOf = (/** @type {Img | undefined | null} */ im) => ({
    width: im?.width ?? im?.naturalWidth ?? im?.videoWidth,
    height: im?.height ?? im?.naturalHeight ?? im?.videoHeight,
  });
  const texBytes = (/** @type {Tex} */ t) => {
    let total = 0;
    if (t.isCompressedTexture === true) {
      for (const m of t.mipmaps ?? []) {
        total += m.data?.byteLength ?? 0;
      }
      return total;
    }
    const k = t.generateMipmaps && mips(t.minFilter) ? 1.33 : 1;
    for (const im of [t.image].flat()) {
      const { width = 0, height = 0 } = sizeOf(im);
      total += im?.data?.byteLength ?? width * height * 4 * k;
    }
    return total;
  };
  /** @param {unknown} t @returns {t is Tex} */
  function isTex(t) {
    return typeof t === 'object' && t !== null && 'isTexture' in t && t.isTexture === true;
  }
  globalThis.__bmTex = (t, owner) => {
    const { texs } = globalThis.__bmm;
    if (!isTex(t) || texs.has(t)) {
      return;
    }
    const [im] = [t.image].flat();
    // (the original size column: an image's own or natural size, not a video's)
    const names = [t.name, t.source?.data?.currentSrc, t.source?.data?.src];
    texs.set(t, {
      bytes: texBytes(t),
      size: `${im?.width ?? im?.naturalWidth ?? '?'}x${im?.height ?? im?.naturalHeight ?? '?'}`,
      name: names.find((n) => n !== undefined && n !== '') ?? `${t.constructor.name} ${t.uuid.slice(0, 8)}`,
      owner,
    });
  };
}

/** In the page: walks every live scene into `__bmm`. */
export function walkScenes() {
  const { seen, tex, buf } = globalThis.__bmm;
  const geometry = (/** @type {Geometry} */ g, /** @type {string} */ owner) => {
    seen.add(g);
    for (const a of [...Object.values(g.attributes), ...Object.values(g.morphAttributes).flat()]) {
      buf(a.data?.array ?? a.array, owner);
    }
    buf(g.index?.array, owner);
  };
  const material = (/** @type {Material} */ m, /** @type {string} */ owner) => {
    seen.add(m);
    const mine = `${owner} · ${m.name === '' ? m.type : m.name}`;
    for (const [k, v] of Object.entries(m)) {
      tex(v, `${mine}.${k}`);
    }
    for (const u of Object.values(m.uniforms ?? {})) {
      tex(u?.value, mine);
    }
  };
  for (const [, scene] of globalThis.__renders ?? []) {
    scene.traverse((o) => {
      /** @type {import('three').Object3D | null} */
      let p = o;
      while (p && p.name === '') {
        p = p.parent;
      } // (the first named object up the tree)
      const owner = p?.name ?? o.type;
      /**
       * @type {import('three').Object3D & { isInstancedMesh?: boolean; instanceMatrix?: Attribute; instanceColor?: Attribute | null;
       *   geometry?: Geometry; material?: Material | (Material | null | undefined)[] }}
       */
      const node = o;
      if (node.isInstancedMesh === true) {
        buf(node.instanceMatrix?.array, owner);
        buf(node.instanceColor?.array, owner);
      }
      if (node.geometry && !seen.has(node.geometry)) {
        geometry(node.geometry, owner);
      }
      for (const m of [node.material ?? []].flat()) {
        if (m && !seen.has(m)) {
          material(m, owner);
        }
      }
    });
    tex(scene.environment, 'environment');
    tex(scene.background, 'background');
  }
}

/** In the page: the numbers of what `__bmm` holds. */
export function readMemory() {
  const { texs, bufs } = globalThis.__bmm;
  const renders = [...(globalThis.__renders ?? [])];
  const sum = (/** @type {number[]} */ values) => {
    let total = 0;
    for (const v of values) {
      total += v;
    }
    return total;
  };
  const bytes = (/** @type {Map<unknown, Entry>} */ m) => sum([...m.values()].map((x) => x.bytes));
  const top = (/** @type {Map<unknown, Entry>} */ m) =>
    [...m.values()]
      .toSorted((a, b) => b.bytes - a.bytes)
      .slice(0, 10)
      .map((x) => ({ name: x.name, size: x.size, owner: x.owner, bytes: x.bytes }));
  return {
    heap: performance.memory?.usedJSHeapSize ?? 0,
    tex: bytes(texs),
    texN: texs.size,
    buf: bytes(bufs),
    bufN: bufs.size,
    topTex: top(texs),
    topBuf: top(bufs),
    scenes: renders.length,
    driver: {
      tex: sum(renders.map(([r]) => r.info.memory.textures)),
      geo: sum(renders.map(([r]) => r.info.memory.geometries)),
    },
  };
}

/** The memory of a page, after a gc. @param {import('playwright-core').Page} page */
export async function memory(page) {
  await page.evaluate(() => globalThis.gc?.());
  for (const step of [installMemory, installTextures, walkScenes]) {
    await page.evaluate(step);
  }
  return page.evaluate(readMemory);
}
