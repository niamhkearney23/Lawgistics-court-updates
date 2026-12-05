import { config } from '../config.js';
import { sitemapXml } from '../html.js';
import * as repo from '../repo.js';
import * as scamHelp from '../scamhelp.js';
import { scamHelpPage, scamAboutPage } from '../views/scamhelp.js';
import { HttpError, rateLimit, sameOrigin } from '../http.js';
import { recordConversion, countable, SCAM_EVENTS } from '../analytics.js';

/*
 * Scam first aid: the routes.
 *
 * Each language is public only while a lawyer's sign-off of its exact text stands. Until then its addresses are a
 * 404. In preview mode the draft is shown, marked as a draft.
 *
 * The pages live in one of two places. By default they are part of the publication's site. If SCAM_HELP_URL is
 * set they have an address of their own, which answers with these pages and nothing else (registerScamHelpSite),
 * and the publication's addresses for them send readers there (registerScamHelpMoved).
 */

// Browsers and proxies are told to ask again every time, so a page that is taken down is gone at once.
const FRESH = { 'Cache-Control': 'no-cache' };
const TEXT = { 'Content-Type': 'text/plain; charset=utf-8' };

const visible = (lang) => scamHelp.status(lang).live || config.demoMode;
/** The languages a reader can open right now, in the order they are offered. */
export const visibleLangs = () => scamHelp.LANGS.filter(visible);

/** The public pages for the sitemap of whichever site they live on, dated by their sign-off. */
export function sitemapEntries() {
  return scamHelp.LANGS.map((l) => scamHelp.status(l)).filter((st) => st.live).flatMap((st) => {
    const p = scamHelp.PAGES[st.lang];
    return [[p.path, st.signoff.created_at], [p.site.path, st.signoff.created_at]];
  });
}

/**
 * A page address typed with capital letters, as a poster or a phone's keyboard may write it ("/SCAM", "/Kena-Scam").
 * Addresses are matched letter for letter, so such a reader would get "page not found" at the worst moment.
 * The answer is where to send them: the address as it is written here. It is null for any other address, and for a
 * page that cannot be opened, so nothing answers before a sign-off.
 */
const WRITTEN = new Map(scamHelp.LANGS.flatMap((l) => {
  const p = scamHelp.PAGES[l];
  return [p.path, p.site.path, p.shortPath].map((x) => [x, l]);
}));
export function asWritten(pathname) {
  const typed = pathname.replace(/\/$/, '');
  const lower = typed.toLowerCase();
  const lang = lower === typed ? null : WRITTEN.get(lower);
  try {
    return lang && visible(lang) ? { path: lower, status: scamHelp.status(lang).live ? 301 : 302 } : null;
  } catch {
    return null;
  }
}

/** The pages themselves, and the two counts they send. Registered on whichever address the pages live at. */
export function registerScamHelp(router) {
  // After a reader answers "Did this page help?", the page comes back once with a thank-you in place of the question.
  // The address carries the minute of the answer and nothing else. A few minutes later the same address is the
  // ordinary page again, so a link copied from the address bar never opens on "Thank you" for the next person.
  const minuteNow = () => Math.floor(Date.now() / 60000);
  const justAnswered = (ctx) => {
    const stamp = ctx.query.get('thanks') || '';
    if (!/^\d{6,10}$/.test(stamp)) return false;
    const age = minuteNow() - Number(stamp);
    return age >= 0 && age <= 2;
  };

  for (const lang of scamHelp.LANGS) {
    const p = scamHelp.PAGES[lang];
    const shown = (render) => (ctx) => {
      const st = scamHelp.status(lang);
      if (!st.live && !config.demoMode) return null;
      return { status: 200, headers: FRESH, ...render(ctx, st, { lang, signoff: st.live ? st.signoff : null, langs: visibleLangs(), settings: repo.allSettings() }) };
    };

    router.get(p.path, shown((ctx, st, page) => {
      const thanks = justAnswered(ctx);
      // An open is filed under the page's one address, however it was typed. A link's tag is kept only if it names a
      // listed partner. A list of partners, even an empty one, also tells the counter to leave the visit cookie alone.
      const track = st.live && !thanks ? { path: p.path, partners: scamHelp.partners() } : false;
      return { body: scamHelpPage({ ...page, thanks }), track };
    }));

    // Who publishes the page, how it is checked and what it records. Part of the same signed text. Opening it is not counted.
    router.get(p.site.path, shown((_ctx, _st, page) => ({ body: scamAboutPage(page) })));

    // The picture shown when the link is shared. Like the page, it answers only while the sign-off stands.
    // Its address carries the text version, so an earlier version's picture is a 404.
    router.get(scamHelp.cardPath(lang), () => {
      const png = visible(lang) ? scamHelp.shareCard(lang) : null;
      return png ? { status: 200, headers: { 'Content-Type': 'image/png', ...FRESH }, body: png } : null;
    });

    // A short address that is easy to say aloud. A link's tag is carried along, so a partner can be given the short address.
    router.get(p.shortPath, (ctx) => (visible(lang) ? { redirect: p.path + ctx.url.search, status: scamHelp.status(lang).live ? 301 : 302, headers: FRESH } : null));
  }

  // Counts for the page. The body carries an action and a language, and nothing about the reader.
  const scamCount = async (ctx, allowed) => {
    if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
    const form = await ctx.form();
    const lang = scamHelp.LANGS.includes(form.l) ? form.l : '';
    if (!lang || !allowed.includes(form.a)) throw new HttpError(400, 'We could not process that.');
    if (!scamHelp.status(lang).live) return null;
    const p = scamHelp.PAGES[lang].path;
    // Too many from one address in a short time are dropped quietly: a reader in a hurry never sees an error.
    // The address is used for this and nothing else. It is not stored, and the limiter forgets it within 15 minutes.
    if (countable(ctx.req, Boolean(ctx.session)) && rateLimit(`scam-${form.a}:${ctx.ip}`, form.a === 'call' ? 20 : 4, 10 * 60 * 1000)) {
      try {
        recordConversion(SCAM_EVENTS[form.a], { path: p });
      } catch (err) {
        console.error('analytics error:', err.message); // a count that cannot be saved must never put an error page in front of this reader
      }
    }
    return p;
  };
  router.post('/scam-help/count', async (ctx) => ((await scamCount(ctx, ['call'])) ? { status: 204, body: '' } : null));
  router.post('/scam-help/feedback', async (ctx) => {
    const p = await scamCount(ctx, ['yes', 'no']);
    return p ? { redirect: `${p}?thanks=${minuteNow()}#feedback` } : null;
  });
}

/**
 * An address of the pages' own: the pages, a front door that leads to them, and the two files search engines ask
 * for. Nothing else of the publication answers here.
 */
export function registerScamHelpSite(router) {
  registerScamHelp(router);

  // The bare address leads to the page: in English if that can be opened, otherwise in the language that can.
  // It is a lasting answer only once the English page is public. A link's tag is carried along, so a partner can be given the bare address.
  router.get('/', (ctx) => {
    const lang = visibleLangs()[0];
    if (!lang) return null;
    const settled = lang === scamHelp.REFERENCE_LANG && scamHelp.status(lang).live;
    return { redirect: scamHelp.PAGES[lang].path + ctx.url.search, status: settled ? 301 : 302, headers: FRESH };
  });

  router.get('/robots.txt', () => ({
    status: 200,
    headers: TEXT,
    body: config.demoMode ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nDisallow:\n\nSitemap: ${config.scamHelpUrl}/sitemap.xml\n`,
  }));

  router.get('/sitemap.xml', () => ({ status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8' }, body: sitemapXml(config.scamHelpUrl, sitemapEntries()) }));
}

/**
 * When the pages have an address of their own, the publication's addresses for them send readers there, so a link
 * or a printed address given out earlier still works. Like the pages, they answer only while the page can be opened.
 * A link's tag is carried along, so a partner's link is still counted.
 */
export function registerScamHelpMoved(router) {
  const moved = (lang, path) => (ctx) => (visible(lang) ? { redirect: config.scamHelpUrl + path + ctx.url.search, status: scamHelp.status(lang).live ? 301 : 302, headers: FRESH } : null);
  for (const lang of scamHelp.LANGS) {
    const p = scamHelp.PAGES[lang];
    router.get(p.path, moved(lang, p.path));
    router.get(p.site.path, moved(lang, p.site.path));
    router.get(p.shortPath, moved(lang, p.path));
    router.get(scamHelp.cardPath(lang), moved(lang, scamHelp.cardPath(lang)));
  }
}
