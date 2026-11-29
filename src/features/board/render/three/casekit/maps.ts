// The case kit's maps (casekit3d.ts): the metal and paint grains, and the makers' badges.
import type * as threeTypes from 'three';
import { drawLockup, lockupWidth } from '@/core/render/brands';
import type * as brandsTypes from '@/core/render/brands';
import { mat } from '@/core/render/three/materials';
import { tex } from './sheets';

/** A random stream from a fixed seed (Lehmer, as the pump cap's rings): the same map on every run, so a bake gives the same file (ASSET-07). */
const seeded = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
};

/** Brushed metal: fine streaks along the sheet's u, for the map of anodised parts (the material's colour tints it). */
export function brushed(): threeTypes.Texture | null {
  return tex('brushed', 256, 256, (c, w, h) => {
    const rnd = seeded(11);
    c.fillStyle = '#e6e6e6';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const y = rnd() * h,
        l = 40 + rnd() * 200,
        x = rnd() * w,
        v = rnd() < 0.5 ? 255 : 160;
      c.fillStyle = `rgba(${v},${v},${v},${0.06 + rnd() * 0.1})`;
      c.fillRect(x, y, l, 1);
      if (x + l > w) {
        c.fillRect(x - w, y, l, 1);
      }
    }
  });
}

/** A fine grain for painted and powder-coated steel: the bump map that keeps a large panel from looking like plastic film. */
export function grain(): threeTypes.Texture | null {
  return tex('grain', 256, 256, (c, w, h) => {
    const d = c.createImageData(w, h),
      rnd = seeded(13);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 118 + rnd() * 20;
      d.data[i] = v;
      d.data[i + 1] = v;
      d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    c.putImageData(d, 0, 0);
  });
}

/**
 * A maker's badge (`core/render/brands`): its lockup centred on the sheet (clear where `bg` is null), the mark `o.h` of the sheet's height (default
 * 0.56) or less where the sheet is too narrow. `acc` null prints it in the ink alone (an etching, a deboss).
 */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files give these positionally
export function badgeTex(
  key: string,
  w: number,
  h: number,
  brand: brandsTypes.BrandId,
  ink: string,
  acc: string | null,
  bg: string | null,
  o: brandsTypes.LockupOpts & { h?: number } = {},
): threeTypes.Texture | null {
  return tex(`badge-${key}`, w, h, (c) => {
    if (bg === null || bg === '') {
      c.clearRect(0, 0, w, h);
    } else {
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
    }
    const opts = { ...o, acc, align: 'center' as const },
      mh = h * (o.h ?? 0.56);
    const m = Math.min(mh, (mh * w * 0.84) / lockupWidth(brand, mh, opts));
    drawLockup(c, brand, { ...opts, x: w / 2, y: h / 2, h: m, ink });
  });
}

/** A maker's lockup debossed into a sheet (`core/render/brands`): a dark print over a paler lip just under it, on a clear ground (a decal's material). */
// oxlint-disable-next-line eslint/max-params -- the kit's call shape: part files give these positionally
export function debossMat(
  key: string,
  brand: brandsTypes.BrandId,
  w: number,
  h: number,
  ink = '#050608',
  lip = '#2a2d32',
): threeTypes.Material {
  const t = tex(`deboss-${key}`, w, h, (c) => {
    c.clearRect(0, 0, w, h);
    const o = { acc: null, align: 'center' as const },
      mh = h * 0.8,
      m = Math.min(mh, (mh * w * 0.96) / lockupWidth(brand, mh, o));
    drawLockup(c, brand, { ...o, x: w / 2, y: h / 2 + m * 0.05, h: m, ink: lip });
    drawLockup(c, brand, { ...o, x: w / 2, y: h / 2, h: m, ink });
  });
  return mat(0xff_ff_ff, {
    map: t,
    transparent: true,
    depthWrite: false,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}
