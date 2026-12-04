// การ์ดงาน: due date and pictures (made-up cards only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const files = mkdtempSync(join(tmpdir(), 'yok-cards-'));
process.env.YOK_DB = ':memory:';
process.env.YOK_FILES = files;
const { createCard, cardIn, addCardImages, deleteCard, oneCard, listCards, MAX_IMAGES } = await import('../cards.js');

const pic = (name, mimetype = 'image/png') => ({ originalname: Buffer.from(name, 'utf8').toString('latin1'), buffer: Buffer.from('fake'), mimetype });
const stored = () => (existsSync(join(files, 'cards')) ? readdirSync(join(files, 'cards')) : []);

test.after(() => rmSync(files, { recursive: true, force: true }));

test('a card keeps an optional due date', () => {
  const a = createCard({ title: 'นับสต๊อกทดสอบ', work_date: '2026-12-01', due_date: '2026-12-05' });
  assert.equal(a.due_date, '2026-12-05');
  assert.deepEqual(a.images, []);
  const b = createCard({ title: 'ไม่มีกำหนด', work_date: '2026-12-01' });
  assert.equal(b.due_date, '');
  assert.throws(() => cardIn({ title: 'x', work_date: '2026-12-01', due_date: '5/12' }), /วันครบกำหนด/);
  assert.deepEqual(cardIn({ due_date: '' }, true), { due_date: '' }, 'clearing the due date');
});

test('pictures attach to a card, keep Thai names, and go with it when deleted', () => {
  const c = createCard({ title: 'มีรูป', work_date: '2026-12-02' });
  addCardImages(c.id, [pic('รูปหน้าร้าน.jpg', 'image/jpeg'), pic('ไฟล์.pdf', 'application/pdf'), pic('จอ.png')]);
  const got = oneCard(c.id);
  assert.deepEqual(got.images.map((i) => i.file_name), ['รูปหน้าร้าน.jpg', 'จอ.png'], 'the PDF is left out');
  assert.match(got.images[0].url, /^\/api\/card-images\/\d+\/file$/);
  assert.equal(stored().length, 2);
  assert.equal(listCards().find((x) => x.id === c.id).images.length, 2);

  assert.throws(() => addCardImages(c.id, [pic('a.txt', 'text/plain')]), /เฉพาะรูปภาพ/);
  assert.throws(() => addCardImages(c.id, Array.from({ length: MAX_IMAGES - 1 }, (_, i) => pic(`${i}.png`))), /ไม่เกิน/);

  assert.equal(deleteCard(c.id), true);
  assert.equal(oneCard(c.id), null);
  assert.equal(stored().length, 0, 'files removed from disk');
});
