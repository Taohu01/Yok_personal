// สรุปงานรายวัน: adding and updating the block pulled from the app (made-up data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftFromDay, mergeDraft, formalPrompt, hasBlock } from '../../client/src/lib/dailyDraft.js';

const day = (over = {}) => ({
  cards: { worked: [{ id: 1, title: 'นับสต๊อก', status: 'done', minutes: 30 }], open: [], due: [] },
  sales: { totals: { bills: 0 } },
  tracking: { sent: [], invoicesIn: 0 },
  stock: { imports: [] },
  debts: { notes: [] },
  ...over,
});

test('the draft lists debt follow-ups, one line per customer, without register imports', () => {
  const d = draftFromDay(day({ debts: { notes: [
    { name: 'ลูกค้า ก', contract_no: 'T-1', body: 'โทรไม่ติด / ไม่รับสาย' },
    { name: 'ลูกค้า ก', contract_no: 'T-1', body: 'ทัก LINE แล้ว\nรอตอบ' },
    { name: 'ลูกค้า ข', contract_no: 'T-2', body: 'เลื่อนนัดจ่าย 10/12' },
  ] } }));
  assert.match(d, /ติดตามทวงหนี้\n- ติดตามลูกค้า 2 ราย/);
  assert.doesNotMatch(d, /นำเข้าทะเบียน/);
  assert.match(d, /ลูกค้า ก \(T-1\) — ทัก LINE แล้ว$/m);
  assert.doesNotMatch(d, /รอตอบ/);
});

test('first press adds the block under a header with the time', () => {
  const r = mergeDraft('คุยกับซัพ', 'งานที่ทำ\n- ✓ ก', '09:05');
  assert.equal(r.status, 'added');
  assert.equal(r.text, 'คุยกับซัพ\n\nงานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก');
});

test('pressing again updates the block and the time, keeping what was written around it', () => {
  const before = 'คุยกับซัพ\n\nงานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก\n\nสต๊อก\n- นำเข้า x\n\nพรุ่งนี้โทรหาร้าน';
  const r = mergeDraft(before, 'งานที่ทำ\n- ✓ ก\n- ✓ ข', '16:40');
  assert.equal(r.status, 'updated');
  assert.equal(r.text, 'คุยกับซัพ\n\nงานจากระบบ (อัปเดต 16:40)\nงานที่ทำ\n- ✓ ก\n- ✓ ข\n\nพรุ่งนี้โทรหาร้าน');
});

test('nothing changes when the block already says the same', () => {
  const t = 'งานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก';
  assert.deepEqual(mergeDraft(t, 'งานที่ทำ\n- ✓ ก', '12:00'), { text: t, status: 'same' });
  assert.equal(mergeDraft('', '', '12:00').status, 'empty');
});

test('a block pulled before headers existed is updated in place', () => {
  const r = mergeDraft('งานที่ทำ\n- … ก — ยังไม่เสร็จ\n\nงานค้าง / ต้องตามต่อ\n- ข', 'งานที่ทำ\n- ✓ ก', '18:00');
  assert.equal(r.text, 'งานจากระบบ (อัปเดต 18:00)\nงานที่ทำ\n- ✓ ก');
});

test('the ChatGPT prompt carries the summary', () => {
  assert.match(formalPrompt('  งานที่ทำ\n- ก  '), /ภาษาทางการ[\s\S]*\n\nงานที่ทำ\n- ก$/);
});

test('the button knows when a block is already there', () => {
  assert.equal(hasBlock('ก\n\nงานจากระบบ (อัปเดต 9:05)\nงานที่ทำ'), true);
  assert.equal(hasBlock('งานจากระบบ เฉยๆ'), false);
});
