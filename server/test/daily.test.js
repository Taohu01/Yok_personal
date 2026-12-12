// สรุปงานรายวัน: one day gathered from cards, sales and tracking (made-up data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'yok-daily-'));
process.env.YOK_DB = ':memory:';
process.env.YOK_FILES = join(dir, 'files');
const { db } = await import('../db.js');
const { createCard } = await import('../cards.js');
const { createSale, todayISO } = await import('../sales.js');
const { saveInvoices, ship } = await import('../tracking.js');
const { daySummary, saveNote, getNote, listNotes, noteStatus } = await import('../daily.js');

test.after(() => rmSync(dir, { recursive: true, force: true }));

test('a day brings together cards, sales and send-outs', () => {
  const day = '2026-12-08';
  createCard({ title: 'นับสต๊อกทดสอบ', work_date: day, status: 'done', minutes: 45 });
  createCard({ title: 'โทรหาลูกค้าทดสอบ', work_date: day, minutes: 15 });
  createCard({ title: 'งานค้างเก่า', work_date: '2026-12-01', due_date: '2026-12-05' });
  createCard({ title: 'ของวันอื่น', work_date: '2026-12-09' });

  createSale({ receiptNo: 'RCTEST9001', date: day, buyer: 'คุณทดสอบ', items: [{ name: 'TEST PHONE', qty: 1, price: 1000, amount: 1000 }], net: 1000 });

  const inv = (invNo) => ({ invNo, invDate: day, invTime: '09:00:00', customerNo: 'B09', customerName: 'สาขาทดสอบ', salesman: '', refNo: '', issuer: '', items: [{ line: 1, sku: 'S1', description: 'TEST', qty: 2, unit: 'ชิ้น', imei: '' }] });
  saveInvoices([inv('INV-D1')], 'x.pdf');
  const id = ship({ customer_no: 'B09', customer_name: 'สาขาทดสอบ', trackings: '800000000777' });
  db.prepare('UPDATE track_shipments SET created_at = ? WHERE id = ?').run(`${day} 15:00:00`, id);
  db.prepare('UPDATE track_invoices SET created_at = ?').run(`${day} 08:00:00`);

  const s = daySummary(day);
  assert.deepEqual(s.cards.worked.map((c) => c.title).sort(), ['นับสต๊อกทดสอบ', 'โทรหาลูกค้าทดสอบ'].sort());
  assert.equal(s.cards.done, 1);
  assert.equal(s.cards.minutes, 60);
  assert.deepEqual(s.cards.open.map((c) => c.title), ['งานค้างเก่า']);
  assert.deepEqual(s.cards.due.map((c) => c.title), ['งานค้างเก่า']);
  assert.equal(s.sales.totals.bills, 1);
  assert.equal(s.sales.totals.net, 1000);
  assert.equal(s.tracking.invoicesIn, 1);
  assert.equal(s.tracking.sent.length, 1);
  assert.deepEqual(s.tracking.sent[0].parcels, ['800000000777']);
  assert.equal(s.isToday, day === todayISO());

  const empty = daySummary('2026-12-02');
  assert.equal(empty.cards.worked.length + empty.sales.bills.length + empty.tracking.sent.length, 0);
});

test('the journal: one entry a day, typed by hand; missed days are noticed', () => {
  assert.deepEqual(noteStatus('2026-12-10'), { today: '2026-12-10', written: false, dayOff: true, missed: [] }, 'nothing written yet: nothing counts as missed');

  saveNote('2026-12-07', 'วันแรก\r\nนับสต๊อกทดสอบ  \n\n');
  assert.equal(getNote('2026-12-07').body, 'วันแรก\nนับสต๊อกทดสอบ', 'line breaks kept, trailing space dropped');
  saveNote('2026-12-09', 'ส่งของ 100% ให้สาขาทดสอบ');
  saveNote('2026-12-09', 'ส่งของ 100% ให้สาขาทดสอบ (แก้แล้ว)');
  assert.equal(listNotes().length, 2, 'saving again updates the same day');

  assert.deepEqual(noteStatus('2026-12-10'), { today: '2026-12-10', written: false, dayOff: true, missed: ['2026-12-08'] });
  saveNote('2026-12-10', 'วันนี้');
  assert.equal(noteStatus('2026-12-10').written, true);

  assert.deepEqual(listNotes({ q: '100%' }).map((n) => n.date), ['2026-12-09'], '% is searched as text');
  assert.deepEqual(listNotes().map((n) => n.date), ['2026-12-10', '2026-12-09', '2026-12-07']);

  assert.equal(saveNote('2026-12-10', '   '), null, 'emptying removes the entry');
  assert.equal(noteStatus('2026-12-10').written, false);
  assert.throws(() => saveNote('10/12/2569', 'x'), /วันที่/);
});

test('Thursday is the weekly day off: never missed, no reminder', () => {
  // 2026-12-07 is written (previous test). 2026-12-11 is a Friday, 2026-12-10 a Thursday.
  const s = noteStatus('2026-12-11');
  assert.equal(s.dayOff, false);
  assert.ok(!s.missed.includes('2026-12-10'), 'the Thursday before is not missed');
  assert.ok(s.missed.includes('2026-12-08'), 'a Tuesday still is');
  assert.equal(noteStatus('2026-12-10').dayOff, true);
});

test('a later day shows tracking numbers added to an older round, invoices still waiting, and purchases', async () => {
  const { addParcels } = await import('../tracking.js');
  const day = '2026-12-10';
  const inv = (invNo, customerNo) => ({ invNo, invDate: day, invTime: '09:00:00', customerNo, customerName: `สาขา ${customerNo}`, salesman: '', refNo: '', issuer: '', items: [{ line: 1, sku: 'S1', description: 'TEST', qty: 1, unit: 'ชิ้น', imei: '' }] });
  saveInvoices([inv('INV-W1', 'W01')], 'w.pdf');
  const id = ship({ customer_no: 'W01', customer_name: 'สาขา W01', trackings: '800000000881' });
  db.prepare('UPDATE track_shipments SET created_at = ? WHERE id = ?').run('2026-12-09 15:00:00', id);
  db.prepare('UPDATE track_parcels SET created_at = ? WHERE shipment_id = ?').run('2026-12-09 15:00:00', id);
  addParcels(id, '800000000882');
  db.prepare("UPDATE track_parcels SET created_at = ? WHERE tracking = '800000000882'").run(`${day} 11:00:00`);
  saveInvoices([inv('INV-W2', 'W02'), inv('INV-W3', 'W02')], 'w2.pdf');
  db.prepare("UPDATE track_invoices SET created_at = ? WHERE inv_no IN ('INV-W2','INV-W3')").run(`${day} 17:00:00`);
  const b = db.prepare("INSERT INTO branches (name) VALUES ('สาขาสมมติ')").run().lastInsertRowid;
  db.prepare("INSERT INTO po_lines (order_date, branch_id, product, qty, supplier) VALUES (?, ?, 'TEST PHONE 8/256', 3, 'ซัพ ก')").run(day, b);

  const s = daySummary(day);
  assert.deepEqual(s.tracking.sent.map((x) => x.id), [id]);
  assert.deepEqual(s.tracking.waiting.map((x) => ({ ...x })), [{ customer_name: 'สาขา W02', invoices: 2 }]);
  assert.deepEqual(s.purchases.map((x) => ({ ...x })), [{ product: 'TEST PHONE 8/256', qty: 3, supplier: 'ซัพ ก', branch: 'สาขาสมมติ' }]);
});
