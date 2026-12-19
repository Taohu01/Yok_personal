// ใกล้ครบกำหนด: the POS PDF "รายชื่อที่ต้องทวงค่างวด" read from its text lines. Made-up names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.YOK_DB = ':memory:';
const { parseDueList, thaiDateISO, noticeKind } = await import('../parse/dueList.js');
const { importUpcoming, listUpcoming, setNotified, remindedOn } = await import('../debtUpcoming.js');
const { draftFromDay } = await import('../../client/src/lib/dailyDraft.js');
const { reminderText, daysText } = await import('../../client/src/lib/debtReminder.js');

// one text line: [x, text] pairs, as pdfPages gives them
const L = (...cells) => ({ items: cells.map(([x, str]) => ({ x, str })) });
const HEAD = L([28, 'เลขที่สัญญา'], [116, 'ลูกค้า / สินค้า'], [276, 'แจ้งวันนี้'], [395, 'งวดที่ / วันครบ'], [500, 'ค่างวด'], [555, 'ค่าปรับ'], [601, 'ค่าปลดเครื่อง'], [673, 'ยอดที่ต้องชำระ'], [747, 'หมายเหตุ']);
const row = (no, name, notice, inst, amt, fine, total, plan, model, due, note) => [
  L([28, no], [116, name], [282, notice], [416, inst], [506, amt], [569, fine], [652, '-'], [712, total], ...(note ? [[747, note]] : [])),
  L([28, plan], [116, model], [402, due]),
];
const pages = [
  {
    lines: [
      L([22, 'รายชื่อที่ต้องทวงค่างวด — 19 ธ.ค. 2569']),
      L([22, 'สาขาทดสอบหนึ่ง · 2 สัญญา']),
      HEAD,
      ...row('TST0001', 'ลูกค้า ก', 'เลยกำหนด 5 วัน', '2/12', '1,500', '100', '1,600', 'ผ่อน', 'PHONE A', '14 ธ.ค. 2569'),
      ...row('TST0002', 'ลูกค้า ข', 'อีก 3 วันครบกำหนด', '1/5', '1,000', '-', '1,000', 'ผ่อน', 'PHONE B', '22 ธ.ค. 2569'),
      L([23, 'รายชื่อทวงค่างวด 19 ธ.ค. 2569 · ดึง 13:03 น.'], [799, 'หน้า 1/2']),
    ],
  },
  {
    lines: [
      HEAD, // a new page carries on the branch above
      ...row('TST0003', 'ลูกค้า ค', 'ครบกำหนดวันนี้', '2/6', '1,100', '-', '1,100', 'รีไฟแนนซ์', 'Refinance', '19 ธ.ค. 2569', 'เครื่องล็อกอยู่'),
      L([22, 'สาขาทดสอบสอง · 1 สัญญา']),
      HEAD,
      ...row('TST0004', 'ลูกค้า ง', 'อีก 5 วันครบกำหนด', '1/4', '1,300', '-', '1,300', 'ผ่อน', 'PHONE C', '24 ธ.ค. 2569'),
    ],
  },
];

test('dates and notices read as the POS writes them', () => {
  assert.equal(thaiDateISO('22 ธ.ค. 2569'), '2026-12-22');
  assert.equal(thaiDateISO('ไม่ใช่วันที่'), '');
  assert.equal(noticeKind('อีก 3 วันครบกำหนด'), 'upcoming');
  assert.equal(noticeKind('ครบกำหนดวันนี่'), 'today'); // a tone mark the PDF font gets wrong
  assert.equal(noticeKind('เลยกำหนด 5 วัน'), 'overdue');
});

test('the list: one row per contract, branch carried across pages', () => {
  const p = parseDueList(pages);
  assert.equal(p.printed, '19 ธ.ค. 2569');
  assert.deepEqual(
    p.rows.map((r) => [r.contract_no, r.kind, r.branch, r.due_date, r.total]),
    [
      ['TST0001', 'overdue', 'สาขาทดสอบหนึ่ง', '2026-12-14', 1600],
      ['TST0002', 'upcoming', 'สาขาทดสอบหนึ่ง', '2026-12-22', 1000],
      ['TST0003', 'today', 'สาขาทดสอบหนึ่ง', '2026-12-19', 1100],
      ['TST0004', 'upcoming', 'สาขาทดสอบสอง', '2026-12-24', 1300],
    ],
  );
  const c = p.rows[2];
  assert.equal(c.plan, 'รีไฟแนนซ์');
  assert.equal(c.note, 'เครื่องล็อกอยู่');
  assert.equal(p.rows[0].fine, 100);
  assert.equal(p.rows[1].fine, null);
});

test('import keeps only those not late yet; a sent message survives the next import', () => {
  const r = importUpcoming('a.pdf', parseDueList(pages));
  assert.deepEqual([r.rows, r.skipped], [3, 1]);
  const list = listUpcoming('2026-12-19');
  assert.deepEqual(list.map((x) => [x.contract_no, x.days]), [['TST0003', 0], ['TST0002', 3], ['TST0004', 5]]);

  const sent = setNotified(list[1].id, true);
  assert.ok(sent.notified_at);
  // the next day's file: same installment for TST0002, TST0004 gone
  const next = parseDueList([{ lines: [L([22, 'สาขาทดสอบหนึ่ง · 1 สัญญา']), HEAD, ...row('TST0002', 'ลูกค้า ข', 'อีก 2 วันครบกำหนด', '1/5', '1,000', '-', '1,000', 'ผ่อน', 'PHONE B', '22 ธ.ค. 2569')] }]);
  importUpcoming('b.pdf', next);
  const after = listUpcoming('2026-12-20');
  assert.deepEqual(after.map((x) => [x.contract_no, x.days, !!x.notified_at]), [['TST0002', 2, true]]);
  assert.equal(setNotified(after[0].id, false).notified_at, '');
  assert.throws(() => setNotified(99999, true), /ไม่พบ/);
});

test('the report lists who was messaged that day and how far ahead', () => {
  const [one] = listUpcoming('2026-12-20');
  const day = setNotified(one.id, true).notified_at.slice(0, 10);
  const got = remindedOn(day);
  assert.equal(got.length, 1);
  assert.equal(got[0].contract_no, 'TST0002');
  assert.equal(got[0].ahead, Math.round((Date.parse('2026-12-22') - Date.parse(day)) / 86400000));
  assert.deepEqual(remindedOn('2000-01-01'), []);
  setNotified(one.id, false);
});

test('the daily draft says how many were messaged', () => {
  const d = draftFromDay({
    date: '2026-12-19',
    cards: { worked: [], open: [], due: [] },
    sales: { totals: { bills: 0 } },
    tracking: { sent: [], invoicesIn: 0 },
    stock: { imports: [] },
    debts: {
      notes: [],
      reminded: [
        { name: 'ลูกค้า ค', contract_no: 'TST0003', due_date: '2026-12-19', notified_at: '2026-12-19 10:00:00' },
        { name: 'ลูกค้า ข', contract_no: 'TST0002', due_date: '2026-12-22', notified_at: '2026-12-19 10:05:00' },
      ],
    },
  });
  assert.match(d, /ติดตามทวงหนี้\n- ส่งข้อความเตือนลูกค้าที่ใกล้ครบกำหนดชำระ 2 ราย\n/);
  assert.match(d, /  • ลูกค้า ค \(TST0003\) — เตือนวันครบกำหนด \(ครบ 19 ธ\.ค\. 69\)\n/);
  assert.match(d, /  • ลูกค้า ข \(TST0002\) — เตือนก่อนครบกำหนด 3 วัน \(ครบ 22 ธ\.ค\. 69\)/);
});

test('the LINE reminder: name tidied, due date, and how many days are left', () => {
  const r = { name: 'นายลูกค้า ทดสอบ -', installment_no: '1/2', contract_no: 'TST0009', due_date: '2026-12-22', days: 3, total: 1250 };
  const t = reminderText(r);
  assert.match(t, /^เรียน คุณลูกค้า ทดสอบ\nเนื่องจากระบบแจ้งเตือนอัตโนมัติขัดข้อง/);
  assert.match(t, /ครบกำหนดชำระวันที่ 22 ธันวาคม 2569\n\(อีก 3 วันจะครบกำหนด\)\n/);
  assert.match(t, /ยอดชำระ 1,250 บาท/);
  assert.equal(daysText(0), '(ครบกำหนดวันนี้)');
  assert.equal(daysText(-2), '(เลยกำหนดมาแล้ว 2 วัน)');
});
