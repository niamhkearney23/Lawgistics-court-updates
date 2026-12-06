/**
 * Fetching that stays on a source's own site (A7).
 *  - https only, on one of the source's allowed_hosts, on the default port, with no user name or password;
 *  - redirects followed by hand (redirect: 'manual'), at most 3, each hop checked the same way;
 *  - the body read through a stream with a cap (5 MB for a feed, 10 MB for a page), aborted past the cap;
 *  - a timeout for the whole request and read (15 s for a feed, 20 s for a page).
 * Nothing here throws: the result says what happened.
 */

export const FEED_TIMEOUT_MS = 15_000;
export const PAGE_TIMEOUT_MS = 20_000;
export const FEED_MAX_BYTES = 5 * 1024 * 1024;
export const PAGE_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
export const USER_AGENT = 'LawgisticsCourtUpdates/1.0 (daily engine; judgments from sources with recorded permission)';

/** A host name in one comparable form (lower case, no trailing dot), or ''. */
export function normaliseHost(h) {
  return String(h ?? '').trim().toLowerCase().replace(/\.$/, '');
}

/** The host of an https address, or '' when it is not a plain https address. */
export function httpsHost(url) {
  try {
    const u = new URL(String(url ?? ''));
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return '';
    return normaliseHost(u.hostname);
  } catch {
    return '';
  }
}

/**
 * Why an address may not be fetched for a source, or '' when it may. allowedHosts is a list of host names;
 * a host matches only exactly (a sub-domain is a different host).
 */
export function linkProblem(url, allowedHosts = []) {
  const raw = String(url ?? '').trim();
  if (!raw) return 'there is no link';
  let u;
  try {
    u = new URL(raw);
  } catch {
    return `"${raw.slice(0, 80)}" is not a web address`;
  }
  if (u.protocol !== 'https:') return `${u.protocol.replace(':', '')} is not https (${raw.slice(0, 80)})`;
  if (u.username || u.password) return `the address carries a user name or password (${u.hostname})`;
  if (u.port && u.port !== '443') return `the address uses port ${u.port} (${u.hostname})`;
  const host = normaliseHost(u.hostname);
  const allowed = (Array.isArray(allowedHosts) ? allowedHosts : []).map(normaliseHost).filter(Boolean);
  if (!allowed.includes(host)) return `${host} is not one of the source's own hosts (${allowed.join(', ') || 'none recorded'})`;
  return '';
}

/** The charset named in a content type, if the decoder knows it; else utf-8. */
function charsetOf(contentType) {
  const m = /charset\s*=\s*"?([A-Za-z0-9_.:-]+)/i.exec(String(contentType ?? ''));
  if (!m) return 'utf-8';
  try {
    new TextDecoder(m[1]);
    return m[1];
  } catch {
    return 'utf-8';
  }
}

/**
 * Read a response body up to maxBytes. Returns { text, bytes, overCap }. When the cap is passed the
 * stream is cancelled, and the text holds only what was read before it.
 */
export async function readCapped(res, maxBytes, contentType = '') {
  const decoder = new TextDecoder(charsetOf(contentType), { fatal: false });
  const declared = Number(res.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    try {
      await res.body?.cancel?.();
    } catch {
      /* already closed */
    }
    return { text: '', bytes: 0, overCap: true };
  }
  const body = res.body;
  if (!body || typeof body.getReader !== 'function') {
    // A body that is not a stream (a minimal fake): read it as text and apply the cap to its length.
    const t = typeof res.text === 'function' ? String(await res.text()) : '';
    const bytes = Buffer.byteLength(t);
    if (bytes > maxBytes) return { text: Buffer.from(t).subarray(0, maxBytes).toString('utf8'), bytes: maxBytes, overCap: true };
    return { text: t, bytes, overCap: false };
  }
  const reader = body.getReader();
  let bytes = 0;
  let text = '';
  let overCap = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new TextEncoder().encode(String(value ?? ''));
      if (bytes + chunk.byteLength > maxBytes) {
        const room = maxBytes - bytes;
        if (room > 0) text += decoder.decode(chunk.subarray(0, room), { stream: true });
        bytes = maxBytes;
        overCap = true;
        break;
      }
      bytes += chunk.byteLength;
      text += decoder.decode(chunk, { stream: true });
    }
  } finally {
    if (overCap) {
      try {
        await reader.cancel();
      } catch {
        /* the stream may already be closed */
      }
    } else {
      try {
        reader.releaseLock();
      } catch {
        /* nothing to release */
      }
    }
  }
  text += decoder.decode();
  return { text, bytes, overCap };
}

/**
 * Fetch an address for a source.
 *  options: { allowedHosts, fetchImpl, timeoutMs, maxBytes, accept, signal }
 * Returns one of:
 *  { ok: true, url (after redirects), status, contentType, text, bytes, overCap }
 *  { ok: false, linkProblem, url }   the address or a redirect leaves the source's hosts or is not https
 *  { ok: false, error, url }          a network error, a timeout, too many redirects or an HTTP error
 */
export async function safeFetch(url, { allowedHosts = [], fetchImpl, timeoutMs = PAGE_TIMEOUT_MS, maxBytes = PAGE_MAX_BYTES, accept = '*/*', signal } = {}) {
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ac.abort(new Error('timed out'));
  }, timeoutMs);
  const onOuter = () => ac.abort(new Error('stopped'));
  if (signal) {
    if (signal.aborted) ac.abort(new Error('stopped'));
    else signal.addEventListener('abort', onOuter, { once: true });
  }
  let current = String(url ?? '').trim();
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const problem = linkProblem(current, allowedHosts);
      if (problem) return { ok: false, linkProblem: hop ? `a redirect went elsewhere: ${problem}` : problem, url: current };
      let res;
      try {
        res = await doFetch(current, { redirect: 'manual', signal: ac.signal, headers: { accept, 'user-agent': USER_AGENT } });
      } catch (err) {
        return { ok: false, error: timedOut ? `timed out after ${Math.round(timeoutMs / 1000)} seconds` : `could not fetch: ${String(err?.message ?? err).slice(0, 160)}`, url: current };
      }
      const status = Number(res?.status) || 0;
      if (status >= 300 && status < 400) {
        const location = res.headers?.get?.('location');
        try {
          await res.body?.cancel?.();
        } catch {
          /* nothing to cancel */
        }
        if (!location) return { ok: false, error: `a redirect (${status}) gave no address`, url: current };
        if (hop === MAX_REDIRECTS) return { ok: false, error: `more than ${MAX_REDIRECTS} redirects`, url: current };
        try {
          current = new URL(location, current).href;
        } catch {
          return { ok: false, linkProblem: `a redirect went to an address that cannot be read: ${String(location).slice(0, 80)}`, url: current };
        }
        continue;
      }
      if (status === 0 && res?.type === 'opaqueredirect') return { ok: false, error: 'a redirect could not be read', url: current };
      if (status < 200 || status >= 300) {
        try {
          await res.body?.cancel?.();
        } catch {
          /* nothing to cancel */
        }
        return { ok: false, error: `the server answered ${status || 'with no status'}`, url: current };
      }
      const contentType = String(res.headers?.get?.('content-type') ?? '').toLowerCase();
      let read;
      try {
        read = await readCapped(res, maxBytes, contentType);
      } catch (err) {
        return { ok: false, error: timedOut ? `timed out after ${Math.round(timeoutMs / 1000)} seconds` : `the body could not be read: ${String(err?.message ?? err).slice(0, 160)}`, url: current };
      }
      if (timedOut) return { ok: false, error: `timed out after ${Math.round(timeoutMs / 1000)} seconds`, url: current };
      return { ok: true, url: current, status, contentType, text: read.text, bytes: read.bytes, overCap: read.overCap };
    }
    return { ok: false, error: `more than ${MAX_REDIRECTS} redirects`, url: current };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onOuter);
  }
}

/** The kind of a content type that a page fetch keeps: 'html', 'text', or '' (not kept). */
export function keptKind(contentType) {
  const t = String(contentType ?? '').split(';')[0].trim().toLowerCase();
  if (t === 'text/html') return 'html';
  if (t === 'text/plain') return 'text';
  return '';
}
