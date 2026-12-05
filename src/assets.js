import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_DIR } from './http.js';

/**
 * A short content hash of the stylesheet. The page links to site.css?v=<hash>, so the file can be cached for a year
 * and a changed stylesheet still reaches readers at once (a new hash is a new address).
 */
export const CSS_V = (() => {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(path.join(PUBLIC_DIR, 'css', 'site.css'))).digest('hex').slice(0, 10);
  } catch {
    return '';
  }
})();

/** Uploaded photographs get a random name each time, so a given address never changes content. */
export const UPLOAD_NAME = /^\d+-[0-9a-f]{12}\.(jpg|png|webp)$/;
