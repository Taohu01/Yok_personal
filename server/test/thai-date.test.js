// The date box on ติดตามสินค้า: dates typed in Thai, years in พ.ศ. or ค.ศ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSlash, parseThaiDate, thaiInputDate } from '../../client/src/lib/thai.js';

const today = new Date(2026, 11, 1); // 1 ธ.ค. 2569

test('typed dates: numbers or Thai month names, พ.ศ. or ค.ศ.', () => {
  for (const s of ['1/12/69', '01/12/2569', '1-12-2026', '1.12.2569', '1 12 2569', '1 ธ.ค. 69', '1 ธค 2569', '1 ธันวาคม 2569', '1 ธัน'])
    assert.equal(parseThaiDate(s, today), '2026-12-01', s);
  assert.equal(parseThaiDate('30/11', today), '2026-11-30', 'no year = this year');
  assert.equal(parseThaiDate('29/2/2567', today), '2024-02-29');
});

test('not a date: null; empty: cleared', () => {
  for (const s of ['31/11/69', '29/2/69', '0/1/69', '1/13/69', 'abc', '1 ธอ 69']) assert.equal(parseThaiDate(s, today), null, s);
  assert.equal(parseThaiDate('  ', today), '');
});

test('shown back in the box as d/m/พ.ศ.', () => {
  assert.equal(thaiInputDate('2026-12-01'), '1/12/2569');
  assert.equal(parseThaiDate(thaiInputDate('2026-01-09'), today), '2026-01-09');
  assert.equal(thaiInputDate(''), '');
});

test('slashes appear by themselves while typing digits', () => {
  // type 0 1 1 2 2 5 6 9 one key at a time
  let box = '';
  for (const key of '01122569') box = autoSlash(box, box + key);
  assert.equal(box, '01/12/2569');
  assert.equal(parseThaiDate(box, today), '2026-12-01');

  assert.equal(autoSlash('1/', '1/12'), '1/12/', 'one-digit day typed with its own slash');
  assert.equal(autoSlash('01/', '01//'), '01/', 'a "/" typed after the automatic one is dropped');
  assert.equal(autoSlash('01/', '01'), '01', 'deleting the slash leaves it deleted');
  assert.equal(autoSlash('1', '1 '), '1 ', 'Thai month names still typed as before');
  assert.equal(autoSlash('01/12/256', '01/12/2569'), '01/12/2569');
});

test('digits only, slashes left out', () => {
  assert.equal(parseThaiDate('01122569', today), '2026-12-01');
  assert.equal(parseThaiDate('011269', today), '2026-12-01');
});
