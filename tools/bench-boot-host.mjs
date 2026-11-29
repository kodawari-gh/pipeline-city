// The build and the static host of `tools/bench-boot.mjs`.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** @type {Record<string, string>} */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
};
const SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.wasm', '.svg', '.bin']);

/**
 * The files under `dir`, as paths from `base` with `/`.
 * @param {string} dir
 * @returns {string[]}
 */
function listFiles(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p, base) : [p.slice(base.length + 1).replaceAll(path.sep, '/')];
  });
}

/**
 * One file as the host sends it.
 * @param {string} file
 * @param {string} enc `gzip`, `br` or `none`
 */
function hostedFile(file, enc) {
  const raw = readFileSync(file),
    ext = path.extname(file),
    squeeze = enc !== 'none' && SQUEEZE.has(ext);
  const squeezed = () =>
    enc === 'br'
      ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })
      : gzipSync(raw, { level: 9 });
  return {
    body: squeeze ? squeezed() : raw,
    squeeze,
    type: MIME[ext] ?? 'application/octet-stream',
    etag: `"${createHash('md5').update(raw).digest('hex').slice(0, 16)}"`,
  };
}

/**
 * A static host as a real one behaves: text squeezed, an ETag, and a 10 minute cache (GitHub Pages' default). `vite preview` sends
 * text as it is, which is not what a visitor gets.
 * @param {string} dir
 * @param {string} enc `gzip`, `br` or `none`
 */
export async function serve(dir, enc) {
  const files = new Map(listFiles(dir).map((rel) => [`/${rel}`, hostedFile(path.join(dir, rel), enc)]));
  const server = createServer((req, res) => {
    const wanted = decodeURIComponent((req.url ?? '/').split('?')[0] ?? ''),
      f = files.get(wanted === '/' ? '/index.html' : wanted);
    if (f === undefined) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const head = {
      'Content-Type': f.type,
      'Cache-Control': 'public, max-age=600',
      ETag: f.etag,
      ...(f.squeeze ? { 'Content-Encoding': enc } : {}),
    };
    if (req.headers['if-none-match'] === f.etag) {
      res.writeHead(304, head);
      res.end();
      return;
    }
    res.writeHead(200, { ...head, 'Content-Length': f.body.length });
    res.end(f.body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const at = server.address();
  if (at === null || typeof at === 'string') {
    throw new TypeError('the host has no port');
  }
  return {
    url: `http://127.0.0.1:${at.port}/`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/**
 * Builds the game into `out`; a failed build ends the run.
 * @param {string} out
 */
export async function build(out) {
  console.log('Building the game (vite build) ...');
  const b = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out, '--emptyOutDir'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  /** @param {unknown} chunk */
  const keep = (chunk) => {
    log += String(chunk);
  };
  b.stdout.on('data', keep);
  b.stderr.on('data', keep);
  /** @type {Promise<number | null>} */
  const ended = new Promise((resolve) => {
    b.on('exit', resolve);
  });
  const code = await ended;
  if (code !== null && code !== 0) {
    console.log(log.slice(-4000));
    console.log('The build failed.');
    process.exit(1);
  }
}
