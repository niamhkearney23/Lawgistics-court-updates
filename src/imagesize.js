import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

/** Width and height from a JPEG, PNG or WebP header. Returns null for anything it cannot read. */
export function readImageSize(buf) {
  if (!buf || buf.length < 24) return null;
  // PNG: IHDR is the first chunk.
  if (buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  // WebP: RIFF....WEBP then VP8 / VP8L / VP8X.
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8 ' && buf.length >= 30) return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L' && buf.length >= 25) {
      const b = buf.readUInt32LE(21);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X' && buf.length >= 30) return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    return null;
  }
  // JPEG: walk the markers to the first start-of-frame.
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

const cache = new Map();

/** Dimensions of an uploaded photograph, by its public /media/ path. Read once from disk, then remembered. */
export function mediaSize(publicPath) {
  if (!publicPath || !publicPath.startsWith('/media/')) return null;
  const file = path.normalize(path.join(config.dataDir, 'uploads', publicPath.slice('/media/'.length)));
  if (!file.startsWith(path.join(config.dataDir, 'uploads') + path.sep)) return null;
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return null;
  }
  const key = `${file}|${stat.size}|${stat.mtimeMs}`;
  if (cache.has(key)) return cache.get(key);
  let size = null;
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(Math.min(stat.size, 256 * 1024));
      fs.readSync(fd, buf, 0, buf.length, 0);
      size = readImageSize(buf);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    size = null;
  }
  if (size && !(size.width > 0 && size.height > 0)) size = null;
  cache.set(key, size);
  return size;
}
