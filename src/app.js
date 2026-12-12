import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { Router, HttpError, parseCookies, parseForm, readBody, send, redirect, serveFile, clientIp, cookie, PUBLIC_DIR } from './http.js';
import { SESSION_COOKIE, sessionFromToken } from './auth.js';
import { recordPageview, VISIT_COOKIE } from './analytics.js';
import { registerPublic } from './routes/public.js';
import { registerAdmin } from './routes/admin.js';
import { notFoundPage, errorPage } from './views/public.js';
import * as repo from './repo.js';

export const UPLOAD_DIR = () => path.join(config.dataDir, 'uploads');

export function createApp() {
  const router = new Router();
  registerPublic(router);
  registerAdmin(router);
  fs.mkdirSync(UPLOAD_DIR(), { recursive: true });

  async function handle(req, res) {
    const url = new URL(req.url, 'http://local');
    const pathname = url.pathname;

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (pathname.startsWith('/assets/')) {
        const rel = pathname.slice('/assets/'.length);
        if (serveFile(req, res, PUBLIC_DIR, rel, { immutable: rel.startsWith('fonts/') })) return;
      }
      if (pathname.startsWith('/media/')) {
        // An uploaded photograph is public only while it is the photograph of an article readers can see here.
        // Anything else (a draft's, one waiting for a note, one removed, or one on an article taken down) is for
        // signed-in users only, and a reader's copy is checked again on every use (review F20). An account still on
        // a temporary password does not count as signed in here either (review F21).
        let shown = false;
        let signedIn = false;
        try {
          shown = repo.mediaIsPublic(pathname);
          const viewer = shown ? null : sessionFromToken(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
          signedIn = Boolean(viewer) && Number(viewer.user.must_change_password) === 0;
        } catch {
          shown = false;
        }
        if ((shown || signedIn) && serveFile(req, res, UPLOAD_DIR(), pathname.slice('/media/'.length), { cacheControl: shown ? 'public, no-cache' : 'private, no-store' })) return;
      }
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        return res.end();
      }
    }

    const cookies = parseCookies(req.headers.cookie);
    const session = sessionFromToken(cookies[SESSION_COOKIE]);
    const match = router.match(req.method, pathname);
    const safeTopics = () => {
      try {
        return repo.populatedTopics();
      } catch {
        return [];
      }
    };

    if (!match) return send(res, 404, notFoundPage({ topics: safeTopics() }));
    if (match.methodNotAllowed) return send(res, 405, errorPage({ topics: safeTopics(), status: 405, message: 'That action is not available here.' }));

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
    if (!result) return send(res, 404, notFoundPage({ topics: safeTopics() }));
    if (result.redirect) return redirect(res, result.redirect, result.headers || {}, result.status || 303);

    const headers = { ...(result.headers || {}) };
    const status = result.status || 200;
    if (result.track && status === 200 && req.method === 'GET') {
      try {
        const next = recordPageview({ req, url, cookies, articleId: result.track.articleId || null, isEditor: Boolean(session) });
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
      let topics = [];
      try {
        topics = repo.populatedTopics();
      } catch {
        /* ignore */
      }
      if (res.headersSent) return res.end();
      send(res, status, errorPage({ topics, status, message }));
    });
  });
}
