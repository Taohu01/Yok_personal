// ติดตามทวงหนี้: reading the POS overdue register and importing it again (made-up data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

process.env.YOK_DB = ':memory:';
const { db } = await import('../db.js');
const { readDebtFile, importDebts, listDebts, addNote, updateNote, daysLate, setMustLock, setFlag } = await import('../debts.js');
const { debtDate } = await import('../parse/debts.js');

const HEAD = [
  'ลำดับ', 'ชื่อ-นามสกุล', 'เบอร์โทร', 'เลขบัตรประชาชน', 'ที่อยู่', 'ที่ทำงาน / อาชีพ', 'บุคคลอ้างอิง', 'เบอร์ผู้อ้างอิง',
  'รุ่นมือถือ', 'IMEI', 'เลขที่สัญญา', 'วันที่ทำสัญญา', 'สาขาที่ผ่อน', 'ราคา', 'ยอดงวด', 'ชำระแล้ว', 'คงเหลือ',
  'ค่าปรับผิดนัด (กรอกเอง)', 'ค่าปรับล่าช้า (ระบบผ่อน)', 'ค่าปลดล็อกเครื่อง', 'งวดที่ค้าง', 'วันที่ผิดนัด',
  'ผิดนัดมาแล้ว (วัน)', 'ติดต่อล่าสุด', 'สถานะ', 'หมายเหตุ', 'ไฟล์แนบ', 'ผู้บันทึก', 'แก้ไขล่าสุด',
];
const person = (n, contract, extra = {}) => {
  const r = {
    'ลำดับ': n, 'ชื่อ-นามสกุล': `ลูกค้าทดสอบ ${n}`, 'เบอร์โทร': '080-000-000' + n, 'เลขบัตรประชาชน': '0-0000-00000-00-' + n,
    'ที่อยู่': 'ที่อยู่สมมติ', 'ที่ทำงาน / อาชีพ': 'อื่น ๆ', 'บุคคลอ้างอิง': '', 'เบอร์ผู้อ้างอิง': '',
    'รุ่นมือถือ': 'TEST PHONE 128GB', 'IMEI': '00000000000000' + n, 'เลขที่สัญญา': contract, 'วันที่ทำสัญญา': '06/11/2569',
    'สาขาที่ผ่อน': 'สาขาทดสอบ', 'ราคา': '"17,900.00"', 'ยอดงวด': '"2,860.00"', 'ชำระแล้ว': '"3,580.00"', 'คงเหลือ': '"22,880.00"',
    'ค่าปรับผิดนัด (กรอกเอง)': '', 'ค่าปรับล่าช้า (ระบบผ่อน)': '50.00', 'ค่าปลดล็อกเครื่อง': '', 'งวดที่ค้าง': 1,
    'วันที่ผิดนัด': '06/12/2569', 'ผิดนัดมาแล้ว (วัน)': 2, 'ติดต่อล่าสุด': '', 'สถานะ': 'ค้างชำระ',
    'หมายเหตุ': '[ระบบผ่อน] ค้างชำระ 1 งวด', 'ไฟล์แนบ': 0, 'ผู้บันทึก': '', 'แก้ไขล่าสุด': '08/12/2569 20:52',
    ...extra,
  };
  return HEAD.map((h) => r[h]).join(',');
};
const csv = (...rows) =>
  Buffer.from(
    [
      'ร้านทดสอบ · ออฟฟิศ,,,',
      'ทะเบียนลูกค้าผิดนัดชำระ,,,',
      'สถานะ: ค้างชำระ,,,',
      'พิมพ์ 08/12/2569 20:55 น.,,,',
      ',,,',
      ',ข้อมูลลูกค้า,,,,,,,เครื่องและสัญญา',
      HEAD.join(','),
      ...rows,
      ',รวม 2 ราย,,,,,,,,,,,,"35,800.00"',
    ].join('\r\n'),
  );

test('reads the register CSV: Thai dates, amounts, the total line skipped', () => {
  const { printed, rows } = readDebtFile('ทะเบียน.csv', csv(person(1, 'T-0001'), person(2, 'T-0002')));
  assert.equal(printed, '08/12/2569 20:55 น.');
  assert.equal(rows.length, 2);
  const r = rows[0];
  assert.equal(r.contract_no, 'T-0001');
  assert.equal(r.name, 'ลูกค้าทดสอบ 1');
  assert.equal(r.contract_date, '2026-11-06');
  assert.equal(r.overdue_since, '2026-12-06');
  assert.equal(r.remaining, 22880);
  assert.equal(r.fine_late, 50);
  assert.equal(r.fine_manual, null);
  assert.equal(r.overdue_count, 1);
  assert.equal(r.status, 'ค้างชำระ');
  assert.equal(r.occupation, 'อื่น ๆ');
});

test('reads the same register from Excel, phone numbers keep their leading 0', () => {
  const ws = XLSX.utils.aoa_to_sheet([
    ['ทะเบียนลูกค้าผิดนัดชำระ'],
    ['ชื่อ-นามสกุล', 'เบอร์โทร', 'เลขที่สัญญา', 'คงเหลือ', 'วันที่ผิดนัด', 'สถานะ'],
    ['ลูกค้า Excel', 812345678, 'X-1', 1500, '01/12/2569', 'ค้างชำระ'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const { rows } = readDebtFile('ทะเบียน.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  assert.deepEqual(rows, [{ name: 'ลูกค้า Excel', phone: '0812345678', contract_no: 'X-1', remaining: 1500, overdue_since: '2026-12-01', status: 'ค้างชำระ' }]);
});

test('a file without the register header is refused', () => {
  assert.throws(() => readDebtFile('อื่น.csv', Buffer.from('a,b\n1,2')), /ไม่ใช่ไฟล์ทะเบียนลูกค้าผิดนัด/);
  assert.throws(() => readDebtFile('อื่น.pdf', Buffer.from('x')), /รองรับเฉพาะ/);
});

test('importing again updates figures, keeps notes, and marks who left the list', () => {
  const first = importDebts('a.csv', readDebtFile('a.csv', csv(person(1, 'T-0001'), person(2, 'T-0002'))));
  assert.deepEqual([first.added, first.updated, first.gone], [2, 0, 0]);

  const one = listDebts('2026-12-08').find((d) => d.contract_no === 'T-0001');
  addNote(one.id, { body: 'โทรแล้ว นัดจ่าย 9/12', date: '2026-12-08' });
  // files picked together count as one list: neither hides the other's cases
  importDebts('lock.csv', readDebtFile('lock.csv', csv(person(3, 'T-0003', { 'สถานะ': 'ล็อกเครื่อง' }))), ['T-0001', 'T-0002', 'T-0003']);
  assert.equal(listDebts('2026-12-08').filter((d) => d.in_latest).length, 3);

  // the page shows only what the newest file holds, whatever the status
  const second = importDebts('b.csv', readDebtFile('b.csv', csv(person(1, 'T-0001', { 'คงเหลือ': '"20,020.00"' }))));
  assert.deepEqual([second.added, second.updated, second.gone], [0, 1, 2]);

  const list = listDebts('2026-12-08');
  const byNo = Object.fromEntries(list.map((d) => [d.contract_no, d]));
  assert.equal(byNo['T-0001'].remaining, 20020);
  assert.equal(byNo['T-0001'].in_latest, true);
  assert.equal(byNo['T-0001'].notes.length, 1);
  assert.equal(byNo['T-0001'].notes[0].body, 'โทรแล้ว นัดจ่าย 9/12');
  assert.equal(byNo['T-0002'].in_latest, false);
  assert.equal(byNo['T-0003'].in_latest, false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM debt_imports').get().n, 3);
});

test('notes need text and a real case', () => {
  const [d] = listDebts();
  assert.throws(() => addNote(d.id, { body: '   ' }), /ยังไม่ได้พิมพ์/);
  assert.throws(() => addNote(d.id, { body: 'x', date: '2026-02-30' }), /วันที่ไม่ถูกต้อง/);
  assert.throws(() => addNote(99999, { body: 'x' }), /ไม่พบ/);
});

test('days late count from the overdue date, else the number in the file', () => {
  assert.equal(daysLate({ overdue_since: '2026-12-06', days_late: 2 }, '2026-12-10'), 4);
  assert.equal(daysLate({ overdue_since: '', days_late: 7 }, '2026-12-10'), 7);
  assert.equal(debtDate('31/02/2569'), '');
  assert.equal(debtDate('6/12/2026 20:52'), '2026-12-06');
});

test('a note can be edited: new text and date, first-written time kept', () => {
  const [d] = listDebts();
  const n = addNote(d.id, { body: 'พิมพ์ผิด', date: '2026-12-08' });
  const e = updateNote(n.id, { body: 'โทรแล้ว นัดจ่าย 10/12', date: '2026-12-07' });
  assert.equal(e.body, 'โทรแล้ว นัดจ่าย 10/12');
  assert.equal(e.note_date, '2026-12-07');
  assert.equal(e.created_at, n.created_at);
  assert.throws(() => updateNote(n.id, { body: ' ' }), /ยังไม่ได้พิมพ์/);
  assert.throws(() => updateNote(99999, { body: 'x' }), /ไม่พบ/);
});

test('ต้องล็อกเครื่อง is set by hand and survives a new import', () => {
  importDebts('m.csv', readDebtFile('m.csv', csv(person(7, 'T-0007'))));
  const d = listDebts('2026-12-08').find((x) => x.contract_no === 'T-0007');
  assert.equal(d.must_lock, false);
  setMustLock(d.id, true);
  importDebts('m2.csv', readDebtFile('m2.csv', csv(person(7, 'T-0007', { 'คงเหลือ': '"1,000.00"' }))));
  const after = listDebts('2026-12-08').find((x) => x.contract_no === 'T-0007');
  assert.equal(after.must_lock, true);
  assert.equal(after.remaining, 1000);
  setMustLock(d.id, false);
  assert.equal(listDebts('2026-12-08').find((x) => x.contract_no === 'T-0007').must_lock, false);
  assert.throws(() => setMustLock(999999, true), /ไม่พบ/);
});

test('รับเครื่องคืนแล้ว is another hand-set mark; unknown marks are refused', () => {
  const d = listDebts('2026-12-08').find((x) => x.contract_no === 'T-0007');
  assert.equal(d.returned, false);
  setFlag(d.id, 'returned', true);
  const after = listDebts('2026-12-08').find((x) => x.contract_no === 'T-0007');
  assert.equal(after.returned, true);
  assert.equal(after.must_lock, false);
  setFlag(d.id, 'settled', true);
  assert.equal(listDebts('2026-12-08').find((x) => x.contract_no === 'T-0007').settled, true);
  assert.throws(() => setFlag(d.id, 'name', true), /ไม่รู้จัก/);
});
