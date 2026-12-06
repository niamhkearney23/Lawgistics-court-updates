/**
 * What the engine needs from the outside world (A14): the AI client, the clock and fetch.
 *
 *   deps = { ai: { enabled, create(params, opts) }, now: () => Date, fetchImpl }
 *
 * Every engine function takes these as options and falls back to the current set, so tests (and the routes
 * in tests) can be given fakes with setDeps(). Inside the engine, "AI configured" means deps.ai.enabled.
 */
import { config } from '../config.js';

let sdk = null;
let client = null;

/** The real AI client, made the first time it is used. Its create() is the SDK's messages.create. */
async function sdkCreate(params, opts) {
  if (!client) {
    if (!sdk) {
      try {
        sdk = await import('@anthropic-ai/sdk');
      } catch {
        throw new Error('The @anthropic-ai/sdk package is not installed. Run npm install.');
      }
    }
    const Anthropic = sdk.default;
    client = new Anthropic();
  }
  return client.messages.create(params, opts);
}

/** The error classes of the SDK, once it has been loaded (for messages only; every error is caught anyway). */
export const sdkModule = () => sdk;

export function defaultDeps() {
  return {
    ai: { enabled: Boolean(config.ai.enabled), create: sdkCreate },
    now: () => new Date(),
    fetchImpl: (...args) => globalThis.fetch(...args),
  };
}

let current = defaultDeps();

/** The deps in use now. */
export const getDeps = () => current;

/**
 * Replace some or all of the deps (tests). Pass { ai, now, fetchImpl }; anything left out keeps its value.
 * Returns the previous set, so a test can put it back with setDeps(previous).
 */
export function setDeps(partial = {}) {
  const previous = current;
  current = { ...current, ...partial };
  if (partial.ai) current.ai = { enabled: Boolean(partial.ai.enabled), create: partial.ai.create ?? (() => Promise.reject(new Error('No AI client.'))) };
  return previous;
}

/** Back to the real AI client, clock and fetch. */
export function resetDeps() {
  current = defaultDeps();
  return current;
}

/**
 * The deps for one call: options given to that call win over the current set. Accepts the option names
 * { ai, now, fetchImpl }; `now` may be a function or a Date.
 */
export function resolveDeps(opts = {}) {
  const base = getDeps();
  const ai = opts.ai ? { enabled: Boolean(opts.ai.enabled), create: opts.ai.create ?? base.ai.create } : base.ai;
  let nowFn = base.now;
  if (typeof opts.now === 'function') nowFn = opts.now;
  else if (opts.now instanceof Date || typeof opts.now === 'string' || typeof opts.now === 'number') {
    const d = new Date(opts.now);
    if (!Number.isNaN(d.getTime())) nowFn = () => new Date(d.getTime());
  }
  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : base.fetchImpl;
  return { ai, now: nowFn, fetchImpl };
}
