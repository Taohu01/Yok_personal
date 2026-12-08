// ติดตามทวงหนี้: reading quick phrases and promised payment dates out of a note (made-up notes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appointmentIn, choicesIn } from '../../client/src/lib/debtNotes.js';

test('finds the quick phrases in a note', () => {
  assert.deepEqual(choicesIn('โทรไม่ติด / ไม่รับสาย\nทัก LINE แล้ว'), ['โทรไม่ติด / ไม่รับสาย', 'ทัก LINE แล้ว']);
  assert.deepEqual(choicesIn('คุยแล้ว'), []);
});

test('reads the promised date: d/m, full Thai year, short year, dots', () => {
  assert.equal(appointmentIn('นัดจ่าย 9/12', '2026-12-08'), '2026-12-09');
  assert.equal(appointmentIn('นัดจ่าย 13/12/2569 รวมค่าปรับยอด 2650 บาท', '2026-12-02'), '2026-12-13');
  assert.equal(appointmentIn('จะชำระวันที่ 8.12.69 ทั้งค่างวด', '2026-12-02'), '2026-12-08');
  assert.equal(appointmentIn('ขอเลื่อนเป็น 26-10-2569', '2026-10-20'), '2026-10-26');
});

test('the last date written wins; ranges, phones and amounts are not dates', () => {
  assert.equal(appointmentIn('ขอจ่ายครึ่งหนึ่งวันนี้8/12 750บาท แล้วอีกครึ่ง วันที่23-25', '2026-12-08'), '2026-12-08');
  assert.equal(appointmentIn('เลื่อนนัดจ่าย 9/12\nเลื่อนอีกเป็น 15/12', '2026-12-08'), '2026-12-15');
  assert.equal(appointmentIn('โทร 080-000-0011 ยอด 1,500.00', '2026-12-08'), '');
  assert.equal(appointmentIn('ไม่รับสาย', '2026-12-08'), '');
  assert.equal(appointmentIn('31/2', '2026-12-08'), '');
});

test('a day-month early in the year written in December means next year', () => {
  assert.equal(appointmentIn('นัด 5/1', '2026-12-20'), '2027-01-05');
  assert.equal(appointmentIn('นัด 1/12', '2026-12-08'), '2026-12-01');
});
