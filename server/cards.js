// การ์ดงาน API: work cards with a due date and pictures.
import { extname } from 'node:path';
import { db } from './db.js';
import { removeFile, saveFile, sendStored, utf8Name } from './files.js';
import { isDate } from './util.js';

const fail = (res, status, message) => res.status(status).json({ error: message });
const STATUSES = ['doing', 'done'];
const PRIORITIES = ['high', 'mid', 'low'];
export const MAX_IMAGES = 12;

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i;
const isImage = (f) => (f.mimetype || '').startsWith('image/') || IMAGE_EXT.test(utf8Name(f));
const imageMime = (f, name) =>
  f.mimetype && f.mimetype.startsWith('image/') ? f.mimetype : `image/${extname(name).slice(1).toLowerCase().replace('jpg', 'jpeg')}`;

const imageOut = (i) => ({
  id: i.id,
  file_name: i.file_name,
  url: `/api/card-images/${i.id}/file`,
  // browsers cannot show HEIC; those open as a file instead
  image: !/hei[cf]/.test(i.mime),
});

function withImages(rows) {
  if (!rows.length) return [];
  const ids = rows.map((c) => c.id);
  const byCard = new Map();
  for (const i of db.prepare(`SELECT * FROM card_images WHERE card_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids)) {
    (byCard.get(i.card_id) || byCard.set(i.card_id, []).get(i.card_id)).push(imageOut(i));
  }
  return rows.map((c) => ({ ...c, tags: JSON.parse(c.tags || '[]'), images: byCard.get(c.id) || [] }));
}

export const oneCard = (id) => withImages(db.prepare('SELECT * FROM cards WHERE id = ?').all(id))[0] || null;
export const listCards = () => withImages(db.prepare('SELECT * FROM cards ORDER BY work_date DESC, id DESC').all());

export function cardIn(body, partial = false) {
  const out = {};
  if (!partial || 'title' in body) {
    const t = String(body.title ?? '').trim();
    if (!t) throw new Error('กรุณาใส่หัวข้องาน');
    out.title = t.slice(0, 200);
  }
  if (!partial || 'detail' in body) out.detail = String(body.detail ?? '').slice(0, 5000);
  if (!partial || 'work_date' in body) {
    const d = String(body.work_date ?? '');
    if (!isDate(d)) throw new Error('วันที่ไม่ถูกต้อง');
    out.work_date = d;
  }
  if (!partial || 'due_date' in body) {
    const d = String(body.due_date ?? '');
    if (d && !isDate(d)) throw new Error('วันครบกำหนดไม่ถูกต้อง');
    out.due_date = d;
  }
  if (!partial || 'status' in body) {
    out.status = STATUSES.includes(body.status) ? body.status : 'doing';
  }
  if (!partial || 'priority' in body) {
    out.priority = PRIORITIES.includes(body.priority) ? body.priority : 'mid';
  }
  if (!partial || 'minutes' in body) {
    const m = Math.round(Number(body.minutes) || 0);
    out.minutes = Math.max(0, Math.min(m, 100000));
  }
  if (!partial || 'tags' in body) {
    const tags = Array.isArray(body.tags) ? body.tags : [];
    out.tags = JSON.stringify([...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12));
  }
  return out;
}

export function createCard(body) {
  const c = cardIn(body);
  const r = db
    .prepare('INSERT INTO cards (title, detail, work_date, due_date, status, priority, minutes, tags) VALUES (?,?,?,?,?,?,?,?)')
    .run(c.title, c.detail, c.work_date, c.due_date, c.status, c.priority, c.minutes, c.tags);
  return oneCard(Number(r.lastInsertRowid));
}

/** Pictures for a card; throws when none of the files is a picture or the card would hold too many. */
export function addCardImages(id, files) {
  const pics = files.filter(isImage);
  if (!pics.length) throw new Error('แนบได้เฉพาะรูปภาพ (.jpg .png .webp .gif .heic)');
  const have = db.prepare('SELECT COUNT(*) AS n FROM card_images WHERE card_id = ?').get(id).n;
  if (have + pics.length > MAX_IMAGES) throw new Error(`การ์ดหนึ่งใบแนบรูปได้ไม่เกิน ${MAX_IMAGES} รูป (มีอยู่แล้ว ${have} รูป)`);
  const ins = db.prepare('INSERT INTO card_images (card_id, file_name, file_path, mime) VALUES (?,?,?,?)');
  for (const f of pics) {
    const name = utf8Name(f);
    ins.run(id, name, saveFile('cards', f.buffer, name), imageMime(f, name));
  }
}

export function deleteCard(id) {
  const files = db.prepare('SELECT file_path FROM card_images WHERE card_id = ?').all(id);
  const r = db.prepare('DELETE FROM cards WHERE id = ?').run(id);
  if (r.changes) for (const f of files) removeFile(f.file_path);
  return r.changes > 0;
}

export function cardRoutes(app, upload) {
  app.get('/api/cards', (req, res) => res.json(listCards()));

  app.post('/api/cards', (req, res) => {
    try {
      res.status(201).json(createCard(req.body));
    } catch (e) {
      fail(res, 400, e.message);
    }
  });

  app.patch('/api/cards/:id', (req, res) => {
    try {
      const c = cardIn(req.body, true);
      const keys = Object.keys(c);
      if (!keys.length) return fail(res, 400, 'ไม่มีข้อมูลให้แก้ไข');
      const sql = `UPDATE cards SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`;
      const r = db.prepare(sql).run(...keys.map((k) => c[k]), Number(req.params.id));
      if (!r.changes) return fail(res, 404, 'ไม่พบการ์ดนี้');
      res.json(oneCard(Number(req.params.id)));
    } catch (e) {
      fail(res, 400, e.message);
    }
  });

  app.delete('/api/cards/:id', (req, res) => {
    if (!deleteCard(Number(req.params.id))) return fail(res, 404, 'ไม่พบการ์ดนี้');
    res.status(204).end();
  });

  app.post('/api/cards/:id/images', upload.array('files', MAX_IMAGES), (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM cards WHERE id = ?').get(id)) return fail(res, 404, 'ไม่พบการ์ดนี้');
    try {
      addCardImages(id, req.files || []);
    } catch (e) {
      return fail(res, 400, e.message);
    }
    res.status(201).json(oneCard(id));
  });

  app.get('/api/card-images/:id/file', (req, res) => {
    const i = db.prepare('SELECT * FROM card_images WHERE id = ?').get(Number(req.params.id));
    if (!i) return fail(res, 404, 'ไม่พบรูปนี้');
    sendStored(res, i.file_path, i.mime || 'application/octet-stream', `picture${extname(i.file_path)}`, i.file_name);
  });

  app.delete('/api/card-images/:id', (req, res) => {
    const i = db.prepare('SELECT * FROM card_images WHERE id = ?').get(Number(req.params.id));
    if (!i) return fail(res, 404, 'ไม่พบรูปนี้');
    db.prepare('DELETE FROM card_images WHERE id = ?').run(i.id);
    removeFile(i.file_path);
    res.json(oneCard(i.card_id));
  });
}
