import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { Router, HttpError, parseCookies, parseForm, readBody, send, redirect, serveFile, clientIp, cookie, atHelpAddress, PUBLIC_DIR } from './http.js';
import { SESSION_COOKIE, sessionFromToken } from './auth.js';
import { recordPageview, VISIT_COOKIE } from './analytics.js';
import { registerPublic } from './routes/public.js';
import { registerAdmin } from './routes/admin.js';
import { registerScamHelpSite, visibleLangs, asWritten } from './routes/scamhelp.js';
import { notFoundPage, errorPage } from './views/public.js';
import { scamNotFoundPage, scamErrorPage } from './views/scamhelp.js';
import * as repo from './repo.js';
import { CSS_V, UPLOAD_NAME } from './assets.js';

export const UPLOAD_DIR = () => path.join(config.dataDir, 'uploads');

/** A list for an error page. An error page must never fail, so a list that cannot be read is an empty one. */
function safe(read) {
  try {
    return read();
  } catch {
    return [];
  }
}

export function createApp() {
  const router = new Router();
  registerPublic(router);
  registerAdmin(router);
  // The scam first aid pages can have an address of their own (SCAM_HELP_URL). That address gets a router of its
  // own with those pages and nothing else on it, so no page of the publication or the workspace can be opened there.
  const helpRouter = config.scamHelpUrl ? new Router() : null;
  if (helpRouter) registerScamHelpSite(helpRouter);
  fs.mkdirSync(UPLOAD_DIR(), { recursive: true });

  /** "Not found" and "that did not work", in the dress of the site that was asked for. */
  const pagesFor = (help) => (help
    ? {
        notFound: () => scamNotFoundPage({ langs: safe(visibleLangs) }),
        error: (status, message) => scamErrorPage({ status, message, langs: safe(visibleLangs) }),
      }
    : {
        notFound: () => notFoundPage({ topics: safe(repo.populatedTopics) }),
        error: (status, message) => errorPage({ topics: safe(repo.populatedTopics), status, message }),
      });

  async function handle(req, res) {
    const help = atHelpAddress(req);
    const pages = pagesFor(help);
    let url;
    try {
      url = new URL(req.url, 'http://local');
    } catch {
      return send(res, 404, pages.notFound()); // an address that cannot be read, such as "//", holds no page
    }
    const pathname = url.pathname;

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (pathname.startsWith('/assets/')) {
        const rel = pathname.slice('/assets/'.length);
        // Fonts are renamed when replaced; the stylesheet is immutable only at its current hash.
        const versioned = rel.startsWith('fonts/') || (rel === 'css/site.css' && Boolean(CSS_V) && url.searchParams.get('v') === CSS_V);
        if (serveFile(req, res, PUBLIC_DIR, rel, { immutable: versioned, maxAge: rel.startsWith('img/') ? 86400 : 300 })) return;
      }
      // Uploaded pictures belong to the publication's stories. The scam first aid address does not serve them.
      if (!help && pathname.startsWith('/media/')) {
        const name = pathname.slice('/media/'.length);
        if (serveFile(req, res, UPLOAD_DIR(), name, { immutable: UPLOAD_NAME.test(name), maxAge: 86400 })) return;
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        return res.end();
      }
    }

    const cookies = parseCookies(req.headers.cookie);
    // Nobody is signed in at the scam first aid address: the workspace is not there, and its cookie is not sent there.
    const session = help ? null : sessionFromToken(cookies[SESSION_COOKIE]);
    const match = (help ? helpRouter : router).match(req.method, pathname);

    if (!match) {
      // A scam first aid address typed in capitals is sent to the address as written, on whichever site was asked.
      const typed = req.method === 'GET' || req.method === 'HEAD' ? asWritten(pathname) : null;
      if (typed) return redirect(res, typed.path + url.search, { 'Cache-Control': 'no-cache' }, typed.status);
      return send(res, 404, pages.notFound());
    }
    if (match.methodNotAllowed) return send(res, 405, pages.error(405, 'That action is not available here.'));

    let formCache;
    const ctx = {
      req, res, url, cookies, session,
      params: match.params,
      query: url.searchParams,
      ip: clientIp(req),
      form: async () => (formCache ??= parseForm(await readBody(req, 300 * 1024))),
      raw: (limit) => readBody(req, limit),
    };

    const result = await match.handler(ctx);
    if (res.writableEnded) return;
    if (!result) return send(res, 404, pages.notFound());
    if (result.redirect) return redirect(res, result.redirect, result.headers || {}, result.status || 303);

    const headers = { ...(result.headers || {}) };
    const status = result.status || 200;
    if (result.track && status === 200 && req.method === 'GET') {
      try {
        const next = recordPageview({ req, url, cookies, articleId: result.track.articleId || null, isEditor: Boolean(session), path: result.track.path || '', partners: result.track.partners || null });
        if (next) headers['Set-Cookie'] = cookie(VISIT_COOKIE, next, { maxAge: 180 * 86400, httpOnly: true });
      } catch (err) {
        console.error('analytics error:', err.message); // never let measurement break a page
      }
    }
    if (pathname.startsWith('/admin') || pathname.startsWith('/newsletter/')) headers['Cache-Control'] = 'no-store';
    send(res, status, result.body, headers);
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (res.writableEnded) return;
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      const message = err instanceof HttpError ? err.message : 'Something went wrong on our side. Please try again.';
      if (res.headersSent) return res.end();
      send(res, status, pagesFor(atHelpAddress(req)).error(status, message));
    });
  });
}
