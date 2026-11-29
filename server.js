import { config, validateConfig, mailConfigured } from './src/config.js';
import { openDb } from './src/db.js';
import { bootstrapAdmin, userCount } from './src/auth.js';
import { publishDue } from './src/repo.js';
import { createApp } from './src/app.js';
import { refreshLibrary } from './src/library.js';

const problems = validateConfig();
if (problems.length) {
  console.error('Configuration problems:\n- ' + problems.join('\n- '));
  process.exit(1);
}

openDb();
bootstrapAdmin();
if (userCount() === 0) console.warn('No editor account exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to create one.');
if (!mailConfigured()) console.warn('Email is not configured: newsletter signups are single opt-in and no email is sent.');
if (config.demoMode) console.warn('DEMO_MODE is on: sample content is visible. Do not use in production.');

publishDue();
refreshLibrary().then((ok) => { if (!ok) console.warn('The Court Edit is hidden until the case library index can be read.'); });
setInterval(() => refreshLibrary(), 30 * 60 * 1000).unref();
setInterval(() => {
  try {
    publishDue();
  } catch (err) {
    console.error('scheduler error:', err.message);
  }
}, 60 * 1000).unref();

const server = createApp();
server.listen(config.port, config.host, () => console.log(`Lawgistics Malaysia listening on ${config.siteUrl} (port ${config.port})`));

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
