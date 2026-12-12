import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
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

export function clientIp(req) {
  if (config.trustProxy) {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || 'unknown';
}

/** Small in-memory sliding-window limiter. Enough for a single-process deployment. */
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  if (config.isTest) return true;
  const t = Date.now();
  const hits = (buckets.get(key) || []).filter((h) => t - h < windowMs);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(t);
  buckets.set(key, hits);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.some((h) => t - h < windowMs)) buckets.delete(k);
  return true;
}

/** POSTs must come from our own pages. Browsers send Origin on cross-site form posts. */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) {
    const site = req.headers['sec-fetch-site'];
    return !site || site === 'same-origin' || site === 'none';
  }
  try {
    const o = new URL(origin);
    return o.host === req.headers.host || origin === config.siteUrl;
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

export function send(res, status, body, headers = {}) {
  const text = body instanceof Safe ? body.s : body;
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS, ...headers });
  res.end(text);
}

export function redirect(res, location, headers = {}, status = 303) {
  res.writeHead(status, { Location: location, ...SECURITY_HEADERS, ...headers });
  res.end();
}

export function serveFile(req, res, root, relPath, { immutable = false, cacheControl = '' } = {}) {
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
  const etag = `"${stat.size}-${Math.round(stat.mtimeMs)}"`;
  const headers = {
    'Content-Type': type,
    'Cache-Control': cacheControl || (immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=300'),
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file).pipe(res);
  return true;
}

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
