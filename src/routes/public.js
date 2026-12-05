import { esc } from '../html.js';
import { config, mailConfigured } from '../config.js';
import { TOPIC_BY_SLUG, KINDS } from '../constants.js';
import * as repo from '../repo.js';
import * as view from '../views/public.js';
import { BRAND, SITE_DESCRIPTION } from '../views/layout.js';
import { HttpError, rateLimit, sameOrigin } from '../http.js';
import { recordConversion, countable, SCAM_EVENTS } from '../analytics.js';
import * as scamHelp from '../scamhelp.js';
import { scamHelpPage } from '../views/scamhelp.js';
import { sendMail, confirmationEmail } from '../mailer.js';
import { plainText } from '../markdown.js';
import { courtEdit, libraryStats } from '../library.js';
import { helpOpen } from '../workflow.js';
import { html } from '../html.js';

const PER_PAGE = 12;
const page = (body, extra = {}) => ({ status: 200, body, ...extra });

/**
 * The page number of a list. Only 2 to 9999, written plainly, is a page of its own; ?page=1 and anything malformed
 * is sent to the list's own address (keeping any other query), so every page has one address.
 */
function pageParam(ctx, path) {
  const raw = ctx.query.get('page');
  if (raw === null) return { n: 1 };
  if (/^[1-9]\d{0,3}$/.test(raw) && raw !== '1') return { n: Number(raw) };
  const rest = new URLSearchParams(ctx.query);
  rest.delete('page');
  const qs = rest.toString();
  return { redirect: { redirect: path + (qs ? `?${qs}` : ''), status: 301 } };
}
const safePath = (v) => (typeof v === 'string' && /^\/[A-Za-z0-9\-/_]*$/.test(v) && v.length <= 200 ? v : '/');

async function guardedForm(ctx, bucket, max = 8) {
  if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
  if (!rateLimit(`${bucket}:${ctx.ip}`, max, 10 * 60 * 1000)) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  const form = await ctx.form();
  if (form.website) throw new HttpError(400, 'We could not process that form.');
  return form;
}

/** Shared newsletter subscribe logic. Returns { ok, problems } or { ok, heading, paragraphs, manage }. */
async function subscribe({ email, topics, audience, src }) {
  const doubleOptIn = mailConfigured();
  const res = repo.saveSubscriber({ email, topics, audience, sourcePath: src, consentText: view.CONSENT_NEWSLETTER, doubleOptIn });
  if (!res.ok) return res;
  const s = res.subscriber;
  if (res.state === 'already') {
    if (doubleOptIn) {
      await sendMail({
        to: s.email,
        subject: 'You are already subscribed to Lawgistics Malaysia',
        text: `Someone, probably you, tried to subscribe this address again. You are already on the list.\n\nManage your preferences or unsubscribe:\n${config.siteUrl}/newsletter/preferences?token=${s.token}`,
      });
    }
    return { ok: true, heading: 'You are on the list.', paragraphs: ['This address is subscribed to the Lawgistics Malaysia newsletter.'] };
  }
  if (res.state === 'pending') {
    const sent = await sendMail(confirmationEmail(s));
    if (!sent.ok) {
      return { ok: false, status: 502, problems: ['We saved your request, but could not send the confirmation email. Please try again in a few minutes.'] };
    }
    return {
      ok: true,
      heading: 'One more step: check your inbox.',
      paragraphs: [`We have sent a confirmation link to ${s.email}. Your subscription starts when you click it.`, 'If it does not arrive in a few minutes, check your spam folder.'],
    };
  }
  recordConversion('newsletter_signup', { path: src });
  return {
    ok: true,
    heading: 'You are subscribed.',
    paragraphs: [`We have saved ${s.email}. You will get the next edition.`],
    manage: `/newsletter/preferences?token=${encodeURIComponent(s.token)}`,
  };
}

export function registerPublic(router) {
  const topics = () => repo.populatedTopics();

  router.get('/', () => {
    const all = repo.publicArticles({ limit: 40 });
    const updates = all.filter((a) => a.kind === 'court_update');
    const explainers = all.filter((a) => a.kind === 'explainer');
    const lead = updates[0] || explainers[0] || null;
    return page(
      view.homePage({
        lead,
        brief: updates.filter((a) => a !== lead).slice(0, 4),
        explainers: explainers.filter((a) => a !== lead).slice(0, 4),
        edit: courtEdit(6),
        editStats: libraryStats(),
        topics: topics(),
        topicCounts: repo.topicCounts(),
        recent: all.slice(0, 3),
        settings: repo.allSettings(),
      }),
      { track: true },
    );
  });

  router.get('/court-edit', () => page(view.courtEditPage({ edit: courtEdit(40), stats: libraryStats() }), { track: true }));

  const latestUpdates = () => repo.publicArticles({ kind: 'court_update', limit: 3 });
  router.get('/for-lawyers', () => page(view.forLawyersPage({ edit: courtEdit(3), stats: libraryStats(), values: {}, settings: repo.allSettings(), latest: latestUpdates() }), { track: true }));

  const listing = (kind, path, title, intro, eyebrow, seoTitle) => (ctx) => {
    const pg = pageParam(ctx, path);
    if (pg.redirect) return pg.redirect;
    const n = pg.n;
    const rows = repo.publicArticles({ kind, limit: PER_PAGE + 1, offset: (n - 1) * PER_PAGE });
    if (n > 1 && !rows.length) return null; // past the last page: a real 404, not an empty page
    return page(
      view.listingPage({ path, title, seoTitle, intro, eyebrow, articles: rows.slice(0, PER_PAGE), topics: topics(), page: n, perPage: PER_PAGE, hasMore: rows.length > PER_PAGE, explainer: kind === 'explainer' }),
      { track: true },
    );
  };
  router.get('/explained', listing('court_update', '/explained', 'The Daily Brief', 'Court updates, explained: what Malaysian courts have decided, what is still being argued, and what it could mean for you.', 'From the courts', 'Malaysian court updates, explained'));
  router.get(
    '/can-they-do-that',
    listing('explainer', '/can-they-do-that', 'Can they do that?', 'Everyday questions about work, home, money and family, answered with the law as it generally stands. Every explainer here is a hypothetical, not a report of a real case.', 'Explainers', 'Can they do that? Everyday legal questions in Malaysia'),
  );

  router.get('/topics/:slug', (ctx) => {
    const t = TOPIC_BY_SLUG[ctx.params.slug];
    const populated = topics();
    if (!t || !populated.includes(t.slug)) return null;
    const pg = pageParam(ctx, `/topics/${t.slug}`);
    if (pg.redirect) return pg.redirect;
    const n = pg.n;
    const rows = repo.publicArticles({ topic: t.slug, limit: PER_PAGE + 1, offset: (n - 1) * PER_PAGE });
    if (n > 1 && !rows.length) return null;
    return page(
      view.listingPage({ path: `/topics/${t.slug}`, title: t.name, seoTitle: t.seo, topics: populated, perPage: PER_PAGE, description: `Malaysian court updates and explainers on ${t.blurb.charAt(0).toLowerCase()}${t.blurb.slice(1)}`, intro: t.blurb, topic: t.slug, articles: rows.slice(0, PER_PAGE), page: n, hasMore: rows.length > PER_PAGE }),
      { track: true },
    );
  });

  const article = (kind) => (ctx) => {
    const a = repo.publicArticleBySlug(kind, ctx.params.slug);
    if (!a) return null;
    const sameTopic = a.topic ? repo.publicArticles({ topic: a.topic, limit: 3, exceptId: a.id }) : [];
    const related = [...sameTopic, ...repo.publicArticles({ limit: 8, exceptId: a.id }).filter((x) => !sameTopic.some((y) => y.id === x.id))].slice(0, 3);
    return page(
      view.articlePage({ article: a, sources: repo.getSources(a.id), revisions: repo.getRevisions(a.id), related, topics: topics() }),
      { track: { articleId: a.id } },
    );
  };
  router.get('/explained/:slug', article('court_update'));
  // Earlier addresses. Keep old links working. (/court-updates on lawgistics.my is the searchable library; this app does not serve it.)
  const keepQuery = (ctx) => (ctx.url.search || '');
  for (const old of ['/updates', '/court-updates']) {
    router.get(old, (ctx) => ({ redirect: `/explained${keepQuery(ctx)}`, status: 301 }));
    router.get(`${old}/:slug`, (ctx) => ({ redirect: `/explained/${encodeURIComponent(ctx.params.slug)}${keepQuery(ctx)}`, status: 301 }));
  }
  router.get('/can-they-do-that/:slug', article('explainer'));

  /* newsletter */

  router.get('/newsletter', () => page(view.newsletterPage({ topics: topics(), values: {} }), { track: true }));

  router.post('/newsletter/subscribe', async (ctx) => {
    const form = await guardedForm(ctx, 'subscribe');
    const src = safePath(form.src);
    const values = { email: form.email, topics: form.topics, audience: form.audience, consent: form.consent === '1', src };
    const problems = [];
    if (!repo.normaliseEmail(form.email)) problems.push('Enter a valid email address.');
    if (form.consent !== '1') problems.push('Tick the box to agree to receive the newsletter.');
    // A problem with the form on the For lawyers page is shown on that page, not on the general newsletter page.
    const again = (list, status = 422) => ({
      status,
      body: src === '/for-lawyers' ? view.forLawyersPage({ edit: courtEdit(3), stats: libraryStats(), values, problems: list, settings: repo.allSettings(), latest: latestUpdates() }) : view.newsletterPage({ topics: topics(), values, problems: list }),
    });
    if (problems.length) return again(problems);
    const res = await subscribe({ email: form.email, topics: form.topics, audience: form.audience, src });
    if (!res.ok) return again(res.problems, res.status || 422);
    return page(
      view.messagePage({
        path: '/newsletter',
        title: 'Newsletter',
        heading: res.heading,
        paragraphs: res.paragraphs,
        topics: topics(),
        action: res.manage ? { href: res.manage, label: 'Choose your topics' } : { href: src, label: 'Back to reading' },
      }),
    );
  });

  router.get('/newsletter/confirm', (ctx) => {
    const before = repo.subscriberByToken(ctx.query.get('token'));
    if (!before) return { status: 404, body: view.messagePage({ path: '/newsletter', title: 'Newsletter', heading: 'That link is not valid.', paragraphs: ['It may have been copied incompletely. You can subscribe again below.'], topics: topics(), action: { href: '/newsletter', label: 'Go to the newsletter page' } }) };
    const after = repo.confirmSubscriber(before.token);
    if (before.status === 'pending') recordConversion('newsletter_signup', { path: before.source_path });
    if (after.status !== 'subscribed') {
      return page(view.messagePage({ path: '/newsletter', title: 'Newsletter', heading: 'This address has unsubscribed.', paragraphs: ['To receive the newsletter again, subscribe from the newsletter page.'], topics: topics(), action: { href: '/newsletter', label: 'Go to the newsletter page' } }));
    }
    return page(
      view.messagePage({
        path: '/newsletter',
        title: 'Subscription confirmed',
        heading: 'Confirmed. You are subscribed.',
        paragraphs: [`You will get the next edition at ${after.email}.`],
        topics: topics(),
        action: { href: `/newsletter/preferences?token=${encodeURIComponent(after.token)}`, label: 'Choose your topics' },
      }),
    );
  });

  const withSubscriber = (fn) => async (ctx) => {
    const s = repo.subscriberByToken(ctx.query.get('token'));
    if (!s) return { status: 404, body: view.messagePage({ path: '/newsletter', title: 'Newsletter', heading: 'That link is not valid.', paragraphs: ['Use the link at the bottom of any newsletter email.'], topics: topics() }) };
    return fn(ctx, s);
  };

  router.get('/newsletter/preferences', withSubscriber((_ctx, s) => {
    if (s.status === 'unsubscribed') return page(view.messagePage({ path: '/newsletter', title: 'Newsletter', heading: 'This address has unsubscribed.', paragraphs: ['We are not sending it any email.'], topics: topics(), action: { href: '/newsletter', label: 'Subscribe again' } }));
    return page(view.preferencesPage({ subscriber: s, topics: topics() }));
  }));
  router.post('/newsletter/preferences', withSubscriber(async (ctx, s) => {
    if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
    const form = await ctx.form();
    const updated = repo.updateSubscriberTopics(s.token, form.topics, form.audience);
    return page(view.preferencesPage({ subscriber: updated, topics: topics(), saved: true }));
  }));
  router.get('/newsletter/unsubscribe', withSubscriber((_ctx, s) => {
    if (s.status === 'unsubscribed') return page(view.messagePage({ path: '/newsletter', title: 'Unsubscribed', heading: 'You are already unsubscribed.', paragraphs: ['We are not sending this address any email.'], topics: topics() }));
    return page(view.unsubscribePage({ subscriber: s, topics: topics() }));
  }));
  // Also accepts one-click unsubscribe POSTs from mail clients (RFC 8058), which carry no Origin header.
  router.post('/newsletter/unsubscribe', withSubscriber(async (ctx, s) => {
    await ctx.form();
    repo.unsubscribe(s.token);
    recordConversion('newsletter_unsubscribe');
    return page(view.messagePage({ path: '/newsletter', title: 'Unsubscribed', heading: 'You have been unsubscribed.', paragraphs: [`We will not send any more email to ${s.email}.`, 'Our court updates stay free to read on this site.'], topics: topics(), action: { href: '/', label: 'Back to the front page' } }));
  }));

  /* workshops */

  router.get('/workshops', () => page(view.workshopsPage({ workshops: repo.publicWorkshops(), topics: topics(), values: {} }), { track: true }));

  router.get('/workshops/:slug', (ctx) => {
    const w = repo.publicWorkshopBySlug(ctx.params.slug);
    if (!w) return null;
    return page(view.workshopPage({ workshop: w, topics: topics(), seatsLeft: w.capacity ? w.capacity - repo.seatsTaken(w.id) : 0 }), { track: true });
  });

  router.post('/workshops/interest', async (ctx) => {
    const form = await guardedForm(ctx, 'interest');
    const workshops = repo.publicWorkshops();
    const values = { ...form, consent: form.consent === '1', newsletter: form.newsletter === '1' };
    const problems = [];
    if (!repo.normaliseEmail(form.email)) problems.push('Enter a valid email address.');
    if (form.consent !== '1') problems.push('Tick the box to agree to us storing your details and contacting you.');
    if (problems.length) return { status: 422, body: view.workshopsPage({ workshops, topics: topics(), values, problems }) };
    const w = workshops.find((x) => String(x.id) === String(form.workshop_id) && x.status === 'concept');
    const res = repo.saveInterest({ workshopId: w?.id, email: form.email, name: form.name, question: form.question, priceBand: form.price_band, formatPref: form.format_pref });
    if (!res.ok) return { status: 422, body: view.workshopsPage({ workshops, topics: topics(), values, problems: res.problems }) };
    recordConversion('workshop_interest', { path: '/workshops' });
    const paragraphs = ['We have saved your interest. We will email you if this workshop is confirmed, with the date, presenter, price and format. Registering does not commit you to anything.'];
    if (form.newsletter === '1') {
      const sub = await subscribe({ email: form.email, topics: [], src: '/workshops' });
      paragraphs.push(sub.ok ? `Newsletter: ${sub.heading} ${sub.paragraphs[0]}` : `Newsletter: ${sub.problems[0]}`);
    }
    return page(view.messagePage({ path: '/workshops', title: 'Workshops', heading: 'Thank you. Your interest is registered.', paragraphs, topics: topics(), action: { href: '/', label: 'Back to the front page' } }));
  });

  router.post('/workshops/:slug/book', async (ctx) => {
    const w = repo.publicWorkshopBySlug(ctx.params.slug);
    if (!w) return null;
    const form = await guardedForm(ctx, 'book');
    const values = { ...form, consent: form.consent === '1' };
    const seatsLeft = w.capacity ? w.capacity - repo.seatsTaken(w.id) : 0;
    const problems = [];
    if (form.consent !== '1') problems.push('Tick the box to agree to us storing your details for this booking.');
    const res = problems.length ? { ok: false, problems } : repo.requestBooking(w, { name: form.name, email: form.email });
    if (!res.ok) return { status: 422, body: view.workshopPage({ workshop: w, topics: topics(), seatsLeft, values, problems: [...problems, ...(res.problems || []).filter((p) => !problems.includes(p))] }) };
    recordConversion('booking_request', { path: `/workshops/${w.slug}` });
    const paid = Number(w.price_cents) > 0;
    return page(
      view.messagePage({
        path: `/workshops/${w.slug}`,
        title: w.title,
        heading: paid ? 'Your place is held. Payment confirms it.' : 'Your place is requested.',
        paragraphs: paid
          ? ['We have saved your request. Your place is confirmed once payment is received, and we will email you to confirm.']
          : ['We have saved your request and will email you to confirm your place and send joining details.'],
        topics: topics(),
        extra: paid
          ? html`<div class="disclosure"><h2>How to pay</h2>
              ${w.payment_instructions ? html`<p>${w.payment_instructions}</p>` : ''}
              ${w.payment_url ? html`<p><a class="btn" href="${w.payment_url}" rel="noopener">Go to the payment page</a></p>` : ''}</div>`
          : '',
      }),
    );
  });

  /* legal help */

  router.get('/legal-help', () => page(view.legalHelpPage({ topics: topics(), settings: repo.allSettings() }), { track: true }));

  router.post('/legal-help', async (ctx) => {
    const settings = repo.allSettings();
    if (!helpOpen(settings)) throw new HttpError(403, 'Enquiries are not open at the moment.');
    const form = await guardedForm(ctx, 'help', 4);
    const share = settings.introductions_enabled === '1' && form.consent_share === '1';
    const res = repo.saveEnquiry({
      name: form.name, email: form.email, phone: form.phone, topic: form.topic, message: form.message,
      consentContact: form.consent_contact === '1', consentShare: share, recipient: settings.help_recipient, connection: settings.help_connection,
    });
    if (!res.ok) {
      return { status: 422, body: view.legalHelpPage({ topics: topics(), settings, values: { ...form, consent_contact: form.consent_contact === '1', consent_share: form.consent_share === '1' }, problems: res.problems }) };
    }
    recordConversion('help_enquiry', { path: '/legal-help' });
    if (settings.help_notify_email && mailConfigured()) {
      // The notification carries no enquiry content: the enquiry is read in the protected workspace.
      await sendMail({ to: settings.help_notify_email, subject: 'New legal help enquiry', text: `A new enquiry has been received.\n\nRead it at ${config.siteUrl}/admin/enquiries` });
    }
    return page(
      view.messagePage({
        path: '/legal-help',
        title: 'Enquiry received',
        heading: 'Your enquiry has been received.',
        paragraphs: [
          `It will be read by: ${settings.help_recipient}`,
          'A reply is not legal advice, and sending an enquiry does not make anyone your lawyer. If you have a deadline, such as a court date, do not wait for a reply before seeking advice.',
        ],
        topics: topics(),
        action: { href: '/', label: 'Back to the front page' },
      }),
    );
  });

  /* scam first aid */

  // Each language is public only while a lawyer's sign-off of its exact text stands. Until then the address is a 404.
  // In preview mode the draft is shown, marked as a draft.
  // Browsers and proxies are told to ask again every time, so a page that is taken down is gone at once.
  const FRESH = { 'Cache-Control': 'no-cache' };
  const scamVisible = (lang) => scamHelp.status(lang).live || config.demoMode;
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
  const scamPage = (lang) => (ctx) => {
    const st = scamHelp.status(lang);
    if (!st.live && !config.demoMode) return null;
    const p = scamHelp.PAGES[lang];
    const others = scamHelp.LANGS.filter((l) => l !== lang && scamVisible(l)).map((l) => ({ lang: l, href: scamHelp.PAGES[l].path }));
    const thanks = justAnswered(ctx);
    // An open is filed under the page's one address, however it was typed. A link's tag is kept only if it names a listed partner.
    const track = st.live && !thanks ? { path: p.path, partners: scamHelp.partners() } : false;
    return page(scamHelpPage({ lang, signoff: st.live ? st.signoff : null, others, settings: repo.allSettings(), thanks }), { track, headers: FRESH });
  };
  for (const lang of scamHelp.LANGS) {
    const p = scamHelp.PAGES[lang];
    router.get(p.path, scamPage(lang));
    // The picture shown when the link is shared. Like the page, it answers only while the sign-off stands.
    // Its address carries the text version, so an earlier version's picture is a 404.
    router.get(scamHelp.cardPath(lang), () => {
      const png = scamVisible(lang) ? scamHelp.shareCard(lang) : null;
      return png ? { status: 200, headers: { 'Content-Type': 'image/png', ...FRESH }, body: png } : null;
    });
    // A short address that is easy to say aloud.
    router.get(p.shortPath, () => (scamVisible(lang) ? { redirect: p.path, status: scamHelp.status(lang).live ? 301 : 302, headers: FRESH } : null));
  }

  // Counts for the scam help page. The body carries an action and a language, and nothing about the reader.
  const scamCount = async (ctx, allowed) => {
    if (!sameOrigin(ctx.req)) throw new HttpError(403, 'That request did not come from this site.');
    const form = await ctx.form();
    const lang = scamHelp.LANGS.includes(form.l) ? form.l : '';
    if (!lang || !allowed.includes(form.a)) throw new HttpError(400, 'We could not process that.');
    if (!scamHelp.status(lang).live) return null;
    const p = scamHelp.PAGES[lang].path;
    // Too many from one address in a short time are dropped quietly: a reader in a hurry never sees an error.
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

  /* static pages */

  router.get('/about', () => page(view.aboutPage({ topics: topics(), settings: repo.allSettings() }), { track: true }));
  router.get('/privacy', () => page(view.privacyPage({ topics: topics(), settings: repo.allSettings() }), { track: true }));
  router.get('/corrections', () => page(view.correctionsPage({ topics: topics(), revisions: repo.publicRevisions(), settings: repo.allSettings() }), { track: true }));

  /* machine-readable */

  router.get('/robots.txt', () => ({
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: config.demoMode
      ? 'User-agent: *\nDisallow: /\n'
      : `User-agent: *\nDisallow: /admin\nDisallow: /newsletter/confirm\nDisallow: /newsletter/preferences\nDisallow: /newsletter/unsubscribe\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`,
  }));

  router.get('/sitemap.xml', () => {
    const urls = [
      ['/', ''], ['/explained', ''], ['/court-edit', ''], ['/for-lawyers', ''], ['/can-they-do-that', ''], ['/newsletter', ''], ['/workshops', ''], ['/legal-help', ''], ['/about', ''], ['/corrections', ''], ['/privacy', ''],
      ...topics().map((t) => [`/topics/${t}`, '']),
      // The scam help page is listed only in the languages that are public, dated by their sign-off.
      ...scamHelp.LANGS.map((l) => scamHelp.status(l)).filter((st) => st.live).map((st) => [scamHelp.PAGES[st.lang].path, st.signoff.created_at]),
      // Past sessions are noindexed, so they leave the sitemap too.
      ...repo.publicWorkshops().filter((w) => w.status !== 'confirmed' || view.upcomingWorkshop(w)).map((w) => [`/workshops/${w.slug}`, '']),
      ...repo.publicArticles({ limit: 5000 }).map((a) => [view.articleUrl(a), repo.publicModified(a)]),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(([p, mod]) => `  <url><loc>${esc(config.siteUrl + p)}</loc>${mod ? `<lastmod>${esc(mod)}</lastmod>` : ''}</url>`)
      .join('\n')}\n</urlset>\n`;
    return { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8' }, body: xml };
  });

  router.get('/feed.xml', () => {
    const items = repo.publicArticles({ limit: 30 });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${esc(BRAND)}</title><link>${esc(config.siteUrl)}</link><description>${esc(SITE_DESCRIPTION)}</description><language>en-MY</language>
<atom:link href="${esc(config.siteUrl)}/feed.xml" rel="self" type="application/rss+xml"/>
${items
  .map(
    (a) => `<item><title>${esc(view.searchTitle(a))}</title><link>${esc(config.siteUrl + view.articleUrl(a))}</link><guid isPermaLink="true">${esc(config.siteUrl + view.articleUrl(a))}</guid>
<pubDate>${new Date(a.published_at).toUTCString()}</pubDate><category>${esc(KINDS[a.kind].label)}</category>${a.kind === 'explainer' ? '<category>Hypothetical</category>' : ''}<description>${esc(plainText(a.dek))}</description></item>`,
  )
  .join('\n')}
</channel></rss>\n`;
    return { status: 200, headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' }, body: xml };
  });
}
