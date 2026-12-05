import { STAGES, SOURCE_TYPES, DECISION_SOURCE_TYPES, RECORD_TYPES, lookup } from './constants.js';
import { nameOf } from './config.js';

/** Allowed moves. Every forward move is a single step; nothing skips a check. */
const FORWARD = lookup({
  draft: ['source_checked'],
  source_checked: ['reviewed', 'draft'],
  reviewed: ['scheduled', 'published', 'draft'],
  scheduled: ['published', 'reviewed', 'draft'],
  published: ['reviewed'],
});

export function allowedTargets(status) {
  return FORWARD[status] || [];
}

export function hasDecisionSource(sources) {
  return sources.some((s) => DECISION_SOURCE_TYPES.includes(s.source_type));
}

export function hasPrimarySource(sources) {
  return sources.some((s) => SOURCE_TYPES[s.source_type]?.primary);
}

/** True when a court update has no checked copy of the decision itself behind it. */
export function reliesOnSecondary(article, sources) {
  if (article.kind === 'court_update') return !hasDecisionSource(sources.filter((s) => s.checked));
  return !hasPrimarySource(sources.filter((s) => s.checked));
}

/**
 * Flags the system raises by itself from the article's facts.
 * Returns [{flag_type, note}] that should exist for this article.
 */
export function requiredAutoFlags(article, sources) {
  const out = [];
  if (article.kind === 'court_update') {
    const stage = article.procedural_stage;
    if (stage === 'unknown' || !stage) {
      out.push({ flag_type: 'uncertain_status', note: 'The procedural stage of this case has not been confirmed.' });
    } else if (STAGES[stage]?.open) {
      out.push({
        flag_type: 'ongoing_proceedings',
        note: `Stage is "${STAGES[stage].label}". Check wording for prejudgment and confirm nothing reported is restricted.`,
      });
    }
  }
  if (sources.length && reliesOnSecondary(article, sources.map((s) => ({ ...s, checked: 1 })))) {
    out.push({
      flag_type: 'secondary_only',
      note:
        article.kind === 'court_update'
          ? 'No judgment, court release or law report is listed. The article will carry a public note that it relies on secondary coverage.'
          : 'No legislation or other primary source is listed.',
    });
  }
  return out;
}

export function parseRecord(text) {
  const items = [];
  const problems = [];
  String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const m = line.match(/^([A-Za-z ]+?):\s*(.+)$/);
      const key = m ? m[1].toLowerCase().trim().replace(/\s+/g, '_') : '';
      const alias = lookup({ alleged: 'allegation', argued: 'argument', found: 'finding', ordered: 'order', not_yet_known: 'unknown', the_law_says: 'law' });
      const type = RECORD_TYPES[key] ? key : alias[key];
      if (!m || !type) {
        problems.push(`Line ${i + 1} of "The record" needs a label (Allegation, Argument, Finding, Order, Appeal, Law or Unknown) followed by a colon.`);
        return;
      }
      items.push({ type, text: m[2] });
    });
  return { items, problems };
}

function contentProblems(article) {
  const p = [];
  const need = (field, label) => {
    if (!String(article[field] || '').trim()) p.push(`${label} is empty.`);
  };
  need('title', 'Headline');
  need('dek', 'Summary');
  need('what_happened', article.kind === 'explainer' ? 'The situation' : 'What happened');
  need('decision', article.kind === 'explainer' ? 'The general position' : 'What the court decided, or the current stage');
  need('why_it_matters', 'Why it matters');
  need('limits', 'Limits and unresolved questions');
  need('author', 'Reporter or author');
  need('topic', 'Topic');
  if (article.title && article.title.length > 110) p.push('Headline is longer than 110 characters.');
  if (article.dek && article.dek.length > 300) p.push('Summary is longer than 300 characters.');
  if (article.hook && article.hook.length > 90) p.push('Hook line is longer than 90 characters. It is one short line, as on a post cover.');
  if (article.kind === 'court_update') {
    need('court', 'Court');
    need('procedural_stage', 'Procedural stage');
    const stage = STAGES[article.procedural_stage];
    if (stage && !stage.open && !article.decision_date) p.push('Decision date is required once a case has been decided.');
    if (article.decision_date && !/^\d{4}-\d{2}-\d{2}$/.test(article.decision_date)) p.push('Decision date must be YYYY-MM-DD.');
    const rec = parseRecord(article.record);
    p.push(...rec.problems);
    if (!rec.items.length) p.push('"The record" needs at least one labelled line, so readers can tell allegations from findings and orders.');
    if (stage?.open && rec.items.some((i) => i.type === 'finding' || i.type === 'order') && article.procedural_stage !== 'appeal_pending') {
      p.push('The stage says nothing has been decided, but "The record" contains a finding or order. Fix one of them.');
    }
  }
  if (article.image_path) {
    if (!article.image_alt) p.push('The image needs alt text.');
    if (!article.image_credit || !article.image_licence) p.push('The image needs a credit and a licence or permission note.');
  }
  return p;
}

/**
 * Decide whether an article may move to `to`.
 * input: { approve: boolean, note: string, scheduledFor: ISO string|'' , now: Date }
 */
export function checkTransition(article, sources, flags, to, input = {}) {
  const problems = [];
  const from = article.status;
  if (!allowedTargets(from).includes(to)) {
    return { ok: false, problems: [`An article cannot move from ${from} to ${to}.`] };
  }
  const note = String(input.note || '').trim();
  const backwards = to === 'draft' || (from === 'published' && to === 'reviewed') || (from === 'scheduled' && to === 'reviewed');
  if (backwards) {
    if (!note) problems.push('Say why this is being sent back.');
    return { ok: problems.length === 0, problems };
  }

  if (to === 'source_checked') {
    problems.push(...contentProblems(article));
    if (!sources.length) problems.push('Add at least one source.');
    for (const s of sources) {
      if (!SOURCE_TYPES[s.source_type]) problems.push(`Source "${s.title}" has no valid type.`);
      if (!s.url && !s.note) problems.push(`Source "${s.title}" needs a URL, or a note saying where the document is held.`);
      if (!s.checked) problems.push(`Source "${s.title}" has not been marked as read and checked.`);
    }
  }

  if (to === 'reviewed') {
    problems.push(...contentProblems(article));
    const open = flags.filter((f) => !f.resolved);
    for (const f of open) problems.push(`Unresolved check: ${f.flag_type.replace(/_/g, ' ')}.`);
    if (!note) problems.push('Add a review note recording what was checked.');
  }

  if (to === 'scheduled' || to === 'published') {
    if (flags.some((f) => !f.resolved)) problems.push('There are unresolved checks.');
    if (from === 'reviewed' && !input.approve) problems.push('Publication needs explicit approval from a named person.');
    if (from === 'scheduled' && to === 'published' && !article.approved_by) problems.push('This article has no recorded approval.');
  }
  if (to === 'scheduled') {
    const when = input.scheduledFor ? new Date(input.scheduledFor) : null;
    if (!when || Number.isNaN(when.getTime())) problems.push('Choose a publication date and time.');
    else if (when.getTime() <= (input.now || new Date()).getTime()) problems.push('The scheduled time must be in the future.');
  }
  return { ok: problems.length === 0, problems };
}

/** A workshop may only be advertised as confirmed when every commercial detail is real. */
export function checkWorkshopConfirm(w, nowDate = new Date()) {
  const p = [];
  if (!w.title?.trim()) p.push('Title is required.');
  if (!w.presenter?.trim()) p.push('A confirmed presenter is required.');
  if (!w.scope?.trim()) p.push('The scope (what is and is not covered) is required.');
  const start = w.starts_at ? new Date(w.starts_at) : null;
  if (!start || Number.isNaN(start.getTime())) p.push('A date and start time is required.');
  else if (start.getTime() <= nowDate.getTime()) p.push('The date must be in the future.');
  if (!(Number(w.duration_minutes) > 0)) p.push('Duration is required.');
  if (w.price_cents === null || w.price_cents === undefined || w.price_cents === '' || Number(w.price_cents) < 0) p.push('A price is required (0 for a free session).');
  if (!w.delivery?.trim() || !w.delivery_details?.trim()) p.push('Delivery arrangements are required (format, and platform or venue).');
  if (!(Number(w.capacity) > 0)) p.push('Capacity is required.');
  if (Number(w.price_cents) > 0 && !w.payment_url?.trim() && !w.payment_instructions?.trim()) {
    p.push('A paid workshop needs a payment link or payment instructions.');
  }
  if (w.payment_url && !/^https:\/\//.test(w.payment_url)) p.push('The payment link must be an https:// address.');
  return { ok: p.length === 0, problems: p };
}

/**
 * The legal help form opens only when readers can be told who reads their enquiry
 * and how that person or organisation is connected to Lawgistics.
 */
export const helpOpen = (s = {}) => s.help_enabled === '1' && Boolean(s.help_recipient) && Boolean(s.help_connection);

/* ---------- pages that a named person must sign off ---------- */

/** A signed-off page is checked again at least this often. Past it, the workspace says a recheck is due. */
export const RECHECK_DAYS = 90;

/**
 * Whether a signed-off page may be shown to the public.
 * A sign-off covers one exact text, recorded as a hash. If the words change, the hash no longer matches and the page
 * comes down until the new text is signed off. A page whose recheck is overdue stays up, showing its real check date.
 */
export function signoffState(signoff, currentHash, nowDate = new Date()) {
  if (!signoff) return { live: false, state: 'none' };
  if (signoff.withdrawn_at) return { live: false, state: 'withdrawn' };
  if (signoff.content_hash !== currentHash) return { live: false, state: 'changed' };
  const days = (nowDate.getTime() - new Date(signoff.created_at).getTime()) / 86400000;
  return { live: true, state: days > RECHECK_DAYS ? 'recheck_due' : 'live' };
}

/** Whether a typed name holds a web address, an email address or a run of digits long enough to be a telephone number. */
export function carriesContact(value) {
  const v = String(value || '');
  return /:\/\/|www\.|@|\.(com|my|net|org|co|info|biz)\b/i.test(v) || v.replace(/[\s().+-]/g, '').search(/\d{7,}/) !== -1;
}

/**
 * Decide whether a sign-off may be recorded.
 * input: { signedBy, signedRole, languageCheckedBy, hash, points, confirm }
 */
export function checkSignoff(input, currentHash, { needsLanguageCheck = false } = {}) {
  const p = [];
  if (!String(input.signedBy || '').trim()) p.push('Name the lawyer who checked this text. Readers are shown the name.');
  if (!String(input.signedRole || '').trim()) p.push('Say what the lawyer is, for example "Advocate and Solicitor of the High Court of Malaya". Readers are shown this.');
  if (needsLanguageCheck && !String(input.languageCheckedBy || '').trim()) p.push('Name the person who checked the Bahasa Malaysia against the English.');
  // These words are printed on a page a lawyer has signed off line by line. They must not become a way to add a line.
  if ([input.signedBy, input.signedRole, input.languageCheckedBy].some(carriesContact)) p.push('Give names and what the lawyer is, and nothing else. Readers are shown these words, so they cannot hold a web address, an email address or a telephone number.');
  if (!input.points) p.push('Confirm that every point listed under "Check before sign-off" has been settled.');
  if (!input.confirm) p.push('Tick the approval statement.');
  if (input.hash !== currentHash) p.push('The text has changed since this page was opened. Read the current text, then sign it off.');
  return { ok: p.length === 0, problems: p };
}

/**
 * Whether TRUST_PROXY matches the proxies in front of the server, judged from the editor's own request.
 * Set too low, or higher than the number of proxies, every reader looks like one address, and one busy reader can
 * use up the limit on sign-ups, enquiries and counts for everybody. Set with no proxy at all, a reader's own
 * software can name any address it likes and no limit holds.
 */
export function proxyCheck(seen, set) {
  const label = 'Reader addresses are told apart, so rate limits apply to one reader at a time';
  // A reader's software can add made-up entries, never remove real ones. So a request with fewer entries than
  // TRUST_PROXY proves the setting is too high; one with more may only mean the editor's own network added one.
  if (set === 0 && seen > 0) return { ok: false, label, how: "This request came through a proxy, but TRUST_PROXY is not set, so every reader looks like one address. Set TRUST_PROXY=1 on the server, or 2 if a CDN sits in front of the host's own proxy." };
  if (set > 0 && seen === 0) return { ok: false, label, how: `TRUST_PROXY is ${set}, but this request did not come through a proxy that adds X-Forwarded-For. While it is set, a reader's own software could send a made-up address and dodge the rate limits. Unset TRUST_PROXY, or check that the proxy adds the header.` };
  if (set > seen) return { ok: false, label, how: `TRUST_PROXY is ${set}, but this request came through ${seen === 1 ? 'one proxy' : `${seen} proxies`}, so every reader looks like one address. Set it to the number of proxies in front of the app, which is at most ${seen}.` };
  if (seen > set) return { ok: false, optional: true, label, how: `This request carried ${seen} forwarded addresses and TRUST_PROXY is ${set}. That is normal if your own network adds one. If a CDN sits in front of the host's own proxy, set TRUST_PROXY=${set + 1}.` };
  return { ok: true, label, how: '' };
}

/**
 * The scam first aid pages can have an address of their own. The app tells that address from the publication's by
 * the name in the Host header of each request. `seen` is the Host of the request that opened the workspace. If its
 * name is not the publication's own, a proxy in front of the app is probably rewriting it, and then the scam first
 * aid address would show the publication instead of the page. A port added to the name does no harm: the name decides.
 */
export function hostCheck(seen, siteHost, helpHost) {
  const label = `Scam first aid has its own address (${helpHost}), and the server can tell it from the publication's`;
  if (nameOf(seen) === nameOf(siteHost)) return { ok: true, label, how: '' };
  return { ok: false, label, how: `The server was asked for "${seen || 'no host'}" when you opened this page, not ${siteHost}. If ${siteHost} is the address you typed, the proxy in front of the app is changing the Host header, and ${helpHost} will show the publication instead of the scam first aid page. Set the proxy to pass the Host header through unchanged, then open ${helpHost} and check that it shows the scam first aid page and nothing else.` };
}
