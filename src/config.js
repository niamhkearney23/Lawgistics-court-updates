import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;
const isProd = env.NODE_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function bool(v) {
  return v === '1' || v === 'true';
}
/** How many proxies of our own sit between the internet and this server: 0 for none, 1 for a host's proxy, 2 with a CDN in front of that. */
function hops(v) {
  if (v === 'true') return 1;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n <= 5 ? n : 0;
}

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
  trustProxy: hops(env.TRUST_PROXY),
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
  return problems;
}

if (!config.sessionSecret) {
  // Development and test only: an ephemeral secret. validateConfig() blocks this in production.
  config.sessionSecret = crypto.randomBytes(32).toString('hex');
}
