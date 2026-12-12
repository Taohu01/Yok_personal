// สต๊อกซัพ: reading stock lists (sheet layouts and picture text) and finding items while typing. Made-up data.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.YOK_DB = ':memory:';
const { rowsFromGrid, rowsFromGrids, rowsFromText, splitName, isColor } = await import('../parse/supplierStock.js');
const { saveStock, stockView } = await import('../supplierStock.js');
const { searchStock, pickList, mergeStock, compareStock, cheapestIds, colorWords, offersFor, brandOf } = await import('../../client/src/lib/stockSearch.js');
const { stockXlsx } = await import('../stockExport.js');

test('colour comes off the end of a name', () => {
  assert.deepEqual(splitName('PHONEX PLAY 20A 4/128GB MIDNIGHT BLACK'), { product: 'PHONEX PLAY 20A 4/128GB', color: 'MIDNIGHT BLACK' });
  assert.deepEqual(splitName('PHONEX A4 PLUS 3G GOLD'), { product: 'PHONEX A4 PLUS 3G', color: 'GOLD' });
  assert.deepEqual(splitName('Short Cable (20 cm) - Bolt Black'), { product: 'Short Cable (20 cm)', color: 'Bolt Black' });
  assert.deepEqual(splitName('PHONEX 15 128GB'), { product: 'PHONEX 15 128GB', color: '' });
  assert.deepEqual(splitName('PHONEX A57 5G, 6.7" 1080 x 2340 Super AMOLED 120Hz, RAM 8GB, ROM 256GB, BATT 5,000 mAh, Dark Blue'), { product: 'PHONEX A57 5G', color: 'Dark Blue' });
  assert.ok(isColor('DarkBlue'));
  assert.ok(!isColor('1340 x 800'));
});

test('a raw sheet: header found below a title, warehouses add up, memory and colour put back', () => {
  const grid = [
    ['รายงานสต๊อก', '', '', '', '', ''],
    ['Brand', 'CSCode', 'Item number', 'Item Description', 'Warehouse', 'Available Stock'],
    ['ACME', 'HC', 'AC-PH-A1(BK)8/256', 'PHONEX A1 5G, 6.7" LCD 120 Hz, RAM 8GB, ROM 256GB, Batt 5000 mAh, Black', 'WH_A', '10'],
    ['ACME', 'HC', 'AC-PH-A1(BK)8/256#', 'PHONEX A1 5G, 6.7" LCD 120 Hz, RAM 8GB, ROM 256GB, Batt 5000 mAh, Black', 'WH_B', '5'],
    ['ACME', 'TT', 'AC-TAB-X1(GY)4/64', '8.7”, TFT, 1340 x 800 (WXGA+), RAM 4 GB, ROM 64GB, Battery 5,100 mAh 4G', 'WH_A', '3'],
    ['Grand Total', '', '', '', '', '18'],
  ];
  const { rows } = rowsFromGrid(grid);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { code: 'AC-PH-A1(BK)8/256', product: 'PHONEX A1 5G 8/256', color: 'Black', qty: 15, price: null, retail: null, brand: 'ACME' });
  // the description opens with specs and there is no short name column: memory from the item number, colour from its code
  assert.equal(rows[1].color, 'Gray');
  assert.match(rows[1].product, /4\/64$/);
});

test('raw sheet and its pivot in one workbook: each item once, from the better sheet', () => {
  const pivot = [
    ['Sum of Available Stock', '', '', 'Warehouse', ''],
    ['Vend ItemID', 'Item number', 'Search name', 'WH_A', 'Grand Total'],
    ['V1', 'AC-PH-A1(BK)8/256', 'PHONEX A1 5G 8/256', 15, 15],
    ['V2', 'AC-PH-A2(WH)8/128', 'PHONEX A2 8/128', 4, 4],
  ];
  const raw = [
    ['Item number', 'Search name', 'Item Description', 'Available Stock'],
    ['AC-PH-A1(BK)8/256', 'PHONEX A1 5G 8/256', 'PHONEX A1 5G, 6.7" LCD 120 Hz, RAM 8GB, ROM 256GB, Batt 5000 mAh, Black', 15],
  ];
  const rows = rowsFromGrids([pivot, raw]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].product, 'PHONEX A1 5G 8/256'); // from the description sheet
  assert.deepEqual([rows[1].product, rows[1].color, rows[1].qty], ['PHONEX A2 8/128', 'White', 4]);
});

test('a price list with Thai headers', () => {
  const { rows } = rowsFromGrid([
    ['#', 'ชื่อ', 'ราคาปลีก', 'ราคาส่ง'],
    [1, 'PHONEX C5 PRO 3/32GB BLUE', '2,490.00', '1,990.00'],
  ]);
  assert.deepEqual(rows[0], { code: '', product: 'PHONEX C5 PRO 3/32GB', color: 'BLUE', qty: null, price: 1990, retail: 2490 });
});

test('text read from a picture', () => {
  const rows = rowsFromText(
    [
      '# ชื่อ   ราคาปลีก ราคาส่ง',
      '1 TABCO | PLAY 70 LTE 4/128GB 10.1 GRAY   3,999.00 3,440.00',
      '2 PHONEX 15 128GB PINK   26,700.00 24,990.00',
      '3 PHONEX A4 PLUS 3G BLACK   990.00   590.00',
      '4 PHONEX B2 4/64GB LIGHT BLUE   4599.00 4,048.00 12',
      'just a caption',
    ].join('\n'),
  );
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], { code: '', product: 'TABCO I PLAY 70 LTE 4/128GB 10.1', color: 'GRAY', qty: null, price: 3440, retail: 3999 });
  assert.equal(rows[1].product, 'PHONEX 15 128GB');
  assert.deepEqual([rows[2].price, rows[2].retail], [590, 990]);
  assert.deepEqual([rows[3].color, rows[3].qty, rows[3].price], ['LIGHT BLUE', 12, 4048]);
});

test('saving replaces that supplier only; search finds by any words', () => {
  saveStock('ซัพ ก', [{ product: 'PHONEX A57 5G 8/256', color: 'Dark Blue', qty: '79' }, { product: 'PHONEX A57 5G 8/128', color: 'Gray', qty: 0 }, { product: ' ' }]);
  saveStock('ซัพ ข', [{ product: 'PHONEX 16 Pro 256GB', color: 'Black', price: '41,900' }]);
  saveStock('ซัพ ก', [{ product: 'PHONEX A57 5G 8/256', color: 'Dark Blue', qty: 70 }, { product: 'PHONEX A57 5G 8/128', color: 'Gray', qty: 0 }]);
  const v = stockView();
  assert.deepEqual(v.suppliers.map((s) => [s.supplier, s.items]), [['ซัพ ก', 2], ['ซัพ ข', 1]]);
  assert.equal(v.items.find((i) => i.supplier === 'ซัพ ข').price, 41900);
  assert.throws(() => saveStock('', [{ product: 'x' }]), /ไม่รู้ว่าเป็นสต๊อก/);

  const items = pickList(v.items, [{ product: 'ฟิล์มกระจก', supplier: 'ซัพ ค' }, { product: 'PHONEX 16 Pro 256GB', supplier: 'ซัพ ข' }]);
  assert.equal(items.length, 4); // the past order already in stock isn't listed twice
  assert.deepEqual(searchStock(items, 'a57').map((i) => i.qty), [70, 0]); // in stock first
  assert.equal(searchStock(items, '16pro')[0].product, 'PHONEX 16 Pro 256GB');
  assert.equal(searchStock(items, '256 dark')[0].color, 'Dark Blue');
  assert.equal(searchStock(items, 'ฟิล์ม')[0].history, true);
  assert.deepEqual(searchStock(items, 'a'), []);
});

test('a price list picture with plain numbers, tails and section rows', async () => {
  const { rowsFromText: read } = await import('../parse/supplierStock.js');
  const rows = read(
    [
      'SHOPTELECOM',
      'x1aomi   phones Redmi   pl   sl',
      'PHONEX Redmi A7 3+64 Black w/std   4,499   3,961',
      'PHONEX Note 17 5G 8+256 Purple w/std   12,999   11.311',
      'KEYPAD HUG DARK-COFFEE (i]una)   1,290   780',
      'TABCO STAR S2 TABLET 10.1 BLACK   3,599 | 2,290 |',
      'ITABCO STAR S2 TABLET 10.1 SILVER   3,599   2,290',
      'PAD 2 (Wifi) 9.7 4+64 Gray w/std   5,999   5,279',
      '162 PHONEX V80 FE 5G 6/256GB ADP SPARKLING GOLD   19 999 00 17 400 00',
      '146 PHONEX POP 20C 4/64GB LUNAR TITANIUM   429900 3,827.00',
      'Free delivery 15,000 baht up',
      'open 8.30-17.30 Mon-Sat',
    ].join('\n'),
  );
  assert.deepEqual(
    rows.map((r) => [r.product, r.color, r.price, r.retail]),
    [
      ['PHONEX Redmi A7 3+64 w/std', 'Black', 3961, 4499],
      ['PHONEX Note 17 5G 8+256 w/std', 'Purple', 11311, 12999],
      ['KEYPAD HUG', 'DARK-COFFEE', 780, 1290],
      ['TABCO STAR S2 TABLET 10.1', 'BLACK', 2290, 3599],
      ['TABCO STAR S2 TABLET 10.1', 'SILVER', 2290, 3599],
      ['PAD 2 (Wifi) 9.7 4+64 w/std', 'Gray', 5279, 5999],
      ['PHONEX V80 FE 5G 6/256GB ADP', 'SPARKLING GOLD', 17400, 19999],
      ['PHONEX POP 20C 4/64GB', 'LUNAR TITANIUM', 3827, 4299],
    ],
  );
});

test('whose list: the name on the picture, else the file name', async () => {
  const { supplierFromText, supplierFromFilename } = await import('../parse/supplierStock.js');
  const pic = 'ABTELECOM\nCO.TH\nPHONEX A7 3+64 Black   4,499   3,961';
  assert.equal(supplierFromText(pic, []), 'ABTELECOM');
  assert.equal(supplierFromText(pic, ['AB Telecom', 'อื่น']), 'AB Telecom');
  assert.equal(supplierFromText('1 PHONEX A4 BLACK   990.00   590.00', ['AB Telecom']), '');
  assert.equal(supplierFromFilename('distrib2.xlsx', []), 'DISTRIB');
  assert.equal(supplierFromFilename('Distrib (1).xlsx', ['DISTRIB']), 'DISTRIB');
  assert.equal(supplierFromFilename('stock_ซัพ ก_11-12.xlsx', ['ซัพ ก']), 'ซัพ ก');
});

test('a list with brands replaces only those brands of that supplier', () => {
  saveStock('ซัพ ง', [{ product: 'Adapter 20W', brand: 'acme' }, { product: 'Case', brand: 'ACME' }]);
  saveStock('ซัพ ง', [{ product: 'Phone A1', brand: 'Zeta' }]);
  assert.deepEqual(stockView().suppliers.find((s) => s.supplier === 'ซัพ ง').items, 3);
  const r = saveStock('ซัพ ง', [{ product: 'Adapter 30W', brand: 'ACME' }]);
  assert.deepEqual([r.replaced, r.brands], [2, ['ACME']]);
  assert.deepEqual(stockView().items.filter((i) => i.supplier === 'ซัพ ง').map((i) => i.product), ['Adapter 30W', 'Phone A1']);
  // no brands: the whole list goes
  saveStock('ซัพ ง', [{ product: 'Only this' }]);
  assert.equal(stockView().suppliers.find((s) => s.supplier === 'ซัพ ง').items, 1);
});

test('export merges every supplier into one list without names', async () => {
  const items = [
    { supplier: 'ซัพ ก', product: 'PHONEX A5 4/64', color: 'Black', qty: 3, price: 2500, retail: 2990 },
    { supplier: 'ซัพ ข', product: 'Phonex A5 4/64', color: 'black', qty: 2, price: 2400, retail: 3100 },
    { supplier: 'ซัพ ข', product: 'PHONEX A5 4/64', color: 'Blue', qty: 0, price: 2400 },
    { supplier: 'ซัพ ค', product: 'PHONEX A3', color: '', qty: null, price: 1500 },
  ];
  const lines = mergeStock(items);
  assert.deepEqual(lines.map((l) => [l.product, l.color, l.qty, l.price, l.retail]), [
    ['PHONEX A3', '', null, 1500, null],
    ['PHONEX A5 4/64', 'Black', 5, 2400, 2990],
  ]);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await stockXlsx(items, { prices: false }));
  const text = JSON.stringify(wb.worksheets[0].getSheetValues());
  assert.ok(text.includes('PHONEX A5 4/64') && !text.includes('ซัพ') && !text.includes('ราคาส่ง'));
});

test('the same model at several suppliers lines up cheapest first', () => {
  const items = [
    { id: 1, supplier: 'ซัพ ก', product: 'Samsung Galaxy A5 4+64 w/std', color: 'Black', qty: 2, price: 4900 },
    { id: 2, supplier: 'ซัพ ข', product: 'GALAXY A5 4/64GB', color: 'black', qty: 1, price: 4700 },
    { id: 3, supplier: 'ซัพ ค', product: 'Galaxy A5 4/64', color: 'BLACK', qty: 0, price: 4500 },
    { id: 4, supplier: 'ซัพ ค', product: 'Galaxy A5 4/64', color: 'Blue', qty: 5, price: 4500 },
  ];
  const [black, blue] = compareStock(items).sort((a, b) => b.offers.length - a.offers.length);
  assert.deepEqual(black.offers.map((o) => o.supplier), ['ซัพ ค', 'ซัพ ข', 'ซัพ ก']);
  assert.equal(black.best, 'ซัพ ข'); // the cheapest one is sold out
  assert.equal(black.spread, 200);
  assert.equal(blue.offers.length, 1);
  assert.deepEqual([...cheapestIds(items)], [2]);
});

test('colours written differently still pair up', () => {
  assert.deepEqual(colorWords('สีดำ'), ['black']);
  assert.deepEqual(colorWords('Grey'), colorWords('เทา'));
  assert.deepEqual(colorWords('Midnight-Black'), ['black', 'midnight']);
  const items = [
    { id: 1, supplier: 'ซัพ ก', product: 'Phonex A5 4/64', color: 'Violet', qty: 2, price: 4900 },
    { id: 2, supplier: 'ซัพ ข', product: 'PHONEX A5 4/64', color: 'Light Violet', qty: 1, price: 4700 },
    { id: 3, supplier: 'ซัพ ข', product: 'Phonex A5 4/64', color: 'ดำ', qty: 1, price: 4700 },
    { id: 4, supplier: 'ซัพ ก', product: 'Phonex A5 4/64', color: 'Black', qty: 3, price: 4800 },
    // one supplier sells Blue and Light Blue: two colours, not one
    { id: 5, supplier: 'ซัพ ก', product: 'Phonex A9', color: 'Blue', qty: 1, price: 6000 },
    { id: 6, supplier: 'ซัพ ก', product: 'Phonex A9', color: 'Light Blue', qty: 1, price: 6000 },
    { id: 7, supplier: 'ซัพ ข', product: 'Phonex A9', color: 'Blue', qty: 1, price: 5900 },
  ];
  const got = compareStock(items).map((g) => [g.product, g.color, g.offers.map((o) => o.id).join(',')]);
  assert.deepEqual(got, [
    ['Phonex A5 4/64', 'Black', '3,4'],
    ['Phonex A5 4/64', 'Light Violet', '2,1'],
    ['Phonex A9', 'Blue', '7,5'],
    ['Phonex A9', 'Light Blue', '6'],
  ]);
  assert.equal(mergeStock(items).find((l) => l.color === 'Light Violet').qty, 3);
});

test('one model written with or without chip, battery and charger specs', () => {
  const items = [
    { id: 1, supplier: 'ซัพ ก', product: 'PHONEX HOT 7 4/128GB G100U 6000MAH 45W', color: 'DIVE BLUE', qty: 1, price: 5046 },
    { id: 2, supplier: 'ซัพ ข', product: 'Phonex Hot 7 4+128 w/std', color: 'Dive Blue', qty: 2, price: 5045 },
    { id: 3, supplier: 'ซัพ ค', product: 'PHONEX HOT 7 4/128GB ADP', color: 'Blue', qty: 1, price: 5100 },
    // the colour left in the name: still a colour, not "every colour of the model"
    { id: 4, supplier: 'ซัพ ก', product: 'PHONEX HOT 7 4/128GB G100U 6000MAH 45W QUIET VIOLET', color: '', qty: 1, price: 5046 },
    { id: 5, supplier: 'ซัพ ข', product: 'Phonex Hot 7 4+128 w/std', color: 'Quiet Violet', qty: 1, price: 5045 },
    // 5G is another model
    { id: 6, supplier: 'ซัพ ค', product: 'PHONEX HOT 7 5G 4/128GB', color: 'Dive Blue', qty: 1, price: 6000 },
  ];
  const got = compareStock(items).map((g) => [g.product, g.color, g.offers.map((o) => o.id).join(',')]);
  assert.deepEqual(got, [
    ['Phonex Hot 7 4+128 w/std', 'DIVE BLUE', '2,1,3'],
    ['Phonex Hot 7 4+128 w/std', 'Quiet Violet', '5,4'],
    ['PHONEX HOT 7 5G 4/128GB', 'Dive Blue', '6'],
  ]);
  assert.deepEqual(splitName('PHONEX SMART 2 4/128GB G81U 7500MAH 45W SHADOW BLACK ~~'), { product: 'PHONEX SMART 2 4/128GB G81U 7500MAH 45W', color: 'SHADOW BLACK' });
  assert.deepEqual(splitName('Phonex Hot 7 4+128 Dive Blue w/std'), { product: 'Phonex Hot 7 4+128 w/std', color: 'Dive Blue' });
});

test('the supplier box offers whoever has the model, cheapest first', () => {
  const items = [
    { supplier: 'ซัพ ก', product: 'Phonex A5 4/64', color: 'Black', qty: 2, price: 4900 },
    { supplier: 'ซัพ ข', product: 'PHONEX A5 4+64 w/std', color: 'ดำ', qty: 1, price: 4700 },
    { supplier: 'ซัพ ค', product: 'Phonex A5 4/64', color: 'Blue', qty: 1, price: 4500 },
  ];
  assert.deepEqual(offersFor(items, 'Phonex A5 4/64', 'Black').map((o) => [o.supplier, o.price, !!o.best]), [['ซัพ ข', 4700, true], ['ซัพ ก', 4900, false]]);
  assert.equal(offersFor(items, 'Phonex A5 4/64', '').length, 3);
  assert.deepEqual(offersFor(items, '', ''), []);
});

test('export lines carry a brand, grouped by brand', () => {
  assert.equal(brandOf('GALAXY A57 5G 8/256'), 'SAMSUNG');
  assert.equal(brandOf('iPhone 17 256GB'), 'APPLE');
  assert.equal(brandOf('XMI Redmi Note 15 8+256'), 'XIAOMI');
  assert.equal(brandOf('5G A07 6/128'), 'SAMSUNG');
  assert.equal(brandOf('Phonex A5', 'acme'), 'ACME');
  assert.equal(brandOf('Phonex A5'), '');
  const lines = mergeStock([
    { product: 'VIVO Y29 8/256', qty: 1 },
    { product: 'Phonex A5', qty: 1 },
    { product: 'OPPO A6 4/128', qty: 1 },
  ]);
  assert.deepEqual(lines.map((l) => l.brand), ['OPPO', 'VIVO', '']);
});
