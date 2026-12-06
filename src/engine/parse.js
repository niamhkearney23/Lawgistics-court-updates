/**
 * A small, safe feed parser and HTML stripper (A8). No dependency, no regular expression that can run away
 * on a large or broken page: elements are found with indexOf.
 *
 *  - parseFeed(xml, { limit }) reads RSS 2.0 <item> and Atom <entry>: title, link, date and description.
 *    CDATA is kept as written, the XML entities and numeric entities are decoded, then the title and the
 *    description are HTML-decoded and stripped of tags. The Atom link is read from <link rel="alternate"
 *    href="...">, never from the element text.
 *  - htmlToText(html) drops comments, script, style, nav, noscript, template, svg and head, turns block
 *    tags into line breaks, strips every other tag, decodes every named and numeric entity it knows, and
 *    normalises the result the way the gate does.
 */
import { normalise, decodeEntities } from '../gate/normalise.js';

/* ---------- entities ---------- */

// HTML 4 Latin-1 names, in code point order from 160 to 255.
const LATIN1 =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig ' +
  'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml';
const ENTITIES = Object.create(null);
LATIN1.split(' ').forEach((name, i) => {
  ENTITIES[name] = String.fromCodePoint(160 + i);
});
Object.assign(ENTITIES, {
  quot: '"', amp: '&', apos: "'", lt: '<', gt: '>',
  OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ', fnof: 'ƒ', circ: 'ˆ', tilde: '˜',
  ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '‌', zwj: '‍', lrm: '‎', rlm: '‏',
  ndash: '\u2013', mdash: '\u2014', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  dagger: '†', Dagger: '‡', bull: '•', hellip: '…', permil: '‰', prime: '′', Prime: '″',
  lsaquo: '‹', rsaquo: '›', oline: '‾', euro: '€', trade: '™', larr: '←', rarr: '→', minus: '−',
  hyphen: '‐', dash: '‐', nbhy: '‑', NonBreakingSpace: ' ', ThinSpace: ' ', hairsp: ' ', numsp: ' ',
  puncsp: ' ', MediumSpace: ' ', NewLine: '\n', Tab: '\t', colon: ':', comma: ',', period: '.', excl: '!', quest: '?',
  lpar: '(', rpar: ')', lsqb: '[', rsqb: ']', lbrack: '[', rbrack: ']', sol: '/', bsol: '\\', semi: ';', num: '#', percnt: '%',
  dollar: '$', ast: '*', plus: '+', equals: '=', commat: '@', lowbar: '_', grave: '`', verbar: '|', vert: '|', lcub: '{', rcub: '}',
});

/** Decode HTML named and numeric entities (up to three layers, for double-encoded text). */
export function decodeHtml(input) {
  let s = String(input ?? '');
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(/&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/g, (whole, body) => {
      if (body[0] === '#') {
        const n = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return '';
        return String.fromCodePoint(n);
      }
      return ENTITIES[body] ?? whole;
    });
    if (s === before) break;
  }
  // Anything the table does not know goes through the gate's own decoder too.
  return decodeEntities(s);
}

/** The five XML entities and numeric entities, once (XML is not double-decoded here; HTML decoding follows). */
export function decodeXml(input) {
  return String(input ?? '').replace(/&(#\d{1,7}|#x[0-9a-fA-F]{1,6}|amp|lt|gt|quot|apos);/g, (whole, body) => {
    if (body[0] === '#') {
      const n = body[1] === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return '';
      return String.fromCodePoint(n);
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[body];
  });
}

/** The text of an XML element body: CDATA sections kept verbatim, everything else XML-decoded. */
export function xmlText(inner) {
  const s = String(inner ?? '');
  let out = '';
  let i = 0;
  for (;;) {
    const start = s.indexOf('<![CDATA[', i);
    if (start < 0) {
      out += decodeXml(s.slice(i));
      break;
    }
    out += decodeXml(s.slice(i, start));
    const end = s.indexOf(']]>', start + 9);
    if (end < 0) {
      out += s.slice(start + 9);
      break;
    }
    out += s.slice(start + 9, end);
    i = end + 3;
  }
  return out;
}

/* ---------- HTML to text ---------- */

const DROP = ['script', 'style', 'nav', 'noscript', 'template', 'svg', 'head', 'iframe', 'object'];
const BLOCK = new Set(['p', 'div', 'br', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'section', 'article', 'blockquote', 'pre', 'ul', 'ol', 'dl', 'dd', 'dt', 'header', 'footer', 'main', 'aside', 'hr', 'title', 'caption', 'figure', 'figcaption', 'address', 'center']);
const CELL = new Set(['td', 'th']);

/** Remove <tag ...> ... </tag> blocks of the dropped kinds, and comments. A block left open is dropped to the end. */
function dropBlocks(html) {
  let s = String(html ?? '');
  // Comments first, so a commented-out tag cannot open a block.
  let out = '';
  let i = 0;
  for (;;) {
    const a = s.indexOf('<!--', i);
    if (a < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, a);
    const b = s.indexOf('-->', a + 4);
    if (b < 0) break;
    i = b + 3;
  }
  s = out;
  for (const tag of DROP) {
    const lower = s.toLowerCase();
    if (!lower.includes(`<${tag}`)) continue;
    let res = '';
    let pos = 0;
    for (;;) {
      let a = lower.indexOf(`<${tag}`, pos);
      while (a >= 0 && /[a-z0-9-]/.test(lower[a + tag.length + 1] ?? '')) a = lower.indexOf(`<${tag}`, a + 1);
      if (a < 0) {
        res += s.slice(pos);
        break;
      }
      res += s.slice(pos, a);
      const close = lower.indexOf(`</${tag}`, a);
      if (close < 0) break;
      const gt = lower.indexOf('>', close);
      pos = gt < 0 ? s.length : gt + 1;
    }
    s = res;
  }
  return s;
}

/** Plain text from HTML, decoded and normalised. */
export function htmlToText(html) {
  const s = dropBlocks(html);
  let out = '';
  let i = 0;
  for (;;) {
    const lt = s.indexOf('<', i);
    if (lt < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, lt);
    const gt = s.indexOf('>', lt + 1);
    if (gt < 0) {
      // A stray "<" with no end: keep it as text.
      out += s.slice(lt);
      break;
    }
    const m = /^<\/?\s*([a-zA-Z][a-zA-Z0-9]*)/.exec(s.slice(lt, Math.min(gt + 1, lt + 40)));
    if (m) {
      const name = m[1].toLowerCase();
      if (BLOCK.has(name)) out += '\n';
      else if (CELL.has(name)) out += ' ';
    } else if (!/^<[!?/]/.test(s.slice(lt, lt + 2))) {
      // "<" followed by something that is not a tag ("a < b"): keep it as text.
      out += s.slice(lt, gt + 1);
    }
    i = gt + 1;
  }
  return normalise(decodeHtml(out));
}

/* ---------- feeds ---------- */

/** Every <tag ...>inner</tag> (or <tag .../>) in order, found with indexOf. Namespaced tags must be named in full. */
export function elements(xml, tag, limit = Infinity) {
  const s = String(xml ?? '');
  const lower = s.toLowerCase();
  const open = `<${tag.toLowerCase()}`;
  const close = `</${tag.toLowerCase()}`;
  const out = [];
  let i = 0;
  while (out.length < limit) {
    const a = lower.indexOf(open, i);
    if (a < 0) break;
    const next = lower[a + open.length] ?? '';
    if (!/[\s>/]/.test(next)) {
      i = a + open.length;
      continue;
    }
    const gt = lower.indexOf('>', a);
    if (gt < 0) break;
    if (s[gt - 1] === '/') {
      out.push({ attrs: s.slice(a + open.length, gt - 1), inner: '' });
      i = gt + 1;
      continue;
    }
    const end = lower.indexOf(close, gt);
    if (end < 0) break;
    out.push({ attrs: s.slice(a + open.length, gt), inner: s.slice(gt + 1, end) });
    const egt = lower.indexOf('>', end);
    i = egt < 0 ? s.length : egt + 1;
  }
  return out;
}

/** The attributes of a tag as an object (names in lower case, values XML-decoded). */
export function attributes(attrs) {
  const out = Object.create(null);
  for (const m of String(attrs ?? '').matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    out[m[1].toLowerCase()] = decodeXml(m[2] ?? m[3] ?? '');
  }
  return out;
}

const first = (inner, ...tags) => {
  for (const t of tags) {
    const e = elements(inner, t, 1)[0];
    if (e) return e;
  }
  return null;
};

function isoDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const t = Date.parse(s);
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
}

/** Text of a title or description: XML-decoded, then HTML-decoded and stripped, on one line. */
const fieldText = (e) => (e ? htmlToText(xmlText(e.inner)).replace(/\s*\n\s*/g, ' ').trim() : '');

/**
 * Items of an RSS 2.0 or Atom feed, at most `limit` (default 50).
 * Each is { title, link, date, description }, with link as written (it is checked before any fetch).
 */
export function parseFeed(xml, { limit = 50 } = {}) {
  const s = String(xml ?? '');
  const items = [];
  const rss = elements(s, 'item', limit);
  for (const it of rss) {
    const linkEl = first(it.inner, 'link');
    let link = linkEl ? xmlText(linkEl.inner).trim() : '';
    if (!link) {
      const guid = first(it.inner, 'guid');
      if (guid && String(attributes(guid.attrs).ispermalink ?? 'true').toLowerCase() !== 'false') link = xmlText(guid.inner).trim();
    }
    items.push({
      title: fieldText(first(it.inner, 'title')),
      link,
      date: isoDate(xmlText(first(it.inner, 'pubDate', 'dc:date', 'updated')?.inner ?? '')),
      description: fieldText(first(it.inner, 'description', 'content:encoded', 'summary')),
    });
  }
  if (items.length < limit) {
    for (const en of elements(s, 'entry', limit - items.length)) {
      let link = '';
      for (const l of elements(en.inner, 'link')) {
        const a = attributes(l.attrs);
        const rel = String(a.rel ?? 'alternate').toLowerCase();
        if (rel === 'alternate' && a.href) {
          link = a.href.trim();
          break;
        }
      }
      items.push({
        title: fieldText(first(en.inner, 'title')),
        link,
        date: isoDate(xmlText(first(en.inner, 'updated', 'published')?.inner ?? '')),
        description: fieldText(first(en.inner, 'summary', 'content')),
      });
    }
  }
  return items.slice(0, limit);
}
