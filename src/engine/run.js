/**
 * The daily run (DESIGN run.js, A9, A11, A12, A19).
 *
 * runEngine({ edition, trigger, startedBy, dryRun, ai, now, fetchImpl }):
 *  1. takes the edition's lock (one run per edition, across processes) and opens an engine_runs row;
 *  2. collects from the feeds;
 *  3. gates every 'new' candidate and holds those with a block finding a release does not cover;
 *  4. triages;
 *  5. drafts the top engine_daily_limit triaged candidates (default 3);
 *  6. re-gates the edition's live articles (regateLive);
 *  7. closes the row with the counts, the errors and a plain report, and gives the lock back.
 * It never moves an article forward. The whole run stops starting AI calls after 25 minutes; the lock
 * lasts 30.
 */
import crypto from 'node:crypto';
import { q, now as nowIso } from '../db.js';
import { getSetting, setSetting, regateLive, regateAllLive, GATE_APPLIED_SETTING } from '../repo.js';
import { EDITIONS } from '../constants.js';
import { config } from '../config.js';
import { resolveDeps } from './deps.js';
import { RUN_DEADLINE_MS } from './aiclient.js';
import { ensureSources } from './sources.js';
import { collectFeeds, feedSources } from './collect.js';
import { triageCandidates, minScore } from './triage.js';
import { draftCandidate } from './draft.js';
import { claimForDrafting, clearOldText, gateCandidate, storedScores } from './store.js';
import { dueEditions, localDate } from './schedule.js';

export const LOCK_MS = 30 * 60_000;
export const DEFAULT_DAILY_LIMIT = 3;
export const lockKey = (edition) => `engine_lock_${edition}`;
export const lastRunKey = (edition) => `engine_last_run_${edition}`;
export const LAST_REGATE_SETTING = 'engine_last_regate';
const tick = () => new Promise((r) => setImmediate(r));
const msg = (err) => String(err?.message ?? err).replace(/\s+/g, ' ').slice(0, 300);

/* ---------- the lock ---------- */

/**
 * Take an edition's lock: one atomic statement that succeeds only when there is no lock or it has expired.
 * Returns { token, expiresAt } or null when another run holds it.
 */
export function acquireLock(edition, { now = new Date(), token = crypto.randomBytes(12).toString('hex') } = {}) {
  const at = now.getTime();
  const value = `${token}|${at + LOCK_MS}`;
  const r = q.run(
    `INSERT INTO settings(key, value) VALUES(?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value
     WHERE CAST(substr(settings.value, instr(settings.value, '|') + 1) AS INTEGER) < ?`,
    lockKey(edition), value, at,
  );
  return Number(r.changes) === 1 ? { token, expiresAt: at + LOCK_MS } : null;
}

/** Give a lock back, only if it is still ours (the token matches). */
export function releaseLock(edition, token) {
  const r = q.run(`DELETE FROM settings WHERE key = ? AND substr(value, 1, instr(value, '|') - 1) = ?`, lockKey(edition), String(token ?? ''));
  return Number(r.changes) === 1;
}

/** True when an unexpired lock is held for the edition. */
export function lockHeld(edition, now = new Date()) {
  const v = getSetting(lockKey(edition), '');
  const exp = Number(String(v).split('|')[1]);
  return Number.isFinite(exp) && exp >= now.getTime();
}

/* ---------- settings ---------- */

/** How many candidates a run drafts (setting engine_daily_limit, default 3, at most 20). */
export function dailyLimit() {
  const n = Number(getSetting('engine_daily_limit', String(DEFAULT_DAILY_LIMIT)));
  return Number.isInteger(n) && n >= 0 && n <= 20 ? n : DEFAULT_DAILY_LIMIT;
}

/* ---------- recovery ---------- */

/**
 * After a restart (A12): runs left open whose lock is gone, or that are older than the lock, become
 * 'interrupted'; candidates left 'drafting' go back to 'triaged' unless a live lock covers their edition and
 * the claim is recent. Returns { runs, candidates }.
 */
export function recoverInterrupted({ now = new Date() } = {}) {
  const t = now.toISOString();
  const old = new Date(now.getTime() - LOCK_MS).toISOString();
  let runs = 0;
  for (const r of q.all('SELECT id, edition, started_at FROM engine_runs WHERE finished_at IS NULL')) {
    if (r.started_at >= old && lockHeld(r.edition, now)) continue;
    const res = q.run(
      `UPDATE engine_runs SET status = 'interrupted', finished_at = ?, report = trim(report || ' The run stopped before it finished (a restart or a crash).') WHERE id = ? AND finished_at IS NULL`,
      t, r.id,
    );
    runs += Number(res.changes);
  }
  let candidates = 0;
  for (const c of q.all(`SELECT id, edition, updated_at FROM candidates WHERE status = 'drafting'`)) {
    if (c.updated_at >= old && lockHeld(c.edition, now)) continue;
    const res = q.run(
      `UPDATE candidates SET status = 'triaged', reason = 'Drafting was interrupted by a restart. It will be tried again.', updated_at = ? WHERE id = ? AND status = 'drafting'`,
      nowIso(), c.id,
    );
    candidates += Number(res.changes);
  }
  return { runs, candidates };
}

/** Candidates stuck in 'drafting' for longer than the lock go back to 'triaged'. Returns the count. */
export function releaseStaleDrafting({ now = new Date() } = {}) {
  const old = new Date(now.getTime() - LOCK_MS).toISOString();
  const r = q.run(
    `UPDATE candidates SET status = 'triaged', reason = 'Drafting did not finish. It will be tried again.', updated_at = ? WHERE status = 'drafting' AND updated_at < ?`,
    nowIso(), old,
  );
  return Number(r.changes);
}

/* ---------- the run ---------- */

function report(counts, errors, extra = []) {
  const n = (v, one, many) => `${v} ${v === 1 ? one : many}`;
  const lines = [
    `Collected ${n(counts.collected, 'new judgment', 'new judgments')}.`,
    `${n(counts.blocked, 'candidate is', 'candidates are')} held by the legal gate.`,
    `${n(counts.triaged, 'candidate was', 'candidates were')} triaged and ${n(counts.rejected, 'was', 'were')} below the minimum score.`,
    `${n(counts.drafted, 'article was', 'articles were')} drafted.`,
    ...extra,
  ];
  if (errors.length) lines.push(`${n(errors.length, 'problem', 'problems')}: see the list.`);
  return lines.join(' ');
}

/** What a run would do, without fetching, calling the AI or writing anything. */
function dryRunReport(ed, now) {
  const sources = feedSources(ed);
  const counts = Object.fromEntries(q.all('SELECT status, COUNT(*) AS n FROM candidates WHERE edition = ? GROUP BY status', ed).map((r) => [r.status, r.n]));
  const lines = [
    `Edition ${ed} (${EDITIONS[ed].name}). Dry run: nothing was fetched, no AI was called, and no candidate, article or run record was changed.`,
    `The legal gate ${getSetting(GATE_APPLIED_SETTING, '') ? 'has been applied' : 'has not been applied to existing articles yet, so scheduled runs do nothing'}.`,
    sources.length ? `Feeds that would be read: ${sources.map((s) => `${s.name} (${s.feed_url})`).join('; ')}.` : 'No feed is enabled with permission for automatic collection.',
    `Candidates now: ${Object.keys(counts).length ? Object.entries(counts).map(([s, v]) => `${s} ${v}`).join(', ') : 'none'}.`,
    `It would draft up to ${dailyLimit()} and reject scores under ${minScore()}.`,
    lockHeld(ed, now) ? 'Another run holds the lock now.' : 'The lock is free.',
  ];
  return lines.join('\n');
}

/**
 * Run the engine once for an edition.
 * Returns { ok, run_id, status, counts, errors, report } or { ok: false, locked?, error }.
 */
export async function runEngine({ edition, trigger = 'manual', startedBy = '', dryRun = false, signal, ...opts } = {}) {
  const deps = resolveDeps(opts);
  const ed = String(edition ?? '').toUpperCase();
  if (!EDITIONS[ed]) return { ok: false, error: `Unknown edition "${String(edition ?? '')}". Use MY or AU.` };
  ensureSources();
  const start = deps.now();
  if (dryRun) return { ok: true, dryRun: true, report: dryRunReport(ed, start) };

  const lock = acquireLock(ed, { now: start });
  if (!lock) return { ok: false, locked: true, error: `Another run for ${ed} is in progress.` };
  const today = localDate(start, ed);
  if (trigger === 'schedule' && getSetting(lastRunKey(ed), '') === today) {
    releaseLock(ed, lock.token);
    return { ok: false, skipped: true, error: `The ${ed} run has already happened today.` };
  }
  // The date is recorded at the start, under the lock, so a crash cannot make it run again all day.
  setSetting(lastRunKey(ed), today);

  const counts = { collected: 0, blocked: 0, triaged: 0, rejected: 0, drafted: 0 };
  const errors = [];
  const extra = [];
  let status = 'finished';
  let runId = null;
  const deadline = Date.now() + RUN_DEADLINE_MS;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error('The run reached its 25 minute limit.')), RUN_DEADLINE_MS);
  const onOuter = () => ac.abort(new Error('The run was stopped.'));
  if (signal) signal.addEventListener('abort', onOuter, { once: true });
  const pass = { ai: deps.ai, now: deps.now, fetchImpl: deps.fetchImpl, signal: ac.signal };
  try {
    runId = Number(
      q.run(`INSERT INTO engine_runs(edition, trigger, status, started_by, started_at) VALUES(?, ?, 'running', ?, ?)`, ed, String(trigger).slice(0, 40), String(startedBy ?? '').slice(0, 120), start.toISOString()).lastInsertRowid,
    );

    // 1. Collect.
    try {
      const col = await collectFeeds({ edition: ed, ...pass });
      counts.collected = col.collected;
      counts.blocked += col.blocked;
      errors.push(...col.errors);
    } catch (err) {
      errors.push(`Collection failed: ${msg(err)}`);
    }

    // 2. Gate every new candidate.
    for (const { id } of q.all(`SELECT id FROM candidates WHERE edition = ? AND status = 'new' ORDER BY id`, ed)) {
      if (ac.signal.aborted) break;
      await tick();
      try {
        const g = gateCandidate(id, { now: deps.now() });
        if (g?.blocked) counts.blocked++;
      } catch (err) {
        errors.push(`The gate failed on candidate ${id}: ${msg(err)}`);
      }
    }

    // 3. Triage.
    if (!ac.signal.aborted) {
      try {
        const tri = await triageCandidates({ edition: ed, deadline, errors, ...pass });
        counts.triaged = tri.filter((x) => x.status === 'triaged').length;
        counts.rejected = tri.filter((x) => x.status === 'rejected').length;
      } catch (err) {
        errors.push(`Triage failed: ${msg(err)}`);
      }
    }

    // 4. Draft the top triaged candidates.
    const limit = dailyLimit();
    if (limit > 0 && !ac.signal.aborted) {
      const ranked = q
        .all(`SELECT id, scores FROM candidates WHERE edition = ? AND status = 'triaged'`, ed)
        .map((c) => ({ id: c.id, total: Number(storedScores(c)?.total ?? -1) }))
        .sort((a, b) => b.total - a.total || a.id - b.id);
      let attempts = 0;
      for (const c of ranked) {
        if (attempts >= limit || ac.signal.aborted) break;
        await tick();
        if (!claimForDrafting(c.id)) continue;
        const r = await draftCandidate(c.id, 'engine', { claimed: true, deadline, ...pass });
        if (r.ok) {
          counts.drafted++;
          attempts++;
        } else if (r.blocked) counts.blocked++;
        else {
          attempts++;
          errors.push(`Drafting candidate ${c.id} failed: ${r.error}`);
        }
      }
    }

    // 5. Re-gate the live articles of the edition.
    try {
      const rg = regateLive(ed, { now: deps.now() });
      if (rg.ran) {
        if (rg.takenDown.length) extra.push(`The legal gate took down ${rg.takenDown.length} live article${rg.takenDown.length === 1 ? '' : 's'}.`);
        for (const e of rg.errors) errors.push(`Re-gating article ${e.id} failed: ${e.message}`);
      }
    } catch (err) {
      errors.push(`Re-gating live articles failed: ${msg(err)}`);
    }
    try {
      const cleared = clearOldText({ now: deps.now() });
      if (cleared) extra.push(`The text of ${cleared} old rejected or dismissed candidate${cleared === 1 ? ' was' : 's were'} cleared.`);
    } catch (err) {
      errors.push(`Clearing old text failed: ${msg(err)}`);
    }
    if (ac.signal.aborted) {
      status = 'stopped';
      errors.push(msg(ac.signal.reason ?? 'The run was stopped.'));
    }
  } catch (err) {
    status = 'failed';
    errors.push(`The run failed: ${msg(err)}`);
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onOuter);
    const text = report(counts, errors, extra);
    try {
      if (runId) {
        q.run(
          `UPDATE engine_runs SET status = ?, finished_at = ?, collected = ?, blocked = ?, triaged = ?, drafted = ?, errors = ?, report = ? WHERE id = ?`,
          status, deps.now().toISOString(), counts.collected, counts.blocked, counts.triaged, counts.drafted, JSON.stringify(errors.slice(0, 200)), text, runId,
        );
      }
    } catch (err) {
      console.error(`engine: the run record could not be closed: ${msg(err)}`);
    }
    try {
      releaseLock(ed, lock.token);
    } catch (err) {
      console.error(`engine: the lock could not be given back: ${msg(err)}`);
    }
  }
  return { ok: status === 'finished', run_id: runId, status, counts, errors, report: report(counts, errors, extra) };
}

/* ---------- the timer ---------- */

let inFlight = false;
export const engineBusy = () => inFlight;

/**
 * One tick of the scheduler (server.js calls it every 5 minutes). Runs each due edition once a day, only
 * when the engine is enabled and the legal gate has been applied (DECISIONS 8). Never throws.
 *  options: { now (Date), cfg ({ enabled, editions, runAt }), ai, fetchImpl }
 * Returns { ran: [results], reason? }.
 */
export async function engineTick({ now, cfg = config.engine, ...opts } = {}) {
  if (inFlight) return { ran: [], reason: 'A run is already in progress in this process.' };
  if (!cfg?.enabled) return { ran: [], reason: 'The engine is not enabled.' };
  if (!getSetting(GATE_APPLIED_SETTING, '')) return { ran: [], reason: 'The legal gate has not been applied to existing articles yet.' };
  inFlight = true;
  try {
    const deps = resolveDeps({ ...opts, now: now ?? opts.now });
    const at = deps.now();
    releaseStaleDrafting({ now: at });
    const lastRuns = Object.fromEntries((cfg.editions || []).map((ed) => [ed, getSetting(lastRunKey(ed), '')]));
    const ran = [];
    for (const ed of dueEditions(at, lastRuns, cfg)) {
      try {
        ran.push(await runEngine({ edition: ed, trigger: 'schedule', startedBy: 'the daily timer', ai: deps.ai, now: deps.now, fetchImpl: deps.fetchImpl }));
      } catch (err) {
        ran.push({ ok: false, edition: ed, error: msg(err) });
      }
    }
    return { ran };
  } catch (err) {
    return { ran: [], reason: `The scheduler failed: ${msg(err)}` };
  } finally {
    inFlight = false;
  }
}

/**
 * Once a day, whatever ENGINE_ENABLED says: re-gate every live article (it does nothing until the legal gate
 * has been applied) and clear old candidate text. Recorded in the setting engine_last_regate (a UTC date).
 * Returns the regateAllLive result, or { ran: false, reason }.
 */
export function regateDaily({ now = new Date() } = {}) {
  const day = now.toISOString().slice(0, 10);
  if (getSetting(LAST_REGATE_SETTING, '') === day) return { ran: false, reason: 'Already done today.' };
  let cleared = 0;
  try {
    cleared = clearOldText({ now });
  } catch (err) {
    console.error(`engine: clearing old text failed: ${msg(err)}`);
  }
  const res = regateAllLive({ now });
  if (res.ran && !res.errors.length) setSetting(LAST_REGATE_SETTING, day);
  return { ...res, cleared };
}
