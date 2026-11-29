import { config } from './config.js';
import { plainText } from './markdown.js';
import { STAGES, TOPIC_BY_SLUG } from './constants.js';
import { SLIDE_BREAK } from './social.js';

/**
 * Optional AI-assisted drafting with Claude. Used only when ANTHROPIC_API_KEY is set.
 * Output is always saved as an unreviewed draft: a person edits and approves it before use.
 */

const SYSTEM = `You draft social media and newsletter copy for Lawgistics Malaysia, an independent publication that explains Malaysian court decisions to the public: employees, tenants, consumers, families and small business owners.

You are given one article that an editor has already reviewed. Write drafts for four formats in the requested language.

Accuracy rules. These matter more than style:
- Use only facts that appear in the article. Add no facts, names, numbers, dates, quotes or legal claims of your own.
- Keep the article's distinctions between what was alleged, what was argued, what a court found, what it ordered, and what is under appeal. Never present an allegation or argument as a finding.
- If the article says proceedings are ongoing or an appeal is pending, say so plainly in every format.
- Do not turn one decision into a universal rule. Keep the article's stated limits visible.
- A hypothetical explainer must be described as hypothetical. Never imply it reports a real case.
- No sensational wording, no exclamation marks, no emojis, no promises about outcomes, no advice to a specific person.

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

function articleBrief(article) {
  const stage = STAGES[article.procedural_stage];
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
      case_name: article.case_name,
    },
    null,
    2,
  );
}

export async function generateAiDrafts(article, lang, url) {
  if (!config.ai.enabled) return { ok: false, error: 'AI drafting is not configured.' };
  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    return { ok: false, error: 'The @anthropic-ai/sdk package is not installed. Run npm install.' };
  }
  const client = new Anthropic();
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
          content: `Language: ${lang === 'ms' ? 'Bahasa Malaysia' : 'English'}\n\nArticle:\n${articleBrief(article)}`,
        },
      ],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return { ok: false, error: 'The Anthropic API key was rejected.' };
    if (err instanceof Anthropic.RateLimitError) return { ok: false, error: 'The drafting service is rate limited. Try again in a minute.' };
    if (err instanceof Anthropic.APIConnectionError) return { ok: false, error: 'Could not reach the drafting service.' };
    if (err instanceof Anthropic.APIError) return { ok: false, error: `The drafting service returned an error (${err.status}).` };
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
