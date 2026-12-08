// การ์ดงาน: which cards are due and how the due date reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueCards, dueInfo, isDue } from '../../client/src/lib/due.js';

const today = '2026-12-10';
const card = (id, due_date, status = 'doing') => ({ id, title: `งาน ${id}`, due_date, status });

test('due date reads as overdue / today / tomorrow / later', () => {
  assert.equal(dueInfo(card(1, ''), today), null);
  assert.deepEqual(dueInfo(card(1, '2026-12-07'), today), { tone: 'late', text: 'เลยกำหนด 3 วัน', title: 'ครบกำหนด 7 ธ.ค. 69' });
  assert.equal(dueInfo(card(1, '2026-12-10'), today).tone, 'today');
  assert.equal(dueInfo(card(1, '2026-12-11'), today).text, 'ครบกำหนดพรุ่งนี้');
  assert.equal(dueInfo(card(1, '2026-12-20'), today).title, 'อีก 10 วัน');
  assert.equal(dueInfo(card(1, '2026-12-07', 'done'), today).tone, 'quiet', 'done cards never warn');
});

test('only unfinished cards due today or earlier are warned about, oldest first', () => {
  const list = [card(1, '2026-12-10'), card(2, '2026-12-01'), card(3, '2026-12-11'), card(4, '2026-12-05', 'done'), card(5, '')];
  assert.deepEqual(dueCards(list, today).map((c) => c.id), [2, 1]);
  assert.equal(isDue(card(3, '2026-12-11'), '2026-12-11'), true, 'rolls over with the date');
});
