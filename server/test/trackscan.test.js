// ติดตามสินค้า: tracking numbers from a courier sheet (OCR text or spreadsheet).
// The text below copies how tesseract prints such a table, misreads included; names and numbers are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'yok-scan-'));
process.env.YOK_DB = ':memory:';
process.env.YOK_FILES = join(dir, 'files');
const { rowsFromText, rowsFromGrid, normName, similarity } = await import('../parse/trackSheet.js');
const { saveInvoices, view } = await import('../tracking.js');
const { plan, apply } = await import('../trackScan.js');

test.after(() => rmSync(dir, { recursive: true, force: true }));

const OCR = `
สาขา                    จำนวน            เลขพัสดุ                ขนส่ง          วันที่ส่ง          ค่าส่ง
ทุ่งทอง                             1                800000000101                  1&T                 03/12/2569                     25
ลําธาร                             1                800000000102                  1&T                 03/12/2569                     73
ภูผา ตลาดเก่า                      1                800000000103                  1&T                 03/12/2569                    223
ภูผา ตลาดเก่า                      1                8OOOOOOOO104                  1&T                 03/12/2569                    223
ท่าคินแดง                         1                800000000105                  1&T                 03/12/2569                    203
hide                             1                800000000106                  1&T                 03/12/2569                     35
ภูผา ตลาดเก่า                      1                800000000103                  1&T                 03/12/2569                    223
`;

test('reads rows off OCR text: name, qty, number, carrier, date, amount', () => {
  const rows = rowsFromText(OCR);
  assert.equal(rows.length, 6, 'header skipped, repeated number counted once');
  assert.deepEqual(rows[0], { name: 'ทุ่งทอง', qty: 1, tracking: '800000000101', carrier: 'J&T', date: '03/12/2569', amount: '25' });
  assert.equal(rows[2].name, 'ภูผา ตลาดเก่า');
  assert.equal(rows[3].tracking, '800000000104', 'letter O read for zero is fixed');
  // single spaces between columns still work
  assert.deepEqual(rowsFromText('ภูผา ท่าเรือ 2 800000000201 J&T 03/12/2569 55').map((r) => [r.name, r.qty, r.tracking]), [['ภูผา ท่าเรือ', 2, '800000000201']]);
});

test('reads rows off a spreadsheet', () => {
  const rows = rowsFromGrid([
    ['สาขา', 'จำนวน', 'เลขพัสดุ', 'ขนส่ง', 'วันที่ส่ง', 'ค่าส่ง'],
    ['หนองบัว', 1, '800000000301', 'J&T', '03/12/2569', 23],
    ['', '', '', '', '', ''],
  ]);
  assert.deepEqual(rows.map((r) => [r.name, r.tracking, r.amount]), [['หนองบัว', '800000000301', '23']]);
});

test('names compare the way OCR gets them wrong', () => {
  assert.equal(normName('ลําธาร'), normName('ลำธาร'), 'nikhahit + sara aa = sara am');
  assert.equal(normName('ภูผา  ตลาดเก่า'), normName('ภูผาตลาดเก่า'));
  assert.ok(similarity('ท่าคินแดง', 'ท่าดินแดง') >= 0.6, 'one wrong letter still matches');
  assert.ok(similarity('ภูผา ตลาดเก่า', 'ภูผา ท่าเรือ') < similarity('ภูผา ตลาดเก่า', 'ภูผา ตลาดเก่า'));
  assert.ok(similarity('hide', 'บ้านใหม่') < 0.6);
});

const inv = (invNo, customerNo, customerName) => ({
  invNo, invDate: '2026-12-03', invTime: '10:00:00', customerNo, customerName, salesman: 'ทดสอบ', refNo: `REF-${invNo}`, issuer: 'ร้านทดสอบ',
  items: [{ line: 1, sku: 'SKU1', description: 'TEST PHONE', qty: 1, unit: 'เครื่อง', imei: '' }],
});

test('scan suggests the branch, saves one send-out per branch, and remembers names picked by hand', () => {
  saveInvoices([inv('S-1', 'C01', 'ทุ่งทอง'), inv('S-2', 'C02', 'ลำธาร'), inv('S-3', 'C03', 'ภูผา ตลาดเก่า'), inv('S-4', 'C04', 'ท่าดินแดง'), inv('S-5', 'C05', 'บ้านใหม่')], 'x.pdf');
  const p = plan(rowsFromText(OCR));
  const by = (n) => p.rows.find((r) => r.tracking === n);
  assert.equal(by('800000000101').target, 'p:no:C01');
  assert.equal(by('800000000102').target, 'p:no:C02', 'ลําธาร matches ลำธาร');
  assert.equal(by('800000000103').target, 'p:no:C03');
  assert.equal(by('800000000104').target, 'p:no:C03');
  assert.equal(by('800000000105').target, 'p:no:C04');
  assert.equal(by('800000000105').status, 'guess', 'a near match is marked as a guess');
  assert.equal(by('800000000106').target, '', 'an unreadable name is left for the person');
  assert.equal(by('800000000106').status, 'unknown');

  // the person picks บ้านใหม่ for the unreadable row and saves
  const rows = p.rows.map((r) => (r.tracking === '800000000106' ? { ...r, target: 'p:no:C05' } : r));
  const out = apply(rows);
  assert.equal(out.errors.length, 0);
  assert.equal(out.done.length, 5, 'five branches, five send-outs');
  const v = view();
  assert.equal(v.pending.length, 0);
  const twoBoxes = v.shipments.find((s) => s.customer_no === 'C03');
  assert.deepEqual(twoBoxes.parcels.map((x) => x.tracking).sort(), ['800000000103', '800000000104'], 'two boxes, one send-out');

  // the same sheet again: every number is already there
  const again = plan(rowsFromText(OCR));
  assert.ok(again.rows.every((r) => r.status === 'exists' && r.target === ''));

  // next day: "hide" now means บ้านใหม่, and a branch with no waiting invoice goes to its recent send-out
  saveInvoices([inv('S-6', 'C05', 'บ้านใหม่')], 'y.pdf');
  const next = plan(rowsFromText('hide    1    800000000401    J&T\nทุ่งทอง    1    800000000402    J&T'));
  assert.equal(next.rows[0].target, 'p:no:C05');
  assert.equal(next.rows[0].status, 'sure', 'remembered from the last save');
  assert.match(next.rows[1].target, /^s:\d+$/, 'ทุ่งทอง has nothing waiting: offered its recent send-out');
  const r2 = apply(next.rows);
  assert.deepEqual(r2.done.map((d) => d.kind).sort(), ['added', 'new']);
  assert.ok(view().shipments.find((s) => s.customer_no === 'C01').parcels.some((x) => x.tracking === '800000000402'));
});
