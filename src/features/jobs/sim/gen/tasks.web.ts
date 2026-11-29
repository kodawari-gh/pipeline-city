// The network jobs: what a client asks of a server over the wire. The wire part (how much arrives and how much goes back, and so which plan is worth
// having) is data in net/specs.ts `jobSizes`; the part the machine runs is a small program for the work the request is about: assembling a response, adding
// up an order, looking a name up, checking a form, searching text, scanning an upload, filtering a video chunk, shrinking an image. Each prints `#NN label value OK`.
// Their kernels are in `tasks.web.kernels.ts`.

import { must } from '../../../cpu/sim/must';
import { Builder, BUF_BASE } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';
import { closeLine, hash5, openLine, packWords, pow2, words } from './lines';
import { copyBlock } from './tasks.memory.kernels';
import { bsearch, dotWords, downsample, formCheck, mapSum, pairCount, sigScan } from './tasks.web.kernels';

// ---------- page: put the response together ----------

const webPage: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 16 * p.scale,
    body = Array.from({ length: n }, () => rng.nextU32());
  let h = 5381;
  for (const w of body) {
    h = hash5(h, w);
  }
  const data = b.ns('body');
  const o = openLine(b, p, { label: 'page ' });
  const copy = b.add(copyBlock(b.ns('copy')), 4 * n);
  b.emit(`li a0, ${BUF_BASE}`, `la a1, ${data}`, `li a2, ${n}`, `call ${copy}`);
  const checksum = b.add(K.checksum(b.ns('checksum')), 4 * n);
  b.emit(`li a1, ${BUF_BASE}`, `li a2, ${n}`, `call ${checksum}`);
  b.addData(words(data, body));
  return closeLine(o, 'web.page request', h);
};

// ---------- api: the total of an order ----------

const webApi: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 4 * p.scale,
    price = Array.from({ length: n }, () => 1 + rng.nextInt(99)),
    qty = Array.from({ length: n }, () => 1 + rng.nextInt(9));
  const total = price.reduce((s, v, i) => s + v * must(qty[i], 'quantity'), 0);
  const dA = b.ns('price'),
    dB = b.ns('qty');
  const o = openLine(b, p, { label: 'api total=' });
  const dot = b.add(dotWords(b.ns('dot')), 8 * n);
  b.emit(`la a0, ${dA}`, `la a1, ${dB}`, `li a2, ${n}`, `call ${dot}`);
  b.addData([...words(dA, price), ...words(dB, qty)]);
  return closeLine(o, 'web.api request', total);
};

// ---------- dns: look names up in a sorted table ----------

/** The sum of the positions a binary search finds the keys at in the sorted table. */
function positionSum(table: number[], keys: number[]): number {
  let sum = 0;
  for (const key of keys) {
    let lo = 0,
      hi = table.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (table[mid] === key) {
        sum += mid;
        break;
      }
      if (must(table[mid], 'table entry') < key) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
  }
  return sum;
}

const webDns: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const size = 16 * pow2(p.scale),
    names = 4 * p.scale;
  const table: number[] = [];
  let v = 10 + rng.nextInt(20);
  for (let i = 0; i < size; i++) {
    table.push(v);
    v += 3 + rng.nextInt(40);
  }
  const keys = Array.from({ length: names }, () => must(table[rng.nextInt(size)], 'table entry'));
  const sum = positionSum(table, keys);
  const dT = b.ns('table'),
    dK = b.ns('keys');
  const o = openLine(b, p, { label: 'dns slot=' });
  const lookup = b.add(bsearch(b.ns('lookup'), size), 4 * size);
  b.emit(`la a0, ${dT}`, `la a2, ${dK}`, `li a3, ${names}`, `call ${lookup}`);
  b.addData([...words(dT, table), ...words(dK, keys)]);
  return closeLine(o, 'web.dns request', sum);
};

// ---------- form: check what was typed ----------

const FORM_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -';

const webForm: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 32 * p.scale,
    text = Array.from({ length: n }, () => must(FORM_CHARS.codePointAt(rng.nextInt(FORM_CHARS.length)), 'character'));
  const digits = text.filter((c) => c >= 48 && c <= 57).length;
  const caps = text.filter((c) => c >= 65 && c <= 90).length;
  const data = b.ns('form');
  const o = openLine(b, p, { label: 'form ok=' });
  const check = b.add(formCheck(b.ns('check')), n);
  b.emit(`la a0, ${data}`, `li a1, ${n}`, `call ${check}`);
  b.addData(words(data, packWords(text)));
  return closeLine(o, 'web.form request', digits + 2 * caps);
};

// ---------- search: find a pair of letters ----------

const webSearch: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 48 * p.scale,
    text = Array.from({ length: n + 1 }, () => 97 + rng.nextInt(4));
  const c0 = 97 + rng.nextInt(4),
    c1 = 97 + rng.nextInt(4);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    if (text[i] === c0 && text[i + 1] === c1) {
      hits++;
    }
  }
  const data = b.ns('text');
  const o = openLine(b, p, { label: 'find=' });
  const find = b.add(pairCount(b.ns('find')), n + 1);
  b.emit(`la a0, ${data}`, `li a1, ${n}`, `li a2, ${c0}`, `li a3, ${c1}`, `call ${find}`);
  b.addData(words(data, packWords(text)));
  return closeLine(o, 'web.search request', hits);
};

// ---------- upload: scan a file for a signature ----------

const webUpload: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 32 * p.scale,
    file = Array.from({ length: n }, () => rng.nextU32());
  const mask = 7,
    sig = rng.nextInt(8);
  const hits = file.filter((w) => (w & mask) === sig).length;
  const data = b.ns('file');
  const o = openLine(b, p, { label: 'scan=' });
  const scan = b.add(sigScan(b.ns('scan')), 4 * n);
  b.emit(`la a0, ${data}`, `li a1, ${n}`, `li a2, ${mask}`, `li a3, ${sig}`, `call ${scan}`);
  b.addData(words(data, file));
  return closeLine(o, 'web.upload request', hits);
};

// ---------- video: filter a chunk ----------

const webVideo: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const n = 48 * p.scale,
    chunk = Array.from({ length: n }, () => rng.nextInt(4096));
  const sum = chunk.reduce((s, w) => s + ((Math.imul(w, 3) + 1) >>> 1), 0);
  const data = b.ns('chunk');
  const o = openLine(b, p, { label: 'video ' });
  const filter = b.add(mapSum(b.ns('filter')), 4 * n);
  b.emit(`la a0, ${data}`, `li a1, ${n}`, `call ${filter}`);
  b.addData(words(data, chunk));
  return closeLine(o, 'web.video request', sum);
};

// ---------- image: make a picture smaller ----------

/** The sum of the pixels of the w x w image shrunk to half the size, each new pixel the average of a 2 x 2 block. */
function halvedSum(px: number[], w: number): number {
  let sum = 0;
  const at = (i: number): number => must(px[i], 'pixel');
  for (let r = 0; r < w; r += 2) {
    for (let c = 0; c < w; c += 2) {
      sum += (at(r * w + c) + at(r * w + c + 1) + at((r + 1) * w + c) + at((r + 1) * w + c + 1)) >> 2;
    }
  }
  return sum;
}

const webImage: buildTypes.TemplateFn = (rng, p) => {
  const b = new Builder();
  const w = 8 * pow2(p.scale),
    px = Array.from({ length: w * w }, () => rng.nextInt(256));
  const sum = halvedSum(px, w);
  const data = b.ns('image');
  const o = openLine(b, p, { label: 'image ' });
  const down = b.add(downsample(b.ns('down')), w * w);
  b.emit(`la a0, ${data}`, `li a1, ${w}`, `call ${down}`);
  b.addData(words(data, packWords(px)));
  return closeLine(o, 'web.image request', sum);
};

export const WEB_TEMPLATES: Record<string, buildTypes.TemplateFn> = {
  'web.page': webPage,
  'web.api': webApi,
  'web.dns': webDns,
  'web.form': webForm,
  'web.search': webSearch,
  'web.upload': webUpload,
  'web.video': webVideo,
  'web.image': webImage,
};
