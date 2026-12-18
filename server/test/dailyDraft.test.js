// สรุปงานรายวัน: adding and updating the block pulled from the app (made-up data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftFromDay, mergeDraft, formalPrompt, hasBlock, splitTitle, withTitle, titleFor } from '../../client/src/lib/dailyDraft.js';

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
    { name: 'ลูกค้า ค', contract_no: 'T-3', body: 'ลูกค้าขอเลื่อนชำระไปอีก 1-3 วัน ซึ่งผิดนัดมาแล้วหลายครั้ง วันที่ 20/12 จะโอนยอดเต็มพร้อมค่าปรับทั้งหมด' },
  ] } }));
  assert.match(d, /ติดตามทวงหนี้\n- ติดตามลูกค้า 3 ราย/);
  assert.doesNotMatch(d, /นำเข้าทะเบียน/);
  // the whole note, never cut short with "…"; its lines joined into one
  assert.match(d, /ลูกค้า ก \(T-1\) — ทัก LINE แล้ว รอตอบ$/m);
  assert.match(d, /ลูกค้า ค \(T-3\) — .*พร้อมค่าปรับทั้งหมด$/m);
  assert.doesNotMatch(d, /…/);
});

test('first press adds the block under a header with the time', () => {
  const r = mergeDraft('คุยกับซัพ', 'งานที่ทำ\n- ✓ ก', '09:05');
  assert.equal(r.status, 'added');
  assert.equal(r.text, 'คุยกับซัพ\n\nงานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก');
});

test('pressing again refreshes what the app wrote and the time, keeping what was written around it', () => {
  const base = 'งานที่ทำ\n- … ก — ยังไม่เสร็จ\n\nสต๊อก\n- นำเข้า x';
  const before = `คุยกับซัพ\n\nงานจากระบบ (อัปเดต 09:05)\n${base}\n\nพรุ่งนี้โทรหาร้าน`;
  const r = mergeDraft(before, 'งานที่ทำ\n- ✓ ก\n- ✓ ข', '16:40', base);
  assert.equal(r.status, 'updated');
  // ก finished: its old line is replaced in place; ข is new; the stock line is no longer in the app
  assert.equal(r.text, 'คุยกับซัพ\n\nงานจากระบบ (อัปเดต 16:40)\nงานที่ทำ\n- ✓ ก\n- ✓ ข\n\nพรุ่งนี้โทรหาร้าน');
  assert.equal(r.block, 'งานที่ทำ\n- ✓ ก\n- ✓ ข', 'the new base for next time');
});

test('an update keeps lines typed or edited in the block, and does not bring back deleted ones', () => {
  const base = 'งานที่ทำ\n- ✓ ก\n- ✓ ข\n\nติดตามทวงหนี้\n- ติดตามลูกค้า 1 ราย\n  • ลูกค้า ก (T-1) — โทรไม่ติด';
  // the writer: edited ก, deleted ข, typed a line under ทวงหนี้
  const mine = 'งานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก (ใช้เวลานานเพราะระบบช้า)\n\nติดตามทวงหนี้\n- ติดตามลูกค้า 1 ราย\n  • ลูกค้า ก (T-1) — โทรไม่ติด\n  ลูกค้าบอกจะโทรกลับพรุ่งนี้';
  const now = 'งานที่ทำ\n- ✓ ก\n- ✓ ข\n- ✓ ค\n\nติดตามทวงหนี้\n- ติดตามลูกค้า 2 ราย\n  • ลูกค้า ก (T-1) — โทรไม่ติด\n  • ลูกค้า ข (T-2) — ทัก LINE แล้ว';
  const r = mergeDraft(mine, now, '17:00', base);
  assert.equal(
    r.text,
    'งานจากระบบ (อัปเดต 17:00)\nงานที่ทำ\n- ✓ ก (ใช้เวลานานเพราะระบบช้า)\n- ✓ ค\n\nติดตามทวงหนี้\n- ติดตามลูกค้า 2 ราย\n  • ลูกค้า ก (T-1) — โทรไม่ติด\n  • ลูกค้า ข (T-2) — ทัก LINE แล้ว\n  ลูกค้าบอกจะโทรกลับพรุ่งนี้',
  );
});

test('without a record of the last pull nothing already there is taken out', () => {
  const r = mergeDraft('งานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก\n- งานที่พิมพ์เอง', 'งานที่ทำ\n- ✓ ก\n- ✓ ข', '10:00');
  assert.equal(r.text, 'งานจากระบบ (อัปเดต 10:00)\nงานที่ทำ\n- ✓ ก\n- ✓ ข\n- งานที่พิมพ์เอง');
});

test('nothing changes when the block already says the same', () => {
  const t = 'งานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก';
  assert.equal(mergeDraft(t, 'งานที่ทำ\n- ✓ ก', '12:00').status, 'same');
  assert.equal(mergeDraft(t, 'งานที่ทำ\n- ✓ ก', '12:00').text, t);
  assert.equal(mergeDraft('', '', '12:00').status, 'empty');
});

test('a block pulled before headers existed is updated in place, and an emptied heading goes', () => {
  const base = 'งานที่ทำ\n- … ก — ยังไม่เสร็จ\n\nงานค้าง / ต้องตามต่อ\n- ข';
  const r = mergeDraft(base, 'งานที่ทำ\n- ✓ ก', '18:00', base);
  assert.equal(r.text, 'งานที่ทำ\n- ✓ ก');
});

test('the ChatGPT prompt carries the summary', () => {
  assert.match(formalPrompt('  งานที่ทำ\n- ก  '), /ภาษาทางการ[\s\S]*\n\nงานที่ทำ\n- ก$/);
});

test('the button knows when a block is already there', () => {
  assert.equal(hasBlock('ก\n\nงานจากระบบ (อัปเดต 9:05)\nงานที่ทำ'), true);
  assert.equal(hasBlock('งานจากระบบ เฉยๆ'), false);
});

test('the title: date and role on top, added once, replaced not repeated', () => {
  assert.equal(titleFor('2026-12-11'), 'วันที่ 11 ธันวาคม 2569\nเจ้าหน้าที่จัดซื้อ/ติดตามทวงหนี้');
  const first = withTitle('งานที่ทำ\n- ✓ ก', '2026-12-11');
  assert.equal(first, 'วันที่ 11 ธันวาคม 2569\nเจ้าหน้าที่จัดซื้อ/ติดตามทวงหนี้\n\nงานที่ทำ\n- ✓ ก');
  const { body, had } = splitTitle(first);
  assert.equal(had, true);
  assert.equal(body, 'งานที่ทำ\n- ✓ ก');
  assert.equal(withTitle(body, '2026-12-11'), first, 'pulling again does not stack a second title');
  assert.equal(withTitle('', '2026-12-11'), titleFor('2026-12-11') + '\n');
  assert.equal(splitTitle('วันที่ 11 ธันวาคม 2569\nอย่างอื่น').had, false);
});

test('a block under the title is found and updated, the title kept', () => {
  const text = withTitle('งานจากระบบ (อัปเดต 09:05)\nงานที่ทำ\n- ✓ ก', '2026-12-11');
  const r = mergeDraft(splitTitle(text).body, 'งานที่ทำ\n- ✓ ก\n- ✓ ข', '10:00');
  assert.equal(r.status, 'updated');
  assert.equal(withTitle(r.text, '2026-12-11'), 'วันที่ 11 ธันวาคม 2569\nเจ้าหน้าที่จัดซื้อ/ติดตามทวงหนี้\n\nงานจากระบบ (อัปเดต 10:00)\nงานที่ทำ\n- ✓ ก\n- ✓ ข');
});

test('the draft lists purchases and invoices still waiting for a tracking number', () => {
  const d = draftFromDay(day({
    cards: { worked: [], open: [], due: [] },
    purchases: [{ product: 'TEST PHONE 8/256', qty: 3, supplier: 'ซัพ ก', branch: 'สาขาสมมติ' }],
    tracking: { sent: [], invoicesIn: 2, waiting: [{ customer_name: 'สาขา ข', invoices: 2 }] },
  }));
  assert.equal(d, 'สั่งซื้อ\n- TEST PHONE 8/256 × 3 (สาขาสมมติ) — ซัพ ก\n\nส่งสินค้า\n- รับใบ Inv เข้าระบบ 2 ใบ\n- สาขา ข (2 ใบ Inv) — รอเลขพัสดุ');
  const r = mergeDraft(`งานจากระบบ (อัปเดต 09:00)\nส่งสินค้า\n- รับใบ Inv เข้าระบบ 2 ใบ`, d, '18:00', 'ส่งสินค้า\n- รับใบ Inv เข้าระบบ 2 ใบ');
  assert.equal(r.text, `งานจากระบบ (อัปเดต 18:00)\n${d}`);
});

test('a block the writer rewrote (headings renamed, header gone) is not pulled in twice', () => {
  const base = 'สั่งซื้อ\n- PHONE A × 5 (สาขา ก) — ซัพ ก\n\nส่งสินค้า\n- รับใบ Inv เข้าระบบ 5 ใบ\n- สาขา ข (1 ใบ Inv) — รอเลขพัสดุ\n\nงานค้าง / ต้องตามต่อ\n- งาน ค (กำหนด 25 ธ.ค. 69)\n- งาน ง';
  // renamed สั่งซื้อ, deleted the invoice count and งาน ค, added lines of their own
  const mine = 'งานจัดซื้อ\n- ตั้งเบิกของซัพ\n\nงานจัดซื้อและสั่งซื้อ\n- PHONE A × 5 (สาขา ก) — ซัพ ก\n\nส่งสินค้า\n- สาขา ข (1 ใบ Inv) — รอเลขพัสดุ\n\nงานค้าง / ต้องตามต่อ\n- งาน ง';
  const now = 'งานที่ทำ\n- … งาน จ — ยังไม่เสร็จ\n\nสั่งซื้อ\n- PHONE A × 5 (สาขา ก) — ซัพ ก\n- PHONE B × 2 (สาขา ก) — ซัพ ก\n\nส่งสินค้า\n- รับใบ Inv เข้าระบบ 6 ใบ\n- สาขา ข (1 ใบ Inv) — เลขพัสดุ 800000000001 [กำลังส่ง]\n\nงานค้าง / ต้องตามต่อ\n- งาน ค (กำหนด 25 ธ.ค. 69)\n- งาน ง';
  const r = mergeDraft(mine, now, '19:00', base);
  assert.equal(
    r.text,
    'งานจัดซื้อ\n- ตั้งเบิกของซัพ\n\nงานจัดซื้อและสั่งซื้อ\n- PHONE A × 5 (สาขา ก) — ซัพ ก\n- PHONE B × 2 (สาขา ก) — ซัพ ก\n\nงานที่ทำ\n- … งาน จ — ยังไม่เสร็จ\n\nส่งสินค้า\n- สาขา ข (1 ใบ Inv) — เลขพัสดุ 800000000001 [กำลังส่ง]\n\nงานค้าง / ต้องตามต่อ\n- งาน ง',
  );
  // pressing again right away changes nothing
  assert.equal(mergeDraft(r.text, now, '19:05', r.block).status, 'same');
});
