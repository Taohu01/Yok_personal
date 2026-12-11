// ติดตามสินค้า: which send-outs the page and its PDF show (made-up send-outs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstDay, shipmentsInView, withParcels } from '../../client/src/lib/trackFilter.js';

const s = (id, day, state, parcels = ['800000000001'], name = `สาขา ${id}`) => ({ id, created_at: `${day} 10:00:00`, state, customer_name: name, parcels: parcels.map((tracking) => ({ tracking })) });
const list = [s(1, '2026-12-10', 'delivered'), s(2, '2026-12-11', 'moving'), s(3, '2026-12-11', 'none', []), s(4, '2026-12-09', 'moving')];
const ids = (xs) => xs.map((x) => x.id);

test('without dates the tab picks by status', () => {
  assert.deepEqual(ids(shipmentsInView(list, { show: 'active' })), [2, 3, 4]);
  assert.deepEqual(ids(shipmentsInView(list, { show: 'done' })), [1]);
  assert.equal(shipmentsInView(list, { show: 'all' }).length, 4);
});

test('a day or a range takes every status', () => {
  assert.deepEqual(ids(shipmentsInView(list, { from: '2026-12-11' })), [2, 3]);
  assert.deepEqual(ids(shipmentsInView(list, { from: '2026-12-10', to: '2026-12-11' })), [1, 2, 3]);
});

test('the PDF keeps only branches with parcel numbers, oldest day first', () => {
  assert.deepEqual(ids(withParcels(list)), [4, 1, 2]);
});

test('a sheet of several days starts on today, else its latest day', () => {
  const r = (day) => ({ day });
  assert.equal(firstDay([r('2026-12-10'), r('2026-12-11'), r('')], '2026-12-11'), '2026-12-11');
  assert.equal(firstDay([r('2026-12-09'), r('2026-12-10')], '2026-12-11'), '2026-12-10');
  assert.equal(firstDay([r('2026-12-10'), r('2026-12-10')], '2026-12-11'), 'all', 'one day only: nothing to pick');
  assert.equal(firstDay([r(''), r('')], '2026-12-11'), 'all');
});
