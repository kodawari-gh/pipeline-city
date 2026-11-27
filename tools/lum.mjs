// `node tools/lum.mjs <png> x,y,w,h [x,y,w,h ...]`: the mean linear luminance (Rec. 709) and the mean sRGB of each rect of a screenshot, one line
// each, so a render change can be measured, not only looked at (a shot from `shot.mjs`, e.g. the 3D room at a pinned hour and view). It reads
// the 8-bit, non-interlaced PNGs that Chrome saves (`tools/png-decode.mjs`).
import { readFileSync } from 'node:fs';
import { decode } from './png-decode.mjs';

const [file, ...rects] = process.argv.slice(2);
if (file === undefined || file === '' || rects.length === 0) {
  console.log('usage: node tools/lum.mjs <png> x,y,w,h [x,y,w,h ...]');
  process.exit(1);
}

const img = decode(readFileSync(file));
/** @param {number} v an 8-bit sRGB value */
const lin = (v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
for (const r of rects) {
  const [x0 = Number.NaN, y0 = Number.NaN, w = Number.NaN, h = Number.NaN] = r.split(',').map(Number);
  const xa = Math.max(0, x0),
    ya = Math.max(0, y0),
    xb = Math.min(img.w, x0 + w),
    yb = Math.min(img.h, y0 + h);
  if (xb <= xa || yb <= ya) {
    console.log(r, 'outside the picture', `${img.w}x${img.h}`);
    continue;
  }
  let sr = 0,
    sg = 0,
    sb = 0,
    L = 0,
    k = 0;
  for (let y = ya; y < yb; y++) {
    for (let x = xa; x < xb; x++) {
      const i = (y * img.w + x) * img.n,
        grey = img.n < 3;
      const R = img.px.readUInt8(i),
        G = grey ? R : img.px.readUInt8(i + 1),
        B = grey ? R : img.px.readUInt8(i + 2);
      sr += R;
      sg += G;
      sb += B;
      L += 0.2126 * lin(R) + 0.7152 * lin(G) + 0.0722 * lin(B);
      k++;
    }
  }
  console.log(r, 'L', (L / k).toFixed(4), 'sRGB', [sr / k, sg / k, sb / k].map((v) => Math.round(v)).join(','));
}
