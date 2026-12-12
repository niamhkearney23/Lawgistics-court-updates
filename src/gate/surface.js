/**
 * The public surface of an article (amendment A28): every field a reader can see, including the slug,
 * the SEO fields, the image text, each source's title, URL and note, and each revision note.
 */
import { normalise, sha256 } from './normalise.js';

export const SURFACE_FIELDS = Object.freeze([
  ['hook', 'Hook'],
  ['title', 'Headline'],
  ['dek', 'Standfirst'],
  ['what_happened', 'What happened'],
  ['decision', 'The decision'],
  ['why_it_matters', 'Why it matters'],
  ['limits', 'Limits'],
  ['record', 'The record'],
  ['next_step_text', 'Next step'],
  ['court', 'Court'],
  ['court_place', 'Court place'],
  ['case_name', 'Case name'],
  ['case_ref', 'Case reference'],
  ['seo_title', 'Search title'],
  ['seo_description', 'Search description'],
  ['image_alt', 'Image description'],
  ['image_credit', 'Image credit'],
  ['image_licence', 'Image licence'],
  ['image_source', 'Image source'],
  ['image_path', 'Image file name'],
  // The byline is printed on the page and in the structured data (review F7).
  ['author', 'Byline'],
  ['slug', 'Web address'],
]);

const LABELS = Object.fromEntries(SURFACE_FIELDS);

function decodeUrl(u) {
  const s = String(u ?? '');
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return s;
  }
}

/** A URL or a file path read as words: separators become spaces so a name in it is found. */
const urlWords = (u) => decodeUrl(u).replace(/[/_\-.?=&#:+%]+/g, ' ');

/**
 * Build the public surface: { fields: [{ key, label, text }] }, texts normalised (A8).
 * `sources` are the article's source rows ({ id, title, url, note }); `revisions` are its correction
 * and update notes ({ id, note }).
 */
export function publicSurface(article = {}, sources = [], revisions = []) {
  const a = article || {};
  const fields = [];
  const push = (key, label, value) => {
    const text = normalise(value);
    if (text) fields.push({ key, label, text });
  };
  for (const [key, label] of SURFACE_FIELDS) {
    const v = a[key];
    if (v === null || v === undefined || v === '') continue;
    if (key === 'slug') push(key, label, String(v).replace(/[-_]+/g, ' '));
    else if (key === 'image_path') push(key, label, urlWords(v));
    else push(key, label, typeof v === 'string' ? v : JSON.stringify(v));
  }
  (Array.isArray(sources) ? sources : []).forEach((s, i) => {
    if (!s) return;
    const id = s.id ?? i;
    push(`source:${id}:title`, 'Source title', s.title);
    if (s.url) push(`source:${id}:url`, 'Source address', urlWords(s.url));
    push(`source:${id}:note`, 'Source note', s.note);
  });
  (Array.isArray(revisions) ? revisions : []).forEach((r, i) => {
    if (!r) return;
    const id = r.id ?? i;
    push(`revision:${id}:note`, 'Correction or update note', r.note ?? r.text ?? r.body);
  });
  return { fields };
}

/** Accept a surface as { fields }, an array of fields, or a plain { key: text } object. */
export function toFields(surface) {
  if (!surface) return [];
  const list = Array.isArray(surface) ? surface : Array.isArray(surface.fields) ? surface.fields : null;
  if (list) {
    return list
      .filter((f) => f && f.text !== undefined && f.text !== null)
      .map((f) => ({ key: String(f.key ?? 'text'), label: f.label ?? LABELS[f.key] ?? String(f.key ?? 'text'), text: normalise(f.text) }))
      .filter((f) => f.text);
  }
  if (typeof surface === 'object') {
    return Object.entries(surface)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([key, v]) => ({ key, label: LABELS[key] ?? key, text: normalise(typeof v === 'string' ? v : JSON.stringify(v)) }))
      .filter((f) => f.text);
  }
  return [{ key: 'text', label: 'Text', text: normalise(surface) }];
}

/** A stable hash of the surface (sorted by field key), so a caller can tell whether anything public changed. */
export function surfaceHash(surface) {
  const fields = toFields(surface)
    .map((f) => `${f.key}\u001f${f.text}`)
    .sort();
  return sha256(fields.join('\u001e')).slice(0, 16);
}
