/**
 * The daily engine: collection, the legal gate on candidates, triage, drafting, release, and the run.
 * Import from here.
 */
export { getDeps, setDeps, resetDeps, resolveDeps, defaultDeps } from './deps.js';
export { callAi, describeAiError, SCHEMAS, TRIAGE_SCHEMA, DRAFT_SCHEMA, AI_TIMEOUT_MS, AI_MAX_RETRIES, AI_MAX_TOKENS, RUN_DEADLINE_MS } from './aiclient.js';
export { safeFetch, readCapped, linkProblem, httpsHost, keptKind, FEED_TIMEOUT_MS, PAGE_TIMEOUT_MS, FEED_MAX_BYTES, PAGE_MAX_BYTES, MAX_REDIRECTS } from './fetch.js';
export { parseFeed, htmlToText, decodeHtml, decodeXml, xmlText } from './parse.js';
export {
  SEED_SOURCES, KNOWN_DOMAINS, seedSources, ensureSources, listSources, getSource, intakeSources, recordPermission, sourceHasHost, sourcesForHost,
  enteredLinkProblem,
} from './sources.js';
export {
  ENGINE_ACTOR, STORE_CAP, MIN_TEXT, TEXT_KEEP_DAYS, LIST_COLUMNS, listCandidates, getCandidate, getCandidateMeta, findingKey,
  storedFindings, storedScores, textHash, storageText, gateCandidate, claimForDrafting, clearOldText, findDuplicate, hasFullText,
} from './store.js';
export { citationFromTitle, caseNameFromTitle, extractAppealFrom, extractDecisionDate, extractRestrictionNotice, headerFacts } from './extract.js';
export { collectFeeds, feedSources, pageText, MAX_ITEMS } from './collect.js';
export { scoreRules, scoreAi, triageCandidates, aiAllowedFor, guessTopic, minScore, DEFAULT_MIN_SCORE } from './triage.js';
export { draftCandidate, draftSystemPrompt, judgmentForPrompt, promptInstructions, NEEDS_WRITING, REGISTER_AI_INSTRUCTION } from './draft.js';
export { releaseCandidate, dismissCandidate } from './release.js';
export { intakeManual, startDraft, runGateOnJudgment } from './intake.js';
export { linkAppeal } from './appeal.js';
export { dueEditions, localParts, localDate, editionTimeZone } from './schedule.js';
export {
  runEngine, engineTick, engineBusy, regateDaily, acquireLock, releaseLock, lockHeld, recoverInterrupted, releaseStaleDrafting,
  dailyLimit, lockKey, lastRunKey, LOCK_MS, DEFAULT_DAILY_LIMIT, LAST_REGATE_SETTING,
} from './run.js';
