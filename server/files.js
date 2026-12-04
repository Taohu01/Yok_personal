// Uploaded files (receipts, slips, card pictures) live under data/files, which is not in git.
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { filesDir } from './db.js';

/** multer gives latin1-decoded names; restore UTF-8 so Thai file names survive. */
export const utf8Name = (f) => Buffer.from(f.originalname, 'latin1').toString('utf8');

export function saveFile(kind, buf, originalName) {
  const dir = join(filesDir, kind);
  mkdirSync(dir, { recursive: true });
  const ext = (extname(originalName) || '.bin').toLowerCase().replace(/[^.a-z0-9]/g, '');
  const name = `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`;
  writeFileSync(join(dir, name), buf);
  return `${kind}/${name}`;
}

/** A stored upload, or a clear 404 when it has been removed from disk. */
export function sendStored(res, rel, type, asciiName, name) {
  const full = resolve(filesDir, rel);
  if (!full.startsWith(resolve(filesDir)) || !existsSync(full)) {
    return res.status(404).json({ error: 'ไม่พบไฟล์นี้ในเครื่องแล้ว (อาจถูกลบหรือย้ายออกจากโฟลเดอร์ data/files)' });
  }
  res.setHeader('Content-Disposition', `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.type(type).sendFile(full);
}

export function removeFile(rel) {
  if (!rel) return;
  const full = resolve(filesDir, rel);
  if (full.startsWith(resolve(filesDir)) && existsSync(full)) rmSync(full, { force: true });
}
