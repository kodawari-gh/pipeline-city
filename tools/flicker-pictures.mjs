// The measures of `tools/flicker.mjs` over captured frames (PNG bytes). The luma is Rec. 709 on the 8-bit sRGB values.
import { deflateSync } from 'node:zlib';
import { decode } from './png-decode.mjs';

export const THRESH = 24;

/**
 * Per pixel, the lowest and the highest value of a measure, row after row.
 * @typedef {{ w: number, h: number, mn: Uint8Array, mx: Uint8Array }} Range
 */

/**
 * The luma (0-255) of pixel `k`.
 * @param {{ n: number, px: Buffer }} img
 * @param {number} k
 */
function lumaAt({ n, px }, k) {
  const i = k * n,
    grey = n < 3;
  const R = px.readUInt8(i),
    G = grey ? R : px.readUInt8(i + 1),
    B = grey ? R : px.readUInt8(i + 2);
  return Math.round(0.2126 * R + 0.7152 * G + 0.0722 * B);
}

/**
 * Per pixel, the lowest and highest luma over the frames (Uint8 each).
 * @param {Buffer[]} pngs
 * @returns {Range}
 */
export function lumaRange(pngs) {
  let w = 0,
    h = 0,
    mn = new Uint8Array(0),
    mx = new Uint8Array(0);
  for (const [at, buf] of pngs.entries()) {
    const img = decode(buf);
    if (at === 0) {
      ({ w, h } = img);
      mn = new Uint8Array(w * h).fill(255);
      mx = new Uint8Array(w * h);
    }
    for (let k = 0; k < w * h; k++) {
      const y = lumaAt(img, k);
      if (y < (mn[k] ?? 255)) {
        mn[k] = y;
      }
      if (y > (mx[k] ?? 0)) {
        mx[k] = y;
      }
    }
  }
  return { w, h, mn, mx };
}

/**
 * One more luma `y` of pixel `k`. The reference follows the luma while it keeps its direction; a move of more than THRESH against it is a turn.
 * `ref` is the reference (-1 before the first frame), `dir` the direction, `n` the turns (15 at most).
 * @param {{ ref: Int16Array, dir: Int8Array, n: Uint8Array }} seen
 * @param {number} k
 * @param {number} y
 */
function follow({ ref, dir, n }, k, y) {
  const from = ref[k] ?? -1,
    way = dir[k] ?? 0;
  if (from < 0) {
    ref[k] = y;
    return;
  }
  const d = y - from;
  if (way >= 0 && d > 0) {
    ref[k] = y;
    if (way === 0 && d > THRESH) {
      dir[k] = 1;
    }
  } else if (way <= 0 && d < 0) {
    ref[k] = y;
    if (way === 0 && d < -THRESH) {
      dir[k] = -1;
    }
  } else if (Math.abs(d) > THRESH) {
    dir[k] = d > 0 ? 1 : -1;
    ref[k] = y;
    const count = n[k] ?? 0;
    if (count < 15) {
      n[k] = count + 1;
    }
  }
}

/**
 * Shimmer under motion: per pixel, how many times its luma turns (rises by more than THRESH, then falls by more than THRESH, or the reverse) over
 * the frames. An edge that passes a pixel turns it once (a thin line: twice); a pixel that flickers turns many times. Returned as `mn` = 0 and
 * `mx` = 255 at `least` turns or more (else the turns times 3, at most THRESH), so `share` and `rangeMap` read it as they read a range.
 * @param {Buffer[]} pngs
 * @param {number} least
 * @returns {Range}
 */
export function turns(pngs, least) {
  let w = 0,
    h = 0,
    seen = { ref: new Int16Array(0), dir: new Int8Array(0), n: new Uint8Array(0) };
  for (const [at, buf] of pngs.entries()) {
    const img = decode(buf);
    if (at === 0) {
      ({ w, h } = img);
      seen = { ref: new Int16Array(w * h).fill(-1), dir: new Int8Array(w * h), n: new Uint8Array(w * h) };
    }
    for (let k = 0; k < w * h; k++) {
      follow(seen, k, lumaAt(img, k));
    }
  }
  // (`share` counts a range over THRESH: a pixel under `least` turns stays at or under it, so only `least` or more count; the map shows 12 grey a turn, white from `least`)
  const mx = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    const count = seen.n[k] ?? 0;
    mx[k] = count >= least ? 255 : Math.min(THRESH, count * 3);
  }
  return { w, h, mn: new Uint8Array(w * h), mx };
}

/** The CRC-32 table of PNG chunks. */
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

/**
 * One PNG chunk: length, kind, data and CRC.
 * @param {string} kind
 * @param {Buffer} data
 */
function chunk(kind, data) {
  const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]),
    out = Buffer.alloc(body.length + 8);
  let c = 0xff_ff_ff_ff;
  for (const b of body) {
    c = (CRC[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  }
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((c ^ 0xff_ff_ff_ff) >>> 0, body.length + 4);
  return out;
}

/**
 * A grey PNG of the luma range per pixel, times 4 (a range of 64 or more is white): where the still picture flickers.
 * @param {Range} range
 */
export function rangeMap({ w, h, mn, mx }) {
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      raw[y * (w + 1) + 1 + x] = Math.min(255, ((mx[k] ?? 0) - (mn[k] ?? 0)) * 4);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Share (%) of the pixels that pass `inRegion` (x, y) whose luma range is above THRESH.
 * @param {Range} range
 * @param {(x: number, y: number) => boolean} inRegion
 */
export function share({ w, h, mn, mx }, inRegion) {
  let n = 0,
    over = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inRegion(x, y)) {
        continue;
      }
      const k = y * w + x;
      n++;
      if ((mx[k] ?? 0) - (mn[k] ?? 0) > THRESH) {
        over++;
      }
    }
  }
  return n === 0 ? 0 : (100 * over) / n;
}
