import { esc } from './html.js';

/**
 * A deliberately small, safe text format for article bodies.
 * Supports paragraphs, "- " lists, "> " quotes, **bold**, *italic* and [text](https://url).
 * Everything is escaped first, so no raw HTML can reach the page.
 */
function inline(text) {
  let s = esc(text);
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g, (_m, label, href) => {
    const external = /^https?:/.test(href);
    return `<a href="${href}"${external ? ' rel="noopener"' : ''}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return s;
}

export function renderText(src) {
  const blocks = String(src || '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocks
    .map((block) => {
      const lines = block.split('\n');
      if (lines.every((l) => /^- /.test(l))) {
        return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
      }
      if (lines.every((l) => /^> ?/.test(l))) {
        return `<blockquote><p>${inline(lines.map((l) => l.replace(/^> ?/, '')).join(' '))}</p></blockquote>`;
      }
      return `<p>${inline(lines.join(' '))}</p>`;
    })
    .join('\n');
}

/** Plain text with formatting marks removed, for metadata, feeds and social drafts. */
export function plainText(src) {
  return String(src || '')
    .replace(/\r\n/g, '\n')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/^[->] ?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sentences(src) {
  const text = plainText(src);
  if (!text) return [];
  // Avoid splitting on common abbreviations and citations such as "v.", "s.", "Sdn. Bhd.", "No."
  const protectedText = text.replace(/\b(v|vs|s|ss|No|Sdn|Bhd|Dr|Mr|Mrs|Ms|Tan Sri|Dato|para|reg|cl|e\.g|i\.e)\./gi, '$1\u0000');
  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z"'“(\[])/)
    .map((s) => s.replace(/\u0000/g, '.').trim())
    .filter(Boolean);
}

/** Whole sentences up to a character budget. Never cuts mid-sentence unless the first sentence alone is too long. */
export function fitSentences(src, maxChars) {
  const list = sentences(src);
  let out = '';
  for (const s of list) {
    if (!out) {
      out = s;
      continue;
    }
    if ((out + ' ' + s).length > maxChars) break;
    out += ' ' + s;
  }
  if (out.length > maxChars) {
    const cut = out.slice(0, maxChars - 1);
    out = cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).replace(/[,;:]$/, '') + '…';
  }
  return out;
}
