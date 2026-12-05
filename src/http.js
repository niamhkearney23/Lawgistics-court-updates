import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { config, nameOf } from './config.js';
import { Safe } from './html.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = path.join(here, '..', 'public');

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* ignore malformed cookie */
    }
  }
  return out;
}

export function cookie(name, value, { maxAge, httpOnly = true, path: p = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${p}`, 'SameSite=Lax'];
  if (httpOnly) parts.push('HttpOnly');
  if (config.siteUrl.startsWith('https://')) parts.push('Secure');
  if (maxAge !== undefined) parts.push(`Max-Age=${maxAge}`);
  return parts.join('; ');
}

export async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'That is too large to accept.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Parse application/x-www-form-urlencoded. Repeated keys become arrays. */
export function parseForm(buf) {
  const out = {};
  for (const [k, v] of new URLSearchParams(buf.toString('utf8'))) {
    if (k in out) out[k] = [].concat(out[k], v);
    else out[k] = v;
  }
  return out;
}

/** The addresses in X-Forwarded-For, in the order the proxies added them. */
export function forwardedFor(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/**
 * The address a request came from, for rate limits. It is never stored.
 * Each proxy adds the address it received the request from to the end of X-Forwarded-For. With TRUST_PROXY=1 the
 * last entry was written by our own proxy and is the reader's address; with 2, the one before it. Anything further
 * to the left was sent by the reader's own software and can say whatever it likes, so it is never used: otherwise
 * anyone could dodge every rate limit by sending a different made-up address each time.
 */
export function clientIp(req) {
  if (config.trustProxy) {
    const fwd = forwardedFor(req);
    const own = fwd[fwd.length - config.trustProxy];
    if (own) return own;
  }
  return req.socket.remoteAddress || 'unknown';
}

/**
 * Small in-memory sliding-window limiter. Enough for a single-process deployment.
 *
 * Its keys hold readers' internet addresses, so nothing is kept longer than it is needed. No window is longer than
 * LIMIT_WINDOW_MAX, and every LIMIT_SWEEP each key whose requests have all aged out is dropped. An address is
 * therefore gone from memory within LIMIT_WINDOW_MAX + LIMIT_SWEEP of its last counted request: 15 minutes, the
 * figure the scam first aid pages give readers. Change these two numbers and that sentence has to change with them.
 */
export const LIMIT_WINDOW_MAX = 10 * 60 * 1000;
export const LIMIT_SWEEP = 5 * 60 * 1000;

export function createLimiter() {
  const buckets = new Map(); // key -> { hits: times of the requests still inside the window, windowMs }
  const fresh = (b, t) => b.hits.filter((h) => t - h < b.windowMs);
  function sweep(t = Date.now()) {
    for (const [key, b] of buckets) {
      b.hits = fresh(b, t);
      if (!b.hits.length) buckets.delete(key);
    }
  }
  function allow(key, max, windowMs, t = Date.now()) {
    const b = { hits: buckets.get(key)?.hits || [], windowMs: Math.min(windowMs, LIMIT_WINDOW_MAX) };
    b.hits = fresh(b, t);
    const ok = b.hits.length < max;
    if (ok) b.hits.push(t);
    if (b.hits.length) buckets.set(key, b);
    else buckets.delete(key);
    if (buckets.size > 5000) sweep(t);
    return ok;
  }
  // This timer is what keeps the promise for a reader who never comes back: nothing else would look at their key again.
  // It belongs to the limiter, so that no limiter exists without it. It does not keep the server running.
  setInterval(() => sweep(), LIMIT_SWEEP).unref();
  return { allow, sweep, size: () => buckets.size };
}

const limiter = createLimiter();

export function rateLimit(key, max, windowMs) {
  if (config.isTest) return true;
  return limiter.allow(key, max, windowMs);
}

/**
 * Whether a request was made to the scam first aid address, when that page has an address of its own
 * (SCAM_HELP_URL). The Host header alone decides: it is the address the reader's browser asked for.
 * X-Forwarded-Host is never read, because a reader's own software can set it to anything. A proxy in front of the
 * app must therefore pass the name in the Host header through unchanged.
 *
 * It is the name that decides, on whatever port the request arrived. The scam first aid name never shows the
 * publication or the workspace, even if the server can be reached on a second port or a proxy adds one to the header.
 */
export function atHelpAddress(req) {
  return Boolean(config.scamHelpUrl) && nameOf(req.headers.host) === config.scamHelpName;
}

/**
 * POSTs must come from our own pages. Browsers send Origin on cross-site form posts.
 *
 * The publication and the scam first aid address are two sites for this purpose. A page on one cannot post to the
 * other: the workspace takes nothing from the help address, and the help address takes its counts from its own pages only.
 */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) {
    const site = req.headers['sec-fetch-site'];
    return !site || site === 'same-origin' || site === 'none';
  }
  try {
    if (new URL(origin).host === String(req.headers.host || '').toLowerCase()) return true;
    // Behind a proxy that changes the Host header (adds a port to it, say), each site's public address is still its own.
    return origin === (atHelpAddress(req) ? config.scamHelpUrl : config.siteUrl);
  } catch {
    return false;
  }
}

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
};

/* ---------- compression ---------- */

const COMPRESSIBLE = /^(text\/|application\/(xml|rss\+xml|json)|image\/svg\+xml)/;

/** The best encoding the client accepts: brotli, then gzip, else none. */
function pickEncoding(req) {
  const ae = String(req?.headers?.['accept-encoding'] || '');
  return /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
}

function encode(buf, enc, quality) {
  return enc === 'br'
    ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } })
    : zlib.gzipSync(buf, { level: 6 });
}

export function send(res, status, body, headers = {}) {
  const text = body instanceof Safe ? body.s : body;
  const merged = { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS, ...headers };
  const buf = Buffer.isBuffer(text) ? text : Buffer.from(text == null ? '' : String(text));
  const enc = pickEncoding(res.req);
  // Pages marked no-store (the workspace, newsletter links) carry CSRF and subscriber tokens: never compress them (BREACH).
  const noStore = /no-store/.test(String(merged['Cache-Control'] || ''));
  if (enc && !noStore && status !== 204 && status !== 304 && buf.length >= 1024 && COMPRESSIBLE.test(merged['Content-Type'])) {
    const out = encode(buf, enc, 5);
    res.writeHead(status, { ...merged, 'Content-Encoding': enc, Vary: 'Accept-Encoding', 'Content-Length': out.length });
    return res.end(res.req?.method === 'HEAD' ? undefined : out);
  }
  res.writeHead(status, { ...merged, Vary: 'Accept-Encoding', 'Content-Length': buf.length });
  res.end(res.req?.method === 'HEAD' ? undefined : buf);
}

export function redirect(res, location, headers = {}, status = 303) {
  res.writeHead(status, { Location: location, ...SECURITY_HEADERS, ...headers });
  res.end();
}

export function serveFile(req, res, root, relPath, { immutable = false, maxAge = 300 } = {}) {
  const file = path.normalize(path.join(root, relPath));
  if (!file.startsWith(root + path.sep)) return false;
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const type = MIME[path.extname(file).toLowerCase()];
  if (!type) return false;
  const enc = COMPRESSIBLE.test(type) && stat.size >= 1024 ? pickEncoding(req) : null;
  const base = `${stat.size}-${Math.round(stat.mtimeMs)}`;
  const etag = `"${base}${enc ? `-${enc}` : ''}"`;
  const headers = {
    'Content-Type': type,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : `public, max-age=${maxAge}`,
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    ...(COMPRESSIBLE.test(type) ? { Vary: 'Accept-Encoding' } : {}),
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  if (enc) {
    // Static text is compressed once at the highest brotli setting and kept until the file changes.
    const key = `${file}|${base}|${enc}`;
    let out = compressed.get(key);
    if (!out) {
      out = encode(fs.readFileSync(file), enc, 11);
      compressed.set(key, out);
    }
    res.writeHead(200, { ...headers, 'Content-Encoding': enc, 'Content-Length': out.length });
    res.end(req.method === 'HEAD' ? undefined : out);
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file).pipe(res);
  return true;
}
const compressed = new Map();

/** Router: routes are { method, pattern, handler }. Patterns use :name segments. */
export class Router {
  constructor() {
    this.routes = [];
  }
  add(method, pattern, handler) {
    const names = [];
    const re = new RegExp(
      '^' +
        pattern.replace(/:[a-zA-Z]+/g, (m) => {
          names.push(m.slice(1));
          return '([^/]+)';
        }) +
        '/?$',
    );
    this.routes.push({ method, re, names, handler });
  }
  get(p, h) {
    this.add('GET', p, h);
  }
  post(p, h) {
    this.add('POST', p, h);
  }
  match(method, pathname) {
    const m = method === 'HEAD' ? 'GET' : method;
    let pathMatched = false;
    for (const r of this.routes) {
      const hit = r.re.exec(pathname);
      if (!hit) continue;
      pathMatched = true;
      if (r.method !== m) continue;
      const params = {};
      r.names.forEach((n, i) => {
        try {
          params[n] = decodeURIComponent(hit[i + 1]);
        } catch {
          params[n] = hit[i + 1];
        }
      });
      return { handler: r.handler, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  }
}
