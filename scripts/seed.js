/**
 * Usage:
 *   node scripts/seed.js --example   Add the explainers drafted from the case library as real DRAFTS for a person to check and approve.
 *   node scripts/seed.js --demo      Replace sample content used for previewing the site (visible only with DEMO_MODE=1).
 *   node scripts/seed.js --clear-demo  Remove all sample content.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, q, now } from '../src/db.js';
import { config } from '../src/config.js';
import * as repo from '../src/repo.js';
import { generateTemplateDrafts } from '../src/social.js';
import { SOCIAL_FORMATS, KINDS } from '../src/constants.js';
import { loadLibraryExplainers, SAMPLE_EXPLAINERS, SAMPLE_WORKSHOPS } from './content.js';

const args = new Set(process.argv.slice(2));
openDb();
const ACTOR = 'Seed script';
const PHOTO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'photos');

/** Attach a licensed photograph from scripts/photos to an article: copied into uploads, with alt text, credit, licence and source link. */
function attachPhoto(articleId, photo) {
  if (!photo || !photo.file) return;
  const src = path.join(PHOTO_DIR, photo.file);
  if (!fs.existsSync(src)) {
    console.warn(`Photo not found, skipped: ${photo.file}`);
    return;
  }
  const uploads = path.join(config.dataDir, 'uploads');
  fs.mkdirSync(uploads, { recursive: true });
  fs.copyFileSync(src, path.join(uploads, photo.file));
  q.run('UPDATE articles SET image_path = ?, image_alt = ?, image_credit = ?, image_licence = ?, image_source = ? WHERE id = ?', `/media/${photo.file}`, photo.alt || '', photo.credit || '', photo.licence || '', photo.source || '', articleId);
}

function addSourcesAndFlags(id, sources = [], flags = []) {
  for (const s of sources) repo.addSource(id, s, ACTOR);
  for (const f of flags) repo.addFlag(id, f.flag_type, f.note, ACTOR);
}

function clearDemo() {
  q.run('DELETE FROM articles WHERE is_demo = 1');
  q.run('DELETE FROM workshops WHERE is_demo = 1');
}

if (args.has('--clear-demo')) {
  clearDemo();
  console.log('Sample content removed.');
}

if (args.has('--example')) {
  const items = loadLibraryExplainers();
  if (!items.length) console.log('No library explainers found (scripts/library-explainers.json).');
  for (const item of items) {
    if (q.get('SELECT id FROM articles WHERE slug = ? AND is_demo = 0', item.article.slug)) {
      console.log(`Already present: ${item.article.slug}`);
      continue;
    }
    // Author is left blank on purpose: a named person must take responsibility for each one.
    const a = repo.createArticle({ ...item.article, author: '' }, ACTOR);
    addSourcesAndFlags(a.id, item.sources, item.flags);
    attachPhoto(a.id, item.photo);
    repo.logHistory(a.id, ACTOR, 'note', 'Drafted by software from the Lawgistics case library summary and checked against that summary. Not yet read against the judgment by a person.');
    console.log(`Draft created: /admin/articles/${a.id}  ${item.article.title}`);
  }
}

if (args.has('--demo')) {
  clearDemo();
  const day = 86400000;
  const items = [
    ...loadLibraryExplainers().map((x, i) => ({ ...x, article: { ...x.article, slug: `sample-${x.article.slug}`, author: 'Lawgistics' }, flags: [], checked: true, age: i })),
    ...SAMPLE_EXPLAINERS.map((x, i) => ({ ...x, article: { ...x.article, author: 'Lawgistics' }, flags: [], age: i + 0.5 })),
  ];
  for (const item of items) {
    const a = repo.createArticle(item.article, ACTOR, { isDemo: true });
    attachPhoto(a.id, item.photo);
    for (const s of item.sources) {
      // A library explainer's source is the library summary it was checked against, so it is recorded as checked.
      q.run('INSERT INTO sources(article_id, url, title, source_type, note, checked, checked_by, checked_at, created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        a.id, s.url, s.title, s.source_type, s.note, item.checked ? 1 : 0, item.checked ? 'Automated check against the library summary' : null, item.checked ? now() : null, now());
    }
    const when = new Date(Date.now() - item.age * day - 3600000).toISOString();
    // Sample content skips the workflow on purpose. It records that no person approved it, and is only visible in preview mode.
    q.run(`UPDATE articles SET status = 'published', published_at = ?, updated_at = ?, approved_by = ?, approved_at = ? WHERE id = ?`, when, when, 'Nobody (sample content)', when, a.id);
    q.run('DELETE FROM flags WHERE article_id = ?', a.id);
    repo.logHistory(a.id, ACTOR, 'sample published', 'Sample content for preview. Not reviewed or approved by a person.');
    const fresh = repo.getArticle(a.id);
    const url = `/${KINDS[fresh.kind].path}/${fresh.slug}`;
    for (const lang of ['en', 'ms']) {
      const drafts = generateTemplateDrafts(fresh, lang, `${config.siteUrl}${url}?utm_source=newsletter&utm_medium=email`);
      for (const format of Object.keys(SOCIAL_FORMATS)) repo.upsertSocialDraft(a.id, lang, format, drafts[format], { origin: 'template', translated: lang === 'en' });
    }
  }
  for (const w of SAMPLE_WORKSHOPS) repo.saveWorkshop(null, w, { isDemo: true });
  console.log(`Sample content created: ${items.length} articles, ${SAMPLE_WORKSHOPS.length} proposed workshops. Start the server with DEMO_MODE=1 to see it.`);
}

if (!args.size) console.log('Nothing to do. Use --example, --demo or --clear-demo.');
