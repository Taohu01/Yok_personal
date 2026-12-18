// ติดตามสินค้า: which send-outs the page and its PDF show (made-up send-outs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byCourier, courierOf, firstDay, shipmentsInView, withParcels } from '../../client/src/lib/trackFilter.js';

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

test('a parcel number added on a later day puts the box on that day\'s sheet', () => {
  const p = (tracking, at) => ({ tracking, created_at: `${at} 14:00:00` });
  const late = { id: 7, created_at: '2030-02-01 19:00:00', state: '', customer_name: 'สาขาเจ็ด', parcels: [p('800000000007', '2030-02-02')] };
  const two = { id: 8, created_at: '2030-01-30 09:00:00', state: '', customer_name: 'สาขาแปด', parcels: [p('800000000081', '2030-01-30'), p('800000000082', '2030-02-02')] };
  const list = [late, two];
  const day = { from: '2030-02-02' };
  const rows = withParcels(shipmentsInView(list, day), day);
  assert.deepEqual(rows.map((r) => [r.id, r.parcels.map((x) => x.tracking)]).sort((a, b) => a[0] - b[0]), [[7, ['800000000007']], [8, ['800000000082']]]);
  // the day it was made has no box for it
  const made = { from: '2030-02-01' };
  assert.deepEqual(withParcels(shipmentsInView(list, made), made), []);
  assert.deepEqual(withParcels(shipmentsInView(list, { from: '2030-01-30' }), { from: '2030-01-30' }).map((r) => r.parcels.length), [1]);
});

test('Thailand Post numbers get their own part of the sheet', () => {
  assert.equal(courierOf('EX123456789TH'), 'thaipost');
  assert.equal(courierOf('800000000001'), 'jt');
  const rows = [
    { id: 1, customer_name: 'สาขาหนึ่ง', parcels: [{ tracking: '800000000001' }, { tracking: 'EX123456789TH' }] },
    { id: 2, customer_name: 'สาขาสอง', parcels: [{ tracking: '800000000002' }] },
  ];
  const g = byCourier(rows);
  assert.deepEqual(g.map((x) => [x.courier, x.rows.map((r) => r.id)]), [['jt', [1, 2]], ['thaipost', [1]]]);
  assert.deepEqual(g[1].rows[0].parcels.map((p) => p.tracking), ['EX123456789TH']);
});
