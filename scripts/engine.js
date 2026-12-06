#!/usr/bin/env node
/**
 * Run the daily engine once, for a host's cron or by hand.
 *
 *   npm run engine -- --edition MY
 *   npm run engine -- --edition AU --dry-run
 *
 * --edition   MY or AU (default: the first of ENGINE_EDITIONS)
 * --dry-run   say what a run would do: nothing is fetched, no AI is called, and no candidate, article
 *             or run record is changed
 *
 * A real run needs the legal gate to have been applied to existing articles (an owner does this on
 * /admin/engine). One run per edition at a time: a second run while one holds the lock stops at once.
 * Exit code: 0 when the run finished, 1 on a problem, 2 when another run holds the lock.
 */
import { config, validateConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { getSetting, GATE_APPLIED_SETTING } from '../src/repo.js';
import { runEngine } from '../src/engine/index.js';

function args(argv) {
  const out = { edition: '', dryRun: false, help: false, unknown: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--edition') out.edition = String(argv[++i] ?? '');
    else if (a.startsWith('--edition=')) out.edition = a.slice('--edition='.length);
    else out.unknown.push(a);
  }
  return out;
}

const opts = args(process.argv.slice(2));
if (opts.help) {
  console.log('Usage: npm run engine -- --edition MY [--dry-run]');
  process.exit(0);
}
if (opts.unknown.length) {
  console.error(`engine: unknown option ${opts.unknown.join(' ')}. Use --edition MY|AU and --dry-run.`);
  process.exit(1);
}
const problems = validateConfig();
if (problems.length) {
  console.error('Configuration problems:\n- ' + problems.join('\n- '));
  process.exit(1);
}
const edition = (opts.edition || config.engine.editions[0] || '').toUpperCase();
if (!['MY', 'AU'].includes(edition)) {
  console.error('engine: give --edition MY or --edition AU.');
  process.exit(1);
}

openDb();
if (!opts.dryRun && !getSetting(GATE_APPLIED_SETTING, '')) {
  console.error('engine: the legal gate has not been applied to existing articles yet. An owner does this on /admin/engine. Nothing was run.');
  process.exit(1);
}

const res = await runEngine({ edition, trigger: 'cli', startedBy: 'the command line', dryRun: opts.dryRun });
if (res.dryRun) {
  console.log(res.report);
  process.exit(0);
}
if (!res.ok) {
  if (res.error) console.error(`engine: ${res.error}`);
  if (res.report) console.log(res.report);
  for (const e of res.errors || []) console.error(`- ${e}`);
  process.exit(res.locked ? 2 : 1);
}
console.log(res.report);
for (const e of res.errors) console.warn(`- ${e}`);
process.exit(0);
