/**
 * Usage:
 *   node scripts/seed.js --example   Add the worked example as a real DRAFT for a person to check and approve.
 *   node scripts/seed.js --demo      Replace sample content used for previewing the site (visible only with DEMO_MODE=1).
 *   node scripts/seed.js --clear-demo  Remove all sample content.
 */
import { openDb, q, now } from '../src/db.js';
import { config } from '../src/config.js';
import * as repo from '../src/repo.js';
import { generateTemplateDrafts } from '../src/social.js';
import { SOCIAL_FORMATS } from '../src/constants.js';
import { EXAMPLE, SAMPLE_EXPLAINERS, SAMPLE_WORKSHOPS } from './content.js';

const args = new Set(process.argv.slice(2));
openDb();
const ACTOR = 'Seed script';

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
  if (q.get('SELECT id FROM articles WHERE slug = ? AND is_demo = 0', EXAMPLE.article.slug)) {
    console.log('The example draft already exists.');
  } else {
    const a = repo.createArticle(EXAMPLE.article, ACTOR);
    addSourcesAndFlags(a.id, EXAMPLE.sources, EXAMPLE.flags);
    repo.logHistory(a.id, ACTOR, 'note', 'Drafted from secondary commentary seen as search summaries. The judgment has not been read. Author left blank: a named person must take responsibility for it.');
    console.log(`Example draft created: /admin/articles/${a.id}`);
  }
}

if (args.has('--demo')) {
  clearDemo();
  const day = 86400000;
  const items = [
    { ...EXAMPLE, article: { ...EXAMPLE.article, slug: `sample-${EXAMPLE.article.slug}`, author: 'Lawgistics Malaysia' }, flags: [], age: 0 },
    ...SAMPLE_EXPLAINERS.map((x, i) => ({ ...x, article: { ...x.article, author: 'Lawgistics Malaysia' }, flags: [], age: i + 1 })),
  ];
  for (const item of items) {
    const a = repo.createArticle(item.article, ACTOR, { isDemo: true });
    for (const s of item.sources) {
      q.run('INSERT INTO sources(article_id, url, title, source_type, note, created_at) VALUES(?,?,?,?,?,?)', a.id, s.url, s.title, s.source_type, s.note, now());
    }
    const when = new Date(Date.now() - item.age * day - 3600000).toISOString();
    // Sample content skips the workflow on purpose. It records that no person approved it, and is only visible in preview mode.
    q.run(`UPDATE articles SET status = 'published', published_at = ?, updated_at = ?, approved_by = ?, approved_at = ? WHERE id = ?`, when, when, 'Nobody (sample content)', when, a.id);
    q.run('DELETE FROM flags WHERE article_id = ?', a.id);
    repo.logHistory(a.id, ACTOR, 'sample published', 'Sample content for preview. Not reviewed or approved by a person.');
    const fresh = repo.getArticle(a.id);
    const path = `/${fresh.kind === 'explainer' ? 'can-they-do-that' : 'updates'}/${fresh.slug}`;
    for (const lang of ['en', 'ms']) {
      const drafts = generateTemplateDrafts(fresh, lang, `${config.siteUrl}${path}?utm_source=newsletter&utm_medium=email`);
      for (const format of Object.keys(SOCIAL_FORMATS)) repo.upsertSocialDraft(a.id, lang, format, drafts[format], { origin: 'template', translated: lang === 'en' });
    }
  }
  for (const w of SAMPLE_WORKSHOPS) repo.saveWorkshop(null, w, { isDemo: true });
  console.log(`Sample content created: ${items.length} articles, ${SAMPLE_WORKSHOPS.length} proposed workshops. Start the server with DEMO_MODE=1 to see it.`);
}

if (!args.size) console.log('Nothing to do. Use --example, --demo or --clear-demo.');
