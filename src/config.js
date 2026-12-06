import path from 'node:path';
import crypto from 'node:crypto';
import { EDITIONS } from './constants.js';

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function bool(v) {
  return v === '1' || v === 'true';
}

/*
 * The edition and engine settings are parsed here once. Each parser returns { value, problem }.
 * A malformed value gives a problem, which validateConfig() reports so the server will not start,
 * and a value that does nothing: the engine runs no edition and at no time.
 */
const EDITION_LIST = Object.keys(EDITIONS).join(' or ');

/** SITE_EDITION: MY or AU exactly. Unset means MY. */
export function parseSiteEdition(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return { value: 'MY', problem: '' };
  if (EDITIONS[v]) return { value: v, problem: '' };
  return { value: v, problem: `SITE_EDITION must be ${EDITION_LIST}, in capitals.` };
}

/** ENGINE_ENABLED: 1 or true turns the daily engine on; unset, 0 or false leaves it off. */
export function parseEngineEnabled(raw) {
  const v = String(raw ?? '').trim();
  if (v === '1' || v === 'true') return { value: true, problem: '' };
  if (v === '' || v === '0' || v === 'false') return { value: false, problem: '' };
  return { value: false, problem: 'ENGINE_ENABLED must be 0 or 1.' };
}

/** ENGINE_EDITIONS: a comma-separated list of MY and AU, each at most once. Unset means MY. */
export function parseEngineEditions(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return { value: ['MY'], problem: '' };
  const items = v.split(',').map((x) => x.trim());
  const ok = items.every((x) => EDITIONS[x]) && new Set(items).size === items.length;
  if (ok) return { value: items, problem: '' };
  return { value: [], problem: `ENGINE_EDITIONS must be a comma-separated list of ${Object.keys(EDITIONS).join(' and ')}, each once, in capitals.` };
}

/** ENGINE_RUN_AT: a 24-hour time, HH:MM, in each edition's own time zone. Unset means 07:00. */
export function parseRunAt(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return { value: '07:00', problem: '' };
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return { value: v, problem: '' };
  return { value: null, problem: 'ENGINE_RUN_AT must be a 24-hour time written HH:MM, such as 07:00.' };
}

const siteEdition = parseSiteEdition(env.SITE_EDITION);
const engineEnabled = parseEngineEnabled(env.ENGINE_ENABLED);
const engineEditions = parseEngineEditions(env.ENGINE_EDITIONS);
const engineRunAt = parseRunAt(env.ENGINE_RUN_AT);
const settingProblems = [siteEdition, engineEnabled, engineEditions, engineRunAt].map((r) => r.problem).filter(Boolean);

export const config = {
  isProd,
  isTest,
  port: Number(env.PORT || 3000),
  host: env.HOST || '0.0.0.0',
  siteUrl: (env.SITE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  sessionSecret: env.SESSION_SECRET || '',
  admin: {
    email: (env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: env.ADMIN_PASSWORD || '',
    name: env.ADMIN_NAME || 'Editor',
  },
  demoMode: bool(env.DEMO_MODE),
  trustProxy: bool(env.TRUST_PROXY),
  mail: {
    provider: (env.MAIL_PROVIDER || 'none').toLowerCase(),
    resendKey: env.RESEND_API_KEY || '',
    from: env.MAIL_FROM || '',
  },
  ai: {
    enabled: Boolean(env.ANTHROPIC_API_KEY),
    model: env.DRAFTING_MODEL || 'claude-opus-5-5',
  },
  // The existing searchable library of case summaries, and the main Lawgistics site.
  libraryUrl: (env.LIBRARY_URL || 'https://lawgistics.my/court-updates/'),
  // The library's machine-readable index, read for "The Court Edit". Set to "off" to disable. LIBRARY_INDEX_FILE reads a local copy instead.
  libraryIndexUrl: env.LIBRARY_INDEX_URL === 'off' ? '' : (env.LIBRARY_INDEX_URL || `${(env.LIBRARY_URL || 'https://lawgistics.my/court-updates/').replace(/\/?$/, '/')}index.json`),
  libraryIndexFile: env.LIBRARY_INDEX_FILE || '',
  mainSiteUrl: (env.MAIN_SITE_URL || 'https://lawgistics.my/'),
  timezone: 'Asia/Kuala_Lumpur',
  // The only edition this site schedules and publishes. Articles of another edition can be drafted and reviewed.
  siteEdition: siteEdition.value,
  engine: {
    enabled: engineEnabled.value,
    editions: engineEditions.value,
    runAt: engineRunAt.value,
  },
};

export function mailConfigured() {
  return config.mail.provider === 'resend' && Boolean(config.mail.resendKey) && Boolean(config.mail.from);
}

/** Fail fast on unsafe production configuration. Returns a list of problems. */
export function validateConfig() {
  const problems = [];
  if (isProd) {
    if (config.sessionSecret.length < 32) problems.push('SESSION_SECRET must be set to at least 32 characters.');
    if (config.demoMode) problems.push('DEMO_MODE must not be enabled in production.');
    if (!/^https:\/\//.test(config.siteUrl)) problems.push('SITE_URL must be an https:// origin in production.');
  }
  if (config.admin.password && config.admin.password.length < 12) {
    problems.push('ADMIN_PASSWORD must be at least 12 characters.');
  }
  if (config.mail.provider === 'resend' && !mailConfigured()) {
    problems.push('MAIL_PROVIDER=resend needs RESEND_API_KEY and MAIL_FROM.');
  }
  problems.push(...settingProblems);
  return problems;
}

if (!config.sessionSecret) {
  // Development and test only: an ephemeral secret. validateConfig() blocks this in production.
  config.sessionSecret = crypto.randomBytes(32).toString('hex');
}
