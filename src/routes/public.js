import { esc } from '../html.js';
import { config, mailConfigured } from '../config.js';
import { TOPIC_BY_SLUG, KINDS } from '../constants.js';
import * as repo from '../repo.js';
import * as view from '../views/public.js';
import { SITE_NAME, TAGLINE, courtEditOn } from '../views/layout.js';
import { HttpError, rateLimit, sameOrigin } from '../http.js';
import { recordConversion } from '../analytics.js';
import { sendMail, confirmationEmail } from '../mailer.js';
import { plainText } from '../markdown.js';
import { courtEdit, libraryStats } from '../library.js';
import { helpOpen } from '../workflow.js';
import { html } from '../html.js';

const PER_PAGE = 12;
const page = (body, extra = {}) => ({ status: 200, body, ...extra });
/** The Court Edit entries, only on a site of the case library's edition (nothing of another edition is shown). */
const edit = (n) => (courtEditOn() ? courtEdit(n) : []);
/** A retired address: 410, kept out of search, with a short page that says nothing about what was there. */
const gone = () => ({ status: 410, headers: { 'X-Robots-Tag': 'noindex' }, body: view.removedPage() });
/** The RSS description: the standfirst, then the AI-assisted line for an article drafted with AI. */
const feedDescription = (a) => [plainText(a.dek), view.isAiAssisted(a) ? view.AI_LABEL : ''].filter(Boolean).join(' ');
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
        edit: edit(6),
        editStats: libraryStats(),
        topics: topics(),
        topicCounts: repo.topicCounts(),
        recent: all.slice(0, 3),
      }),
      { track: true },
    );
  });

  router.get('/court-edit', () => (courtEditOn() ? page(view.courtEditPage({ edit: edit(40), stats: libraryStats() }), { track: true }) : null));

  router.get('/for-lawyers', () => page(view.forLawyersPage({ edit: edit(3), stats: libraryStats(), values: {}, settings: repo.allSettings() }), { track: true }));

  const listing = (kind, path, title, intro, eyebrow) => (ctx) => {
    const n = Math.max(1, Number(ctx.query.get('page')) || 1);
    const rows = repo.publicArticles({ kind, limit: PER_PAGE + 1, offset: (n - 1) * PER_PAGE });
    return page(
      view.listingPage({ path, title, intro, eyebrow, articles: rows.slice(0, PER_PAGE), topics: topics(), page: n, hasMore: rows.length > PER_PAGE, explainer: kind === 'explainer' }),
      { track: true },
    );
  };
  router.get('/explained', listing('court_update', '/explained', 'The Daily Brief', 'Court updates, explained: what Malaysian courts have decided, what is still being argued, and what it could mean for you.', 'From the courts'));
  router.get(
    '/can-they-do-that',
    listing('explainer', '/can-they-do-that', 'Can they do that?', 'Everyday questions about work, home, money and family, answered with the law as it generally stands. Every explainer here is a hypothetical, not a report of a real case.', 'Explainers'),
  );

  router.get('/topics/:slug', (ctx) => {
    const t = TOPIC_BY_SLUG[ctx.params.slug];
    const populated = topics();
    if (!t || !populated.includes(t.slug)) return null;
    const n = Math.max(1, Number(ctx.query.get('page')) || 1);
    const rows = repo.publicArticles({ topic: t.slug, limit: PER_PAGE + 1, offset: (n - 1) * PER_PAGE });
    return page(
      view.listingPage({ path: `/topics/${t.slug}`, title: t.name, intro: t.blurb, topic: t.slug, articles: rows.slice(0, PER_PAGE), page: n, hasMore: rows.length > PER_PAGE }),
      { track: true },
    );
  });

  const article = (kind) => (ctx) => {
    // An address retired by a lawyer answers 410 for good, whatever else is stored (DECISIONS 9).
    if (repo.slugGone(ctx.params.slug)) return gone();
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
      body: src === '/for-lawyers' ? view.forLawyersPage({ edit: edit(3), stats: libraryStats(), values, problems: list, settings: repo.allSettings() }) : view.newsletterPage({ topics: topics(), values, problems: list }),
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
      ['/', ''], ['/explained', ''], ...(courtEditOn() ? [['/court-edit', '']] : []), ['/for-lawyers', ''], ['/can-they-do-that', ''], ['/newsletter', ''], ['/workshops', ''], ['/legal-help', ''], ['/about', ''], ['/corrections', ''], ['/privacy', ''],
      ...topics().map((t) => [`/topics/${t}`, '']),
      ...repo.publicWorkshops().map((w) => [`/workshops/${w.slug}`, '']),
      ...repo.publicArticles({ limit: 5000 }).map((a) => [view.articleUrl(a), a.updated_at]),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(([p, mod]) => `  <url><loc>${esc(config.siteUrl + p)}</loc>${mod ? `<lastmod>${esc(mod)}</lastmod>` : ''}</url>`)
      .join('\n')}\n</urlset>\n`;
    return { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8' }, body: xml };
  });

  router.get('/feed.xml', () => {
    const items = repo.publicArticles({ limit: 30 });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${esc(SITE_NAME)}</title><link>${esc(config.siteUrl)}</link><description>${esc(TAGLINE)}</description><language>en-MY</language>
<atom:link href="${esc(config.siteUrl)}/feed.xml" rel="self" type="application/rss+xml"/>
${items
  .map(
    (a) => `<item><title>${esc(a.title)}</title><link>${esc(config.siteUrl + view.articleUrl(a))}</link><guid isPermaLink="true">${esc(config.siteUrl + view.articleUrl(a))}</guid>
<pubDate>${new Date(a.published_at).toUTCString()}</pubDate><category>${esc(KINDS[a.kind].label)}</category><description>${esc(feedDescription(a))}</description></item>`,
  )
  .join('\n')}
</channel></rss>\n`;
    return { status: 200, headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' }, body: xml };
  });
}
