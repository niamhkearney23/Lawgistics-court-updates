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

/**
 * A web address reduced to its origin, such as "https://help.example.my", or '' if it is not a plain http(s) address
 * with no path. A dot on the end of the name ("help.example.my.") is the same address, and is dropped: every link the
 * pages make to themselves is built from this, and so is the test of which address a request was made to.
 */
function origin(v) {
  try {
    const u = new URL(String(v || '').trim());
    if (!/^https?:$/.test(u.protocol) || u.pathname !== '/' || u.search || u.hash || u.username || u.password) return '';
    const name = u.hostname.replace(/\.$/, '');
    if (!name) return '';
    u.hostname = name;
    return u.origin;
  } catch {
    return '';
  }
}
/** The host of a web address as a browser sends it in the Host header: lower case, with the port unless it is the usual one. */
const hostOf = (url) => {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return '';
  }
};

/**
 * A host as a name alone: lower case, without a port, without a dot on the end. "Help.Example.my.:8080" is
 * "help.example.my". A browser keeps cookies by name, whatever the port, so the name is what makes two addresses two sites.
 */
export const nameOf = (host) => String(host || '').trim().toLowerCase().replace(/:\d*$/, '').replace(/\.$/, '');

const siteUrl = (env.SITE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, '');
const scamHelpSetting = (env.SCAM_HELP_URL || '').trim();
const scamHelpUrl = origin(scamHelpSetting);

export const config = {
  isProd,
  isTest,
  port: Number(env.PORT || 3000),
  host: env.HOST || '0.0.0.0',
  siteUrl,
  siteHost: hostOf(siteUrl),
  siteName: nameOf(hostOf(siteUrl)),
  // The scam first aid page can have a web address of its own, such as https://help.example.my. That address then shows
  // the scam first aid pages and nothing else, and the main site sends readers there. Empty: the page lives on the main site.
  scamHelpUrl,
  scamHelpHost: hostOf(scamHelpUrl),
  scamHelpName: nameOf(hostOf(scamHelpUrl)),
  scamHelpSetting,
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
    if (config.scamHelpUrl && !/^https:\/\//.test(config.scamHelpUrl)) problems.push('SCAM_HELP_URL must be an https:// origin in production.');
  }
  if (config.scamHelpSetting && !config.scamHelpUrl) {
    problems.push('SCAM_HELP_URL must be a web address with nothing after the host, for example https://help.example.my.');
  }
  // The same name on another port is not enough. A browser sends a name's cookies to every port of it, so the
  // workspace's sign-in cookie would be sent to the scam first aid address, which promises its readers there is none.
  if (config.scamHelpUrl && config.scamHelpName === config.siteName) {
    problems.push('SCAM_HELP_URL must be on a different name from SITE_URL, such as help.example.my beside example.my. A different port on the same name is not enough. Leave it empty to keep the scam first aid page on the main site.');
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
