import { config } from './config.js';
import { plainText } from './markdown.js';
import { SEVERITIES, STAGES, TOPIC_BY_SLUG } from './constants.js';
import { SLIDE_BREAK, socialAiCheck } from './social.js';
import { getFlags } from './repo.js';
import { aiInstructions, hideCaseName, ruleById } from './gate/index.js';

/**
 * Optional AI-assisted drafting with Claude. Used only when ANTHROPIC_API_KEY is set.
 * Output is always saved as an unreviewed draft: a person edits and approves it before use.
 */

export const SYSTEM = `You draft social media and newsletter copy for Lawgistics Malaysia, a publication that explains Malaysian court decisions to the public: employees, tenants, consumers, families and small business owners.

You are given one article that an editor has already reviewed. Write drafts for four formats in the requested language.

Accuracy rules. These matter more than style:
- Use only facts that appear in the article. Add no facts, names, numbers, dates, quotes or legal claims of your own.
- Keep the article's distinctions between what was alleged, what was argued, what a court found, what it ordered, and what is under appeal. Never present an allegation or argument as a finding.
- If the article says proceedings are ongoing or an appeal is pending, say so plainly in every format.
- Do not turn one decision into a universal rule. Keep the article's stated limits visible.
- A hypothetical explainer must be described as hypothetical. Never imply it reports a real case.
- No sensational wording, no exclamation marks, no emojis, no promises about outcomes, no advice to a specific person.
- Name no private individual. Describe each person by role (the tenant, the employee, the buyer). Companies, public bodies and judges may be named. If the article gives no case name, do not supply one.
- Follow every line under legal_instructions in the article. They come from the publication's legal checks and override the style guidance.

Editorial structure for every format: hook, what happened, the legal point, why it matters, a useful next step.

Format guidance:
- carousel: 5 to 7 slides. Each has a short heading (at most 6 words) and a body of at most 240 characters. One idea per slide. The first slide is the hook. The last slide is the next step. Do not compress the whole judgment onto the slides.
- reel: a spoken script of about 110 words for 35 to 45 seconds, with time markers in square brackets, lines to camera in double quotes, and short "On screen:" text suggestions.
- caption: at most 150 words. Lead with the hook, then the point, then a line saying this is general information and not legal advice, then a pointer to the link in bio. End with 4 to 6 relevant hashtags.
- newsletter: one paragraph of 70 to 110 words in plain, warm, intelligent prose for an email reader, ending by pointing to the full article. Do not include the URL; it is appended for you.

Language: for Bahasa Malaysia write natural, standard Malaysian Malay as used by quality Malaysian news outlets, not Indonesian usage. Keep case names, court names in their official form, and statute names in their official Malay or English titles as given.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['carousel', 'reel', 'caption', 'newsletter'],
  properties: {
    carousel: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['heading', 'body'],
        properties: { heading: { type: 'string' }, body: { type: 'string' } },
      },
    },
    reel: { type: 'string' },
    caption: { type: 'string' },
    newsletter: { type: 'string' },
  },
};

/**
 * Flag types that mean the case name may identify someone the law protects, or someone the article must not
 * name (A23), plus the restriction types. With any of them on the article, resolved or not, the case name is
 * left out of what the AI is given.
 */
export const CASE_NAME_HIDDEN_TYPES = Object.freeze([
  'private_names', 'child', 'family_matter', 'sexual_offence', 'protected_person',
  'anonymisation', 'reporting_restriction', 'suppression_order', 'register_match',
]);
/** Rules whose instruction is about drafting from a judgment, not about what copy may say. */
const NOT_FOR_COPY = new Set(['GATE_ERROR', 'NO_TEXT', 'SOURCE']);
const ruleOf = (f) => String(f?.rule_id ?? '').replace(/^cand:/, '');

/** The article's flags, or null when they cannot be read (then the case name is left out: fail closed). */
function flagsOf(article, flags) {
  if (Array.isArray(flags)) return flags;
  if (!article || article.id === undefined || article.id === null) return null;
  try {
    return getFlags(article.id);
  } catch {
    return null;
  }
}

/** An open check that keeps an article's text from the AI in any brief: block or redact, or an unknown severity. */
const holdsBrief = (f) => Boolean(f) && !f.resolved && (!SEVERITIES[f.severity] || f.severity === 'block' || f.severity === 'redact');

/** True when the case name must be left out of the brief: a flag of a type above (resolved or not), or unknown flags. */
export function briefHidesCaseName(flags) {
  if (!Array.isArray(flags)) return true;
  return hideCaseName(flags) || flags.some((f) => f && CASE_NAME_HIDDEN_TYPES.includes(f.flag_type));
}

/** The drafting instructions the article's checks carry, resolved or not (A30 wording), as lines. */
function legalInstructions(flags) {
  const list = (Array.isArray(flags) ? flags : [])
    .filter((f) => f && !NOT_FOR_COPY.has(ruleOf(f)))
    .map((f) => ({ rule_id: ruleOf(f), flag_type: f.flag_type, severity: f.severity, ai_instruction: ruleById(ruleOf(f))?.ai_instruction ?? null }));
  return aiInstructions(list);
}

/**
 * The article as the AI sees it, as JSON. options.flags are the article's flag rows; when they are not given they
 * are read from the database. The case name is left out when briefHidesCaseName() says so.
 */
export function articleBrief(article, { flags } = {}) {
  const stage = STAGES[article.procedural_stage];
  const known = flagsOf(article, flags);
  // Whoever calls: no brief while an open check holds the text (Principle 3). The stored flags count as well as
  // any passed in; when they cannot be read, no brief either (fail closed).
  let stored = [];
  if (article && article.id !== undefined && article.id !== null) {
    try {
      stored = getFlags(article.id);
    } catch {
      stored = null;
    }
  }
  if (stored === null || [...(known ?? []), ...stored].some(holdsBrief)) {
    throw new Error('The article has an open check that holds its text back from the AI, so no brief was made.');
  }
  const hide = briefHidesCaseName(known) || !String(article.case_name ?? '').trim();
  const instructions = legalInstructions(known);
  return JSON.stringify(
    {
      type: article.kind === 'explainer' ? 'hypothetical explainer ("Can they do that?")' : 'report of a real court case',
      topic: TOPIC_BY_SLUG[article.topic]?.name || '',
      cover_hook_line: article.hook,
      headline: article.title,
      court_and_city: [article.court, article.court_place].filter(Boolean).join(', '),
      summary: article.dek,
      what_happened: plainText(article.what_happened),
      decision_or_stage: plainText(article.decision),
      procedural_stage: stage ? `${stage.label}. ${stage.note}` : '',
      the_record: article.record,
      why_it_matters: plainText(article.why_it_matters),
      limits: plainText(article.limits),
      next_step: plainText(article.next_step_text),
      court: article.court,
      ...(hide ? {} : { case_name: article.case_name }),
      ...(instructions ? { legal_instructions: instructions } : {}),
    },
    null,
    2,
  );
}

/**
 * Draft social copy with AI. options.flags: extra flag rows to read with the article's own (its rows are always read
 * from the database). options.client: an Anthropic client to use instead of a new one (tests inject a fake).
 * options.now: the time the checks are brought up to date at (tests).
 *
 * Nothing is sent unless socialAiCheck() passes first (Principles 3 and 4): the article's checks are brought up to
 * date, no check is open, and a linked judgment's source allows AI. A refusal returns { ok: false, refused: true }.
 * The brief is built from the article as stored, so text from the caller that was never checked is not sent.
 */
export async function generateAiDrafts(article, lang, url, { flags, client: injected, now: at } = {}) {
  const check = socialAiCheck(article?.id, { now: at });
  if (!check.ok) return { ok: false, refused: true, error: check.problems.join(' '), problems: check.problems };
  article = check.article;
  flags = [...check.flags, ...(Array.isArray(flags) ? flags : [])];
  if (!config.ai.enabled && !injected) return { ok: false, error: 'AI drafting is not configured.' };
  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    if (!injected) return { ok: false, error: 'The @anthropic-ai/sdk package is not installed. Run npm install.' };
    Anthropic = class {};
  }
  const client = injected || new Anthropic();
  let response;
  try {
    response = await client.messages.create({
      model: config.ai.model,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [
        {
          role: 'user',
          content: `Language: ${lang === 'ms' ? 'Bahasa Malaysia' : 'English'}\n\nArticle:\n${articleBrief(article, { flags })}`,
        },
      ],
    });
  } catch (err) {
    const is = (name) => typeof Anthropic[name] === 'function' && err instanceof Anthropic[name];
    if (is('AuthenticationError')) return { ok: false, error: 'The Anthropic API key was rejected.' };
    if (is('RateLimitError')) return { ok: false, error: 'The drafting service is rate limited. Try again in a minute.' };
    if (is('APIConnectionError')) return { ok: false, error: 'Could not reach the drafting service.' };
    if (is('APIError')) return { ok: false, error: `The drafting service returned an error (${err.status}).` };
    throw err;
  }
  if (response.stop_reason === 'refusal') return { ok: false, error: 'The drafting model declined this request. Use the template drafts instead.' };
  if (response.stop_reason === 'max_tokens') return { ok: false, error: 'The draft was cut off. Try again.' };
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The drafting service returned something unreadable. Try again.' };
  }
  if (!Array.isArray(data.carousel) || !data.carousel.length) return { ok: false, error: 'The draft came back empty. Try again.' };
  return {
    ok: true,
    drafts: {
      carousel: data.carousel.map((s) => `${String(s.heading).trim()}\n${String(s.body).trim()}`).join(SLIDE_BREAK),
      reel: String(data.reel || '').trim(),
      caption: String(data.caption || '').trim(),
      newsletter: `${String(data.newsletter || '').trim()} ${lang === 'ms' ? 'Baca kemas kini penuh' : 'Read the full update'}: ${url}`,
    },
  };
}
