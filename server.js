import { config, validateConfig, mailConfigured } from './src/config.js';
import { openDb } from './src/db.js';
import { bootstrapAdmin, userCount } from './src/auth.js';
import { publishDue, bootGateCheck, getSetting, GATE_APPLIED_SETTING } from './src/repo.js';
import { createApp } from './src/app.js';
import { refreshLibrary } from './src/library.js';
import { ensureSources, recoverInterrupted, engineTick, regateDaily } from './src/engine/index.js';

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

const errText = (err) => (err && err.message ? err.message : String(err));

// The source registry, then recovery from a restart (A12): runs left open become 'interrupted' and
// candidates left 'drafting' go back to 'triaged'.
try {
  ensureSources();
  const rec = recoverInterrupted();
  if (rec.runs || rec.candidates) console.warn(`Engine recovery: ${rec.runs} run(s) marked interrupted, ${rec.candidates} candidate(s) back to triaged.`);
} catch (err) {
  console.error('engine recovery error:', errText(err));
}

// When the rules have changed since the live articles were last gated, re-gate them (A39). Does nothing
// until the legal gate has been applied to existing articles.
try {
  const boot = bootGateCheck();
  if (boot.ran) console.log(`The legal gate re-checked ${boot.checked} live article(s) after a rules change; ${boot.takenDown.length} taken down.`);
} catch (err) {
  console.error('boot gate check error:', errText(err));
}
if (config.engine.enabled && !getSetting(GATE_APPLIED_SETTING, '')) {
  console.warn('ENGINE_ENABLED is on, but the daily engine waits until an owner applies the legal gate to existing articles (/admin/engine).');
}

function runPublishDue() {
  try {
    const { published, skipped } = publishDue();
    if (published || skipped) console.log(`Scheduled publishing: ${published} published, ${skipped} held back.`);
  } catch (err) {
    console.error('scheduler error:', errText(err));
  }
}

runPublishDue();
refreshLibrary().then((ok) => { if (!ok) console.warn('The Court Edit is hidden until the case library index can be read.'); });
setInterval(() => refreshLibrary(), 30 * 60 * 1000).unref();
setInterval(runPublishDue, 60 * 1000).unref();

// Every 5 minutes: the daily re-gate of live articles (whatever ENGINE_ENABLED says), then the engine, which
// runs each edition once a day at ENGINE_RUN_AT local time, only when enabled and the gate has been applied.
let housekeepingBusy = false;
async function housekeeping() {
  if (housekeepingBusy) return;
  housekeepingBusy = true;
  try {
    try {
      const r = regateDaily();
      if (r.ran && (r.takenDown.length || r.errors.length)) console.log(`Daily re-gate: ${r.checked} live article(s) checked, ${r.takenDown.length} taken down, ${r.errors.length} error(s).`);
    } catch (err) {
      console.error('daily re-gate error:', errText(err));
    }
    if (config.engine.enabled) {
      const t = await engineTick();
      for (const r of t.ran) {
        if (r.ok) console.log(`Engine run ${r.run_id}: ${r.report}`);
        else if (!r.skipped) console.warn(`Engine run did not finish: ${r.error || r.report || r.status}`);
      }
    }
  } catch (err) {
    console.error('engine timer error:', errText(err));
  } finally {
    housekeepingBusy = false;
  }
}
setTimeout(housekeeping, 15 * 1000).unref();
setInterval(housekeeping, 5 * 60 * 1000).unref();

const server = createApp();
server.listen(config.port, config.host, () => console.log(`Lawgistics Malaysia listening on ${config.siteUrl} (port ${config.port})`));

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
