// ปิดเคส: reading name + branch from screenshot text, and saving cases (made-up data).
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.YOK_DB = ':memory:';
const { db } = await import('../db.js');
const { closedCaseFromText } = await import('../parse/closedCase.js');
const { addClosed, updateClosed, listClosed, knownBranches, filterClosed, closedXlsx } = await import('../closedCases.js');

const BRANCHES = ['สาขาเมืองใหม่', 'สาขาท่าน้ำ', 'ร้านตัวอย่าง สาขาหนองสมมติ'];

test('labels: name and the branch that made the contract', () => {
  const text = [
    'รายละเอียดสัญญา  TS-0001',
    'ชื่อ-นามสกุล : นายสมมติ ทดสอบดี   เบอร์โทร 080-000-0000',
    'เลขบัตรประชาชน 0-0000-00000-00-0',
    'สาขาที่ออกสัญญา : เมืองใหม่',
    'ผู้ค้ำ : นางสมใจ ตัวอย่าง',
  ].join('\n');
  assert.deepEqual(closedCaseFromText(text, BRANCHES), { name: 'นายสมมติ ทดสอบดี', branch: 'สาขาเมืองใหม่' });
});

test('a title standing alone, and a branch only named somewhere in the text', () => {
  const text = 'ลูกค้า: นาย  สมมติ  ใจเย็น 0800000000\nพนักงานขาย ก.\nร้านตัวอย่าง สาขาหนองสมมติ  วันที่ 01/12/2569';
  assert.deepEqual(closedCaseFromText(text, BRANCHES), { name: 'นาย สมมติ ใจเย็น', branch: 'ร้านตัวอย่าง สาขาหนองสมมติ' });
});

test('no label: the first name with a title; an unknown branch is kept as written', () => {
  const text = 'สัญญาเช่าซื้อ\nนางสาวทดลอง ระบบดี\nสาขา: บ้านไกล';
  assert.deepEqual(closedCaseFromText(text, BRANCHES), { name: 'นางสาวทดลอง ระบบดี', branch: 'บ้านไกล' });
  assert.deepEqual(closedCaseFromText('อะไรก็ไม่รู้', BRANCHES), { name: '', branch: '' });
});

test('cases are saved, edited and listed newest first', () => {
  const [a, b] = addClosed([
    { name: 'ลูกค้า ก', branch: 'สาขาท่าน้ำ', reason: 'ชำระครบแล้ว', closed_date: '2026-12-01' },
    { name: 'ลูกค้า ข', reason: '', closed_date: '2026-12-05' },
  ]);
  assert.equal(a.branch, 'สาขาท่าน้ำ');
  assert.deepEqual(listClosed().map((c) => c.name), ['ลูกค้า ข', 'ลูกค้า ก']);
  assert.equal(updateClosed(b.id, { reason: 'ยึดเครื่องคืน' }).reason, 'ยึดเครื่องคืน');
  assert.throws(() => addClosed([{ name: '  ' }]), /ชื่อลูกค้า/);
  assert.throws(() => addClosed([{ name: 'x', closed_date: '2026-13-40' }]), /วันที่/);
  assert.equal(listClosed().length, 2, 'a bad list saves nothing');
  db.prepare("INSERT INTO branches (name) VALUES ('สาขาเมืองใหม่')").run();
  assert.deepEqual(knownBranches(), ['สาขาเมืองใหม่', 'สาขาท่าน้ำ']);
});

const { closedCasesFromText } = await import('../parse/closedCase.js');

test('a list: one customer per row, each with the branch on its row', () => {
  const text = [
    'ลำดับ  เลขสัญญา  ชื่อลูกค้า  สาขา  สถานะ',
    '1  TS-0001  นายสมมติ ทดสอบดี  เมืองใหม่  ปิดสัญญา',
    '2  TS-0002  นางสาวทดลอง ระบบดี  ท่าน้ำ  ปิดสัญญา',
    '3  TS-0003  นางตัวอย่าง ใจงาม  ร้านตัวอย่าง สาขาหนองสมมติ  ปิดสัญญา',
    'ผู้บันทึก นายพนักงาน สมมติ',
  ].join('\n');
  assert.deepEqual(closedCasesFromText(text, BRANCHES), [
    { name: 'นายสมมติ ทดสอบดี', branch: 'สาขาเมืองใหม่' },
    { name: 'นางสาวทดลอง ระบบดี', branch: 'สาขาท่าน้ำ' },
    { name: 'นางตัวอย่าง ใจงาม', branch: 'ร้านตัวอย่าง สาขาหนองสมมติ' },
  ]);
});

test('cards: the branch under each name; one card reads as before', () => {
  const text = 'ชื่อลูกค้า: นายสมมติ ทดสอบดี\nสาขาที่ออกสัญญา: เมืองใหม่\n\nชื่อลูกค้า: นางสาวทดลอง ระบบดี\nเบอร์ 080-000-0000\nสาขาที่ออกสัญญา: ท่าน้ำ';
  assert.deepEqual(closedCasesFromText(text, BRANCHES), [
    { name: 'นายสมมติ ทดสอบดี', branch: 'สาขาเมืองใหม่' },
    { name: 'นางสาวทดลอง ระบบดี', branch: 'สาขาท่าน้ำ' },
  ]);
  assert.deepEqual(closedCasesFromText('ชื่อ-นามสกุล : นายสมมติ ทดสอบดี\nสาขา: เมืองใหม่', BRANCHES), [{ name: 'นายสมมติ ทดสอบดี', branch: 'สาขาเมืองใหม่' }]);
  assert.deepEqual(closedCasesFromText('ไม่มีอะไร', BRANCHES), []);
});

test('a POS list: name over phone, branch beside or under it; OCR slips are mended', () => {
  const text = [
    'นางสาวสมมติ ทดสอบดี   "   ใบประเมินอนุมัติแล้ว',
    'น   ร้านตัวอย่าง สาขาเมืองใหม',
    '0800000001   01/01/2569 09:00   ปิดเคส',
    'ติดต่อทาง หน้าร้าน',
    'นางสาวทดลอง (เล่น) ระบบดี    ใบประเมินอนุมัติแล้ว',
    'ท่าน้ำ',
    '0800000002   02/01/2569 10:00   ปิดเคส',
    'นาจตัวอย่าง จําปางาม    ร้านตัวอย่าง สาขาเมืองใหม่',
    '0800000003   03/01/2569 11:00   ปิดเคส',
    'นายลองดู ไปก่อน    อ่านไม่ออก',
    '0800000004   04/01/2569 12:00   ปิดเคส',
    'พนักงานสมมติ',
  ].join('\n');
  assert.deepEqual(closedCasesFromText(text, [['สาขาเมืองใหม่', 'สาขาท่าน้ำ'], ['ร้านตัวอย่าง สาขาเมืองใหม่']]), [
    { name: 'นางสาวสมมติ ทดสอบดี', branch: 'สาขาเมืองใหม่' },
    { name: 'นางสาวทดลอง (เล่น) ระบบดี', branch: 'สาขาท่าน้ำ' },
    { name: 'นางตัวอย่าง จำปางาม', branch: 'สาขาเมืองใหม่' },
    { name: 'นายลองดู ไปก่อน', branch: '' },
  ]);
});

test('export: the filtered list as an Excel sheet', async () => {
  const cases = [
    { name: 'ลูกค้า ก', branch: 'สาขาท่าน้ำ', reason: 'ติดต่อไม่ได้', closed_date: '2026-12-01' },
    { name: 'ลูกค้า ข', branch: 'สาขาเมืองใหม่', reason: '', closed_date: '2026-12-05' },
  ];
  assert.deepEqual(filterClosed(cases, { wait: true }).map((c) => c.name), ['ลูกค้า ข']);
  assert.deepEqual(filterClosed(cases, { branch: 'สาขาท่าน้ำ' }).map((c) => c.name), ['ลูกค้า ก']);
  assert.deepEqual(filterClosed(cases, { q: 'ติดต่อ' }).map((c) => c.name), ['ลูกค้า ก']);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await closedXlsx(cases));
  const ws = wb.worksheets[0];
  assert.deepEqual(ws.getRow(3).values.slice(1), ['ลำดับ', 'วันที่ปิดเคส', 'ชื่อลูกค้า', 'สาขาที่ออกสัญญา', 'เหตุผล']);
  assert.deepEqual(ws.getRow(4).values.slice(1), [1, '01/12/2569', 'ลูกค้า ก', 'สาขาท่าน้ำ', 'ติดต่อไม่ได้']);
  assert.match(String(ws.getRow(6).getCell(5).value), /ยังไม่ใส่เหตุผล 1 ราย/);
});
