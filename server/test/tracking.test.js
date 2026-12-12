// ติดตามสินค้า: invoices waiting under their customer, shipments, statuses set by hand.
// Tracking numbers are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'yok-track-'));
process.env.YOK_DB = ':memory:';
process.env.YOK_FILES = join(dir, 'files');
const { saveInvoices, ship, addParcels, setState, setShipmentState, view, splitTrackings, branchKeys, addInvoices } = await import('../tracking.js');
const { db } = await import('../db.js');
const { parseInvoicePdf } = await import('../parse/invoice.js');

test.after(() => rmSync(dir, { recursive: true, force: true }));

test('tracking numbers: scanned or typed, several at once', () => {
  assert.deepEqual(splitTrackings('800000000001, 800000000002\n800000000001'), ['800000000001', '800000000002']);
  assert.throws(() => splitTrackings('123'), /ไม่ใช่เลขพัสดุ/);
});

const inv = (invNo, customerNo, customerName, imei) => ({
  invNo, invDate: '2026-11-28', invTime: '10:00:00', customerNo, customerName, salesman: 'ทดสอบ', refNo: `REF-${invNo}`, issuer: 'ร้านทดสอบ',
  items: [{ line: 1, sku: 'SKU1', description: 'TEST PHONE 128GB', qty: 1, unit: 'เครื่อง', imei }],
});

test('invoices wait under their customer; a tracking number seals them into one shipment', async () => {
  const r = saveInvoices([inv('INV-T1', 'B01', 'สาขาทดสอบ', '350000000000001'), inv('INV-T2', 'B01', 'สาขาทดสอบ', '350000000000002'), inv('INV-T3', 'B02', 'สาขาอื่น', '350000000000003')], 'a.pdf');
  assert.deepEqual(r.added, ['INV-T1', 'INV-T2', 'INV-T3']);
  assert.deepEqual(saveInvoices([inv('INV-T1', 'B01', 'สาขาทดสอบ', 'x')], 'a.pdf').duplicates, ['INV-T1']);

  let v = view();
  assert.equal(v.pending.length, 2);
  assert.equal(v.pending.find((g) => g.customer_no === 'B01').invoices.length, 2);

  const id = ship({ customer_no: 'B01', customer_name: 'สาขาทดสอบ', trackings: '800000000001 800000000009' });
  v = view();
  assert.deepEqual(v.pending.map((g) => g.customer_no), ['B02'], 'B01 has nothing waiting any more');
  const s = v.shipments.find((x) => x.id === id);
  assert.equal(s.invoices.length, 2);
  assert.deepEqual(s.parcels.map((p) => p.tracking), ['800000000001', '800000000009']);

  // a new invoice for the same customer starts a new waiting group
  saveInvoices([inv('INV-T4', 'B01', 'สาขาทดสอบ', '350000000000004')], 'b.pdf');
  assert.equal(view().pending.find((g) => g.customer_no === 'B01').invoices.length, 1);

  addParcels(id, '800000000010');
  const parcels = () => view().shipments.find((x) => x.id === id).parcels;
  assert.ok(parcels().every((p) => p.state === 'new'), 'a new number is "not looked at yet"');
  assert.equal(view().shipments.find((x) => x.id === id).state, 'moving');

  // status read off J&T's page, set by hand
  const byNo = (n) => parcels().find((p) => p.tracking === n);
  assert.equal(setState(byNo('800000000001').id, 'delivered'), 1);
  assert.equal(byNo('800000000001').state, 'delivered');
  assert.ok(byNo('800000000001').checked_at, 'when it was set is kept');
  assert.equal(view().shipments.find((x) => x.id === id).state, 'moving', 'not every box is delivered yet');
  setState([byNo('800000000009').id, byNo('800000000010').id], 'delivered');
  assert.equal(view().shipments.find((x) => x.id === id).state, 'delivered');
  setState(byNo('800000000010').id, 'returned');
  assert.equal(view().shipments.find((x) => x.id === id).state, 'problem', 'a returned box flags the send-out');
  assert.throws(() => setState(byNo('800000000010').id, 'lost'), /สถานะไม่ถูกต้อง/);
  assert.equal(setState(999999, 'delivered'), 0);
});

test('real transfer invoice PDF (on this machine only)', async (t) => {
  const pdf = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'invoice-sample.pdf');
  if (!existsSync(pdf)) return t.skip('fixtures/invoice-sample.pdf not here');
  // the expected values are real business data, so they stay next to the PDF (not in git)
  const expected = JSON.parse(readFileSync(pdf.replace(/\.pdf$/, '.expected.json'), 'utf8'));
  const [v] = await parseInvoicePdf(readFileSync(pdf));
  assert.deepEqual([v.invNo, v.invDate, v.invTime, v.customerNo, v.customerName, v.salesman, v.refNo, v.items.length], expected);
  assert.ok(v.items.every((i) => i.sku && /^\d{15}$/.test(i.imei)));
});

test('a note can stand in for tracking numbers', () => {
  saveInvoices([inv('INV-N1', 'B03', 'สาขารับเอง', '350000000000011'), inv('INV-N2', 'B03', 'สาขารับเอง', '350000000000012')], 'n.pdf');
  assert.throws(() => ship({ customer_no: 'B03', customer_name: 'สาขารับเอง', trackings: '', note: '   ' }), /ใส่เลขพัสดุหรือหมายเหตุก่อน/);

  const id = ship({ customer_no: 'B03', customer_name: 'สาขารับเอง', note: '  สาขามารับเอง\nที่ออฟฟิศ ' });
  let s = view().shipments.find((x) => x.id === id);
  assert.ok(!view().pending.some((g) => g.customer_no === 'B03'), 'the invoices left the waiting list');
  assert.equal(s.invoices.length, 2);
  assert.equal(s.note, 'สาขามารับเอง ที่ออฟฟิศ');
  assert.deepEqual([s.parcels.length, s.state], [0, 'moving'], 'a note-only send-out starts as on its way');

  // its status is ticked by hand on the send-out itself
  assert.equal(setShipmentState(id, 'delivered'), 1);
  assert.equal(view().shipments.find((x) => x.id === id).state, 'delivered');
  setShipmentState(id, 'problem');
  assert.equal(view().shipments.find((x) => x.id === id).state, 'problem');
  assert.throws(() => setShipmentState(id, 'new'), /สถานะไม่ถูกต้อง/);
  assert.equal(setShipmentState(999999, 'delivered'), 0);

  // a number added later is tracked as usual; the note stays beside it
  addParcels(id, '800000000077');
  s = view().shipments.find((x) => x.id === id);
  assert.deepEqual([s.note, s.state], ['สาขามารับเอง ที่ออฟฟิศ', 'moving']);
});

test('one branch under two customer numbers (two companies) is one branch', () => {
  const inv = (invNo, customerNo, customerName) => ({ invNo, invDate: '2026-01-05', invTime: '10:00:00', customerNo, customerName, salesman: '', refNo: '', issuer: '', items: [{ line: 1, sku: 'X1', description: 'ของทดลอง', qty: 2, unit: 'ชิ้น', imei: '' }] });
  saveInvoices([inv('TB-1', 'QA01', 'ร้านทดลอง ทะเลสาบ ร้านทดลอง สาขาทะเลสาบ'), inv('TB-2', 'ZZ09', 'ร้านทดลอง ทะเลสาบ')], 'a.pdf');
  const k = branchKeys([{ customer_no: 'ZZ09', customer_name: 'ร้านทดลอง ทะเลสาบ' }, { customer_no: 'QA01', customer_name: 'ร้านทดลอง ทะเลสาบ ร้านทดลอง สาขาทะเลสาบ' }]);
  assert.equal(k.get('no:ZZ09').key, 'no:QA01');
  // a short name inside two others belongs to neither
  const two = branchKeys([{ customer_no: 'A', customer_name: 'ร้านทดลอง เกาะ' }, { customer_no: 'B', customer_name: 'ร้านทดลอง เกาะ (เหนือ)' }, { customer_no: 'C', customer_name: 'ร้านทดลอง เกาะ (ใต้)' }]);
  assert.equal(two.get('no:A').key, 'no:A');

  const g = view().pending.find((p) => p.key === 'no:QA01');
  assert.equal(g.invoices.length, 2);
  assert.equal(g.customer_name, 'ร้านทดลอง ทะเลสาบ ร้านทดลอง สาขาทะเลสาบ');
  // shipping one, then the other joins the same send-out
  const id = ship({ customer_no: 'QA01', customer_name: '', invoiceIds: [g.invoices.find((v) => v.inv_no === 'TB-1').id], trackings: 'TT00112233' });
  const rest = view().pending.find((p) => p.key === 'no:QA01');
  assert.equal(view().shipments.find((s) => s.id === id).branch_key, 'no:QA01');
  assert.equal(addInvoices(id, rest.invoices.map((v) => v.id)), 1);
  assert.equal(view().shipments.find((s) => s.id === id).invoices.length, 2);
});

test('an invoice made the same day before its branch\'s box went out joins that send-out', () => {
  const inv = (invNo, customerNo, customerName, time) => ({ invNo, invDate: '2026-01-07', invTime: time, customerNo, customerName, salesman: '', refNo: '', issuer: '', items: [{ line: 1, sku: 'X1', description: 'ของทดลอง', qty: 1, unit: 'ชิ้น', imei: '' }] });
  saveInvoices([inv('TB-9', 'QB01', 'ร้านทดลอง ภูเขา ร้านทดลอง สาขาภูเขา', '15:00:00')], 'b.pdf');
  const id = ship({ customer_no: 'QB01', trackings: 'TT99887766' });
  db.prepare("UPDATE track_shipments SET created_at = '2026-01-07 16:30:00' WHERE id = ?").run(id);
  // the other company's invoice for the same branch, made at noon, uploaded later; and one made after the box left
  const r = saveInvoices([inv('TB-10', 'YY02', 'ร้านทดลอง ภูเขา', '12:00:00'), inv('TB-11', 'YY02', 'ร้านทดลอง ภูเขา', '17:10:00')], 'c.pdf');
  assert.equal(r.added.length, 2);
  const s = view().shipments.find((x) => x.id === id);
  assert.deepEqual(s.invoices.map((v) => v.inv_no).sort(), ['TB-10', 'TB-9']);
  assert.ok(view().pending.some((g) => g.invoices.some((v) => v.inv_no === 'TB-11')));
});

test('a parcel number the branch\'s send-out already has puts the invoice in that send-out', () => {
  const inv = (invNo, customerNo, customerName) => ({ invNo, invDate: '2026-01-09', invTime: '10:00:00', customerNo, customerName, salesman: '', refNo: '', issuer: '', items: [{ line: 1, sku: 'X1', description: 'ของทดลอง', qty: 1, unit: 'ชิ้น', imei: '' }] });
  saveInvoices([inv('TB-20', 'QC01', 'ร้านทดลอง ป่าไม้ ร้านทดลอง สาขาป่าไม้')], 'd.pdf');
  const id = ship({ customer_no: 'QC01', trackings: 'TT55500011 TT55500022' });
  db.prepare("UPDATE track_shipments SET created_at = '2026-01-08 09:00:00' WHERE id = ?").run(id); // sent the day before: no same-day join
  saveInvoices([inv('TB-21', 'XX05', 'ร้านทดลอง ป่าไม้')], 'e.pdf');
  assert.equal(ship({ customer_no: 'XX05', customer_name: 'ร้านทดลอง ป่าไม้', trackings: 'TT55500022' }), id);
  const s = view().shipments.find((x) => x.id === id);
  assert.equal(s.invoices.length, 2);
  assert.equal(s.parcels.length, 2);
});
