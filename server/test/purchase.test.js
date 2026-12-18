// ใบสั่งซื้อ: branches, each branch's lines, and the office's view added up by supplier. Made-up names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.YOK_DB = ':memory:';
const { addBranch, addBranches, listBranches, updateBranch, removeBranch, addLine, updateLine, dayOrders, approveLines, poSettings, savePoSettings } = await import('../purchase.js');
const { bySupplier, supplierText, NO_SUPPLIER, OFFICE } = await import('../../client/src/lib/purchase.js');

const D = '2030-03-14';

test('branches pasted as a list: code, kind, duplicates skipped', () => {
  const r = addBranches('อฟ ออฟฟิศ\nกข สาขาทดสอบหนึ่ง\n\nสาขาทดสอบสอง\nคง สาขาทดสอบสาม (Franchise)\nกข สาขาทดสอบหนึ่ง');
  assert.equal(r.added.length, 4);
  assert.deepEqual(r.skipped, ['สาขาทดสอบหนึ่ง']);
  const all = listBranches();
  const by = Object.fromEntries(all.map((b) => [b.name, b]));
  assert.equal(by['ออฟฟิศ'].kind, 'office');
  assert.equal(by['สาขาทดสอบหนึ่ง'].code, 'กข');
  assert.equal(by['สาขาทดสอบสอง'].code, '');
  assert.equal(Object.values(by).find((b) => b.code === 'คง').kind, 'franchise');
  assert.throws(() => addBranch({ name: 'สาขาทดสอบสอง' }), /มีสาขา/);
});

test('lines for a day, then grouped by supplier with branch breakdown', () => {
  const [, one, two, three] = listBranches();
  addLine({ date: D, branch_id: one.id, product: 'โทรศัพท์ A 128GB', qty: 2, supplier: 'ซัพทดสอบ' });
  addLine({ date: D, branch_id: two.id, product: 'โทรศัพท์ a  128gb', qty: 1, supplier: 'ซัพทดสอบ ', note: 'สีดำ' });
  addLine({ date: D, branch_id: three.id, product: 'ฟิล์มกันรอย', qty: 5, supplier: '' });
  const l = addLine({ date: D, branch_id: one.id, product: 'สายชาร์จ', qty: 3, supplier: 'ซัพอีกเจ้า' });
  addLine({ date: '2030-03-15', branch_id: one.id, product: 'อื่น', qty: 1, supplier: 'ซัพทดสอบ' });
  updateLine(l.id, { qty: 4 });

  const day = dayOrders(D);
  assert.equal(day.lines.length, 4);
  assert.ok(day.suppliers.includes('ซัพทดสอบ'));
  assert.equal(day.days.length, 2);

  const g = bySupplier(day.lines, day.branches);
  assert.deepEqual(g.map((x) => x.supplier), ['ซัพทดสอบ', 'ซัพอีกเจ้า', '']);
  // one row per branch that asked: สาขาที่จัดซื้อ is that branch
  const row = (grp, name) => grp.items.find((it) => it.buyer === name);
  assert.equal(g[0].items.length, 2);
  assert.equal(row(g[0], one.name).qty, 2);
  assert.deepEqual(row(g[0], one.name).branches.map((b) => [b.code, b.qty]), [['กข', 2]]);
  assert.equal(row(g[0], two.name).qty, 1);
  assert.deepEqual(row(g[0], two.name).notes, ['สาขาทดสอบสอง: สีดำ']);
  assert.equal(g[1].qty, 4);
  assert.equal(g[2].items[0].buyer, three.name);

  const text = supplierText(g[0], D);
  assert.match(text, /^ใบสั่งซื้อ ซัพทดสอบ\nวันที่ 14 มีนาคม 2573/);
  assert.ok(text.includes(`โทรศัพท์ A 128GB × 2 (${one.name})`) && text.includes(`โทรศัพท์ A 128GB × 1 (${two.name})`));
  assert.match(supplierText(g[2], D), /ฟิล์มกันรอย × 5 \(สาขาทดสอบสาม\)/);
  assert.match(text, /รวม 2 รายการ · 3 ชิ้น$/);
  assert.match(supplierText(g[2], D), new RegExp(`^ใบสั่งซื้อ ${NO_SUPPLIER}`));
});

test('a branch with orders is only hidden, an empty one is deleted', () => {
  const [, one, two] = listBranches();
  assert.deepEqual(removeBranch(one.id), { deleted: false });
  assert.equal(listBranches().find((b) => b.id === one.id).active, false);
  updateBranch(one.id, { active: true, code: 'ขค' });
  assert.equal(listBranches().find((b) => b.id === one.id).code, 'ขค');
  const extra = addBranch({ name: 'สาขาว่าง' });
  assert.deepEqual(removeBranch(extra.id), { deleted: true });
  assert.throws(() => updateBranch(two.id, { name: 'ออฟฟิศ' }), /มีสาขา/);
});

test('bad lines are refused', () => {
  const [, one] = listBranches();
  assert.throws(() => addLine({ date: D, branch_id: one.id, product: '  ' }));
  assert.throws(() => addLine({ date: 'x', branch_id: one.id, product: 'ก' }));
  assert.throws(() => addLine({ date: D, branch_id: 9999, product: 'ก' }), /ไม่พบสาขา/);
});

test('colour and branch split a row; approver per row', () => {
  const [, one, two, three] = listBranches();
  const E = '2030-04-01';
  const a = addLine({ date: E, branch_id: one.id, product: 'รุ่นทดสอบ', color: 'ดำ', qty: 1, supplier: 'ซัพ ก' });
  addLine({ date: E, branch_id: two.id, product: 'รุ่นทดสอบ', color: 'ดำ', qty: 2, supplier: 'ซัพ ก' });
  addLine({ date: E, branch_id: two.id, product: 'รุ่นทดสอบ', color: 'ขาว', qty: 1, supplier: 'ซัพ ก' });
  addLine({ date: E, branch_id: three.id, product: 'รุ่นทดสอบ', color: 'ดำ', qty: 4, supplier: 'ซัพ ก' });
  let [g] = bySupplier(dayOrders(E).lines, listBranches());
  const rows = (x) => Object.fromEntries(x.items.map((it) => [`${it.color}|${it.buyer}`, it]));
  let r = rows(g);
  assert.equal(g.items.length, 4);
  assert.deepEqual([r[`ขาว|${two.name}`].qty, r[`ดำ|${one.name}`].qty, r[`ดำ|${two.name}`].qty, r[`ดำ|${three.name}`].qty], [1, 1, 2, 4]);
  // two lines of one branch on one row: approving one leaves the row mixed
  const b = addLine({ date: E, branch_id: one.id, product: 'รุ่นทดสอบ', color: 'ดำ', qty: 1, supplier: 'ซัพ ก' });
  assert.deepEqual(approveLines([a.id], 'ผู้อนุมัติ 1'), { updated: 1 });
  [g] = bySupplier(dayOrders(E).lines, listBranches());
  r = rows(g);
  assert.equal(r[`ดำ|${one.name}`].mixed, true);
  approveLines(r[`ดำ|${one.name}`].ids, 'ผู้อนุมัติ 2');
  [g] = bySupplier(dayOrders(E).lines, listBranches());
  r = rows(g);
  assert.equal(r[`ดำ|${one.name}`].approver, 'ผู้อนุมัติ 2');
  assert.equal(r[`ดำ|${one.name}`].mixed, false);
  assert.ok(b.id);
});

test('buyer and approver names are settings, not code', () => {
  assert.deepEqual(poSettings(), { buyer: '', approvers: [], suppliers: [] });
  savePoSettings({ buyer: ' ผู้ซื้อทดสอบ ', approvers: ['ก', ' ข ', '', 'ก'] });
  assert.deepEqual(dayOrders(D).settings, { buyer: 'ผู้ซื้อทดสอบ', approvers: ['ก', 'ข'], suppliers: [] });
  // saved suppliers come first in the suggestions; a name already used is not listed twice
  savePoSettings({ suppliers: ['ซัพใหม่', ' ซัพทดสอบ ', ''] });
  const s = dayOrders(D).suppliers;
  assert.deepEqual(s.slice(0, 2), ['ซัพใหม่', 'ซัพทดสอบ']);
  assert.equal(s.filter((x) => x === 'ซัพทดสอบ').length, 1);
});

test('ราคาส่ง: saved per line, added up per row and per supplier', () => {
  const [, one, two] = listBranches();
  const day = '2030-05-20';
  const a = addLine({ date: day, branch_id: one.id, product: 'เครื่องทดสอบ X', qty: 2, supplier: 'ซัพราคา', price: '4,590' });
  assert.equal(a.price, 4590);
  addLine({ date: day, branch_id: one.id, product: 'เครื่องทดสอบ X', qty: 1, supplier: 'ซัพราคา', price: 4590 });
  addLine({ date: day, branch_id: two.id, product: 'ของไม่มีราคา', qty: 3, supplier: 'ซัพราคา' });
  assert.equal(updateLine(a.id, { price: '' }).price, null);
  updateLine(a.id, { price: '฿4590.5' });
  assert.throws(() => updateLine(a.id, { price: 'แพง' }), /ราคา/);

  const { lines, branches } = dayOrders(day);
  const [g] = bySupplier(lines, branches);
  const x = g.items.find((it) => it.product === 'เครื่องทดสอบ X');
  assert.equal(x.price, null); // 4590.5 and 4590 under one row
  assert.equal(x.amount, 4590.5 * 2 + 4590);
  assert.equal(g.amount, x.amount);
  assert.equal(g.unpriced, 1);
  assert.equal(g.items.find((it) => it.product === 'ของไม่มีราคา').price, null);

  updateLine(a.id, { price: 4590 });
  const [g2] = bySupplier(dayOrders(day).lines, branches);
  const text = supplierText(g2, day);
  assert.match(text, /เครื่องทดสอบ X × 3 @ 4,590/);
  assert.match(text, /13,770 บาท/);
});

test('a supplier\'s rows keep each branch together, in the branch list\'s order', () => {
  const branches = [
    { id: 1, code: 'กก', name: 'สาขาก', kind: 'branch' },
    { id: 2, code: 'ขข', name: 'สาขาข', kind: 'branch' },
  ];
  const lines = [
    { id: 1, branch_id: 2, product: 'รุ่น A', color: '', qty: 1, supplier: 'ซัพ' },
    { id: 2, branch_id: 1, product: 'รุ่น C', color: '', qty: 1, supplier: 'ซัพ' },
    { id: 3, branch_id: 2, product: 'รุ่น B', color: '', qty: 1, supplier: 'ซัพ' },
    { id: 4, branch_id: 1, product: 'รุ่น A', color: '', qty: 1, supplier: 'ซัพ' },
  ];
  const [g] = bySupplier(lines, branches);
  assert.deepEqual(g.items.map((it) => `${it.buyer} ${it.product}`), ['สาขาก รุ่น A', 'สาขาก รุ่น C', 'สาขาข รุ่น A', 'สาขาข รุ่น B']);
});

test('ส่งซัพ sheet: the office takes every branch\'s rows, a franchise keeps its own', () => {
  const branches = [
    { id: 1, code: 'กก', name: 'สาขาก', kind: 'branch' },
    { id: 2, code: 'ขข', name: 'สาขาข', kind: 'branch' },
    { id: 3, code: 'คค', name: 'สาขาแฟรนไชส์', kind: 'franchise' },
  ];
  const lines = [
    { id: 1, branch_id: 3, product: 'รุ่น A', color: '', qty: 1, supplier: 'ซัพ', price: 100 },
    { id: 2, branch_id: 1, product: 'รุ่น A', color: '', qty: 2, supplier: 'ซัพ', price: 100 },
    { id: 3, branch_id: 2, product: 'รุ่น A', color: '', qty: 3, supplier: 'ซัพ', price: 100 },
  ];
  const [ask] = bySupplier(lines, branches, 'approve');
  assert.deepEqual(ask.items.map((it) => [it.buyer, it.qty]), [['สาขาก', 2], ['สาขาข', 3], ['สาขาแฟรนไชส์', 1]]);
  const [send] = bySupplier(lines, branches, 'supplier');
  assert.deepEqual(send.items.map((it) => [it.buyer, it.qty, it.amount]), [[OFFICE, 5, 500], ['สาขาแฟรนไชส์', 1, 100]]);
  assert.deepEqual(send.items[0].ids.sort(), [2, 3]);
});
