/** Minimal auto-escaping HTML templates. Interpolated values are escaped unless they are Safe. */
export class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const raw = (s) => new Safe(String(s ?? ''));

function render(v) {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function html(strings, ...vals) {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < vals.length) out += render(vals[i]);
  }
  return new Safe(out);
}

/** Serialise data for a <script type="application/ld+json"> block. */
export function jsonLd(obj) {
  return raw(JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026'));
}

/** A sitemap from [path, last modified] pairs. The date is left out when there is none. */
export function sitemapXml(origin, entries) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map(([p, mod]) => `  <url><loc>${esc(origin + p)}</loc>${mod ? `<lastmod>${esc(mod)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
}
