// Price posters: panels found in the picture, then each row read in English and Thai put together. Made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorGroups, fixModel, rowsFromPoster } from '../parse/poster.js';
import { findPanels } from '../../client/src/lib/panels.js';

test('colours run together, some with their own price', () => {
  assert.deepEqual(colorGroups('ม่วง5890ดํา'), [{ colors: ['ม่วง'], price: 5890 }, { colors: ['ดำ'], price: null }]);
  assert.deepEqual(colorGroups('เงินน้าเงินเข้ม'), [{ colors: ['เงิน', 'น้ำเงินเข้ม'], price: null }]);
  assert.deepEqual(colorGroups('ฬาชมพูเทา'), [{ colors: ['ฟ้า', 'ชมพู', 'เทา'], price: null }]);
});

test('model numbers as the English reading slips on them', () => {
  assert.equal(fixModel('AQ7**'), 'A07');
  assert.equal(fixModel('Al7'), 'A17');
  assert.equal(fixModel('[1Phone 16 Pro'), 'iPhone 16 Pro');
  assert.equal(fixModel('Renol6F'), 'Reno16F');
  assert.equal(fixModel('826 Ultre', 'Samsung'), 'S26 Ultra');
  assert.equal(fixModel('15 nsasuu'), '15');
});

test('rows: brand heading, network, memory, colours, price, sold out', () => {
  const rows = rowsFromPoster([
    { eng: 'Phonex', tha: '' },
    { eng: '5G A07** 6/128 3129589061 5,850', tha: '5๐ ภ07+** 6/128 ม่วง5890ดํา 5,850' },
    { eng: '4G A17 4/128 an 4,920', tha: '46 ภ17 4/128 ดํา 4,920' },
    { eng: '5G A17 8/256 Wan uUA', tha: '56 ภ17 8/256 ฬาดํา หมด' },
  ]);
  assert.deepEqual(
    rows.map((r) => [r.product, r.color, r.price, r.qty]),
    [
      ['A07 5G 6/128', 'ม่วง', 5890, null],
      ['A07 5G 6/128', 'ดำ', 5850, null],
      ['A17 4/128', 'ดำ', 4920, null],
      ['A17 5G 8/256', 'ฟ้า', null, 0],
      ['A17 5G 8/256', 'ดำ', null, 0],
    ],
  );
});

test('panels: two boxes with a light gutter; an ordinary table is not split', () => {
  const w = 600, h = 400;
  const img = (lines) => {
    const g = new Uint8Array(w * h).fill(255);
    for (const x of lines) for (let y = 40; y < h; y++) g[y * w + x] = 0;
    return g;
  };
  assert.deepEqual(findPanels(img([5, 290, 291, 305, 306, 594]), w, h), { top: 40, panels: [[0, 290], [306, 600]] });
  assert.equal(findPanels(img([5, 200, 400, 594]), w, h), null);
});
