#!/usr/bin/env node
/**
 * The dry run of "Apply the legal gate to existing articles" (DECISIONS 8): what the gate would raise on every
 * article, which live articles would come down, and which live court updates were never checked against a
 * judgment. It writes nothing.
 *
 *   npm run gate:report           a readable list
 *   npm run gate:report -- --json the same as JSON
 */
import { openDb } from '../src/db.js';
import { gateReport } from '../src/repo.js';

const json = process.argv.slice(2).includes('--json');
openDb();
const r = gateReport();
if (json) {
  process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
  process.exit(0);
}
const out = [];
out.push(r.gate_applied_at ? `The legal gate was applied on ${r.gate_applied_at}.` : 'The legal gate has not been applied yet. This is what applying it now would do.');
out.push(`Rules version: ${r.rulesHash}. Checked as of ${r.checked_as_of}.`);
out.push('');
out.push(`Live articles that would come down: ${r.comeDown.length}`);
for (const a of r.comeDown) out.push(`  #${a.id} [${a.edition}] ${a.title || '(no headline)'} (${a.status})`);
out.push('');
out.push(`Live court updates never checked against the judgment: ${r.neverChecked.length}`);
for (const a of r.neverChecked) out.push(`  #${a.id} [${a.edition}] ${a.title || '(no headline)'}`);
out.push('');
const raising = r.articles.filter((a) => a.wouldRaise.length);
out.push(`Articles where the gate would raise a check: ${raising.length} of ${r.articles.length}`);
for (const a of raising) {
  out.push(`  #${a.id} [${a.edition}] ${a.title || '(no headline)'} (${a.status})`);
  for (const f of a.wouldRaise) out.push(`    ${f.severity}: ${f.rule_id}: ${f.message}${f.evidence ? ` Evidence: "${f.evidence}"` : ''}`);
}
process.stdout.write(`${out.join('\n')}\n`);
