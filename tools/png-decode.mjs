// The PNG reader of `tools/lum.mjs` and `tools/flicker.mjs`: the 8-bit, non-interlaced PNGs that Chrome saves, with node's zlib and no other package.
import { inflateSync } from 'node:zlib';

/** The channels per pixel of each PNG colour type (the palette type, 3, is refused). */
const CHANNELS = new Map([
  [0, 1],
  [2, 3],
  [4, 2],
  [6, 4],
]);

/**
 * The size, the colour type and the compressed bytes of a PNG.
 * @param {Buffer} buf
 */
function chunks(buf) {
  let at = 8,
    w = 0,
    h = 0,
    type = 0;
  /** @type {Buffer[]} */
  const idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at),
      kind = buf.toString('latin1', at + 4, at + 8),
      data = buf.subarray(at + 8, at + 8 + len);
    if (kind === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      type = data.readUInt8(9);
      if (data[8] !== 8 || data[12] !== 0 || type === 3) {
        throw new Error('only 8-bit, non-interlaced PNGs without a palette');
      }
    } else if (kind === 'IDAT') {
      idat.push(data);
    } else if (kind === 'IEND') {
      break;
    }
    at += 12 + len;
  }
  return { w, h, type, idat };
}

/**
 * The Paeth predictor: of the three neighbours, the one closest to a + b - c.
 * @param {number} a
 * @param {number} b
 * @param {number} c
 */
function paeth(a, b, c) {
  const p = a + b - c,
    pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) {
    return a;
  }
  return pb <= pc ? b : c;
}

/**
 * What the PNG filter `f` predicts from the pixel to the left (a), the one above (b) and the one above that one's left (c).
 * @param {number} f
 * @param {[a: number, b: number, c: number]} near
 */
function predict(f, [a, b, c]) {
  switch (f) {
    case 1: {
      return a;
    }
    case 2: {
      return b;
    }
    case 3: {
      return (a + b) >> 1;
    }
    case 4: {
      return paeth(a, b, c);
    }
    default: {
      return 0;
    }
  }
}

/**
 * The pixel bytes of the filtered rows `raw`: `n` channels per pixel, `stride` bytes per row.
 * @param {Buffer} raw
 * @param {{ n: number, stride: number, h: number }} size
 */
function removeFilters(raw, { n, stride, h }) {
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw.readUInt8(y * (stride + 1)),
      src = y * (stride + 1) + 1,
      row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= n ? px.readUInt8(row + i - n) : 0,
        b = y > 0 ? px.readUInt8(row - stride + i) : 0,
        c = i >= n && y > 0 ? px.readUInt8(row - stride + i - n) : 0;
      px[row + i] = (raw.readUInt8(src + i) + predict(f, [a, b, c])) & 255;
    }
  }
  return px;
}

/**
 * A PNG's size, its channels and its bytes, row after row (8-bit grey, grey and alpha, RGB or RGBA; no palette, no interlace).
 * @param {Buffer} buf
 */
export function decode(buf) {
  const { w, h, type, idat } = chunks(buf);
  const n = CHANNELS.get(type);
  if (n === undefined) {
    throw new Error(`unknown PNG colour type ${type}`);
  }
  return { w, h, n, px: removeFilters(inflateSync(Buffer.concat(idat)), { n, stride: w * n, h }) };
}
