/**
 * The one way the engine calls the AI (A11). Every call:
 *  - goes through deps.ai.create(params, { timeout: 90000, maxRetries: 1, signal });
 *  - asks for at most 16,000 output tokens (non-streaming calls above about 21,000 are refused by the SDK);
 *  - stops early when the run's deadline (25 minutes) is near;
 *  - never throws: every error, including the SDK's own AnthropicError, comes back as { ok: false, error }.
 *
 * The schemas use only type, enum, required, items and additionalProperties:false, so the SDK's strict
 * transform leaves them as they are. Enum fields carry no `type` for the same reason. Ranges and lengths are
 * checked in code after the answer is parsed. The model comes from config, never from this file.
 */
import { config } from '../config.js';
import { TOPICS, STAGES } from '../constants.js';

export const AI_TIMEOUT_MS = 90_000;
export const AI_MAX_RETRIES = 1;
export const AI_MAX_TOKENS = 16_000;
/** A whole engine run stops starting AI calls after this long; the run lock lasts longer (30 minutes). */
export const RUN_DEADLINE_MS = 25 * 60_000;

const SCORE = { enum: [0, 1, 2, 3, 4, 5] };
const STRING = { type: 'string' };

/** Triage: three scores from 0 to 5 with a reason each. Freshness comes from the decision date, in code. */
export const TRIAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['searchable', 'brand', 'relatable', 'reasons'],
  properties: {
    searchable: SCORE,
    brand: SCORE,
    relatable: SCORE,
    reasons: {
      type: 'object',
      additionalProperties: false,
      required: ['searchable', 'brand', 'relatable'],
      properties: { searchable: STRING, brand: STRING, relatable: STRING },
    },
  },
};

/**
 * Drafting (A17, A23): the case name, citation, court and decision date are not asked for. They come from
 * the candidate, so the AI cannot change what the gate checked.
 */
export const DRAFT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['hook', 'title', 'dek', 'what_happened', 'decision', 'why_it_matters', 'limits', 'record', 'topic', 'procedural_stage', 'court_place'],
  properties: {
    hook: STRING,
    title: STRING,
    dek: STRING,
    what_happened: STRING,
    decision: STRING,
    why_it_matters: STRING,
    limits: STRING,
    record: STRING,
    topic: { enum: TOPICS.map((t) => t.slug) },
    procedural_stage: { enum: Object.keys(STAGES) },
    court_place: STRING,
  },
};

export const SCHEMAS = Object.freeze({ triage: TRIAGE_SCHEMA, draft: DRAFT_SCHEMA });

/** A plain sentence for any error the SDK (or a fake) can throw. Never throws itself. */
export function describeAiError(err) {
  try {
    const name = String(err?.constructor?.name || err?.name || '');
    const status = Number(err?.status);
    if (name === 'AuthenticationError' || status === 401) return 'The Anthropic API key was rejected.';
    if (name === 'PermissionDeniedError' || status === 403) return 'The AI service refused this request (403).';
    if (name === 'RateLimitError' || status === 429) return 'The AI service is rate limited.';
    if (name === 'APIConnectionTimeoutError' || /timed? ?out/i.test(String(err?.message ?? ''))) return 'The AI service did not answer in time.';
    if (name === 'APIUserAbortError' || name === 'AbortError') return 'The AI call was stopped.';
    if (name === 'APIConnectionError') return 'Could not reach the AI service.';
    if (Number.isFinite(status) && status > 0) return `The AI service returned an error (${status}).`;
    const msg = String(err?.message ?? err ?? 'unknown error').replace(/\s+/g, ' ').slice(0, 200);
    return name && name !== 'Error' ? `${name}: ${msg}` : msg;
  } catch {
    return 'The AI call failed.';
  }
}

/**
 * One AI call that returns JSON matching `schema`.
 *  options: { system, user, schema, maxTokens, signal, deadline (ms since epoch, real time) }
 * Returns { ok: true, data } or { ok: false, error }.
 */
export async function callAi(deps, { system, user, schema, maxTokens = AI_MAX_TOKENS, signal, deadline } = {}) {
  try {
    if (!deps?.ai?.enabled || typeof deps.ai.create !== 'function') return { ok: false, error: 'AI is not configured.' };
    if (signal?.aborted) return { ok: false, error: 'The AI call was stopped.' };
    let timeout = AI_TIMEOUT_MS;
    if (Number.isFinite(deadline)) {
      const left = deadline - Date.now();
      if (left < 5_000) return { ok: false, error: 'The run reached its time limit before this AI call.' };
      timeout = Math.min(timeout, left);
    }
    const params = {
      model: config.ai.model,
      max_tokens: Math.max(1, Math.min(Number(maxTokens) || AI_MAX_TOKENS, AI_MAX_TOKENS)),
      system: String(system ?? ''),
      output_config: { format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: String(user ?? '') }],
    };
    let response;
    try {
      response = await deps.ai.create(params, { timeout, maxRetries: AI_MAX_RETRIES, signal });
    } catch (err) {
      return { ok: false, error: describeAiError(err) };
    }
    if (!response || typeof response !== 'object') return { ok: false, error: 'The AI service returned nothing.' };
    if (response.stop_reason === 'refusal') return { ok: false, error: 'The AI declined this request.' };
    if (response.stop_reason === 'max_tokens') return { ok: false, error: 'The AI answer was cut off.' };
    const text = (Array.isArray(response.content) ? response.content : []).filter((b) => b && b.type === 'text').map((b) => String(b.text ?? '')).join('');
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, error: 'The AI answer could not be read.' };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'The AI answer was not an object.' };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: describeAiError(err) };
  }
}
