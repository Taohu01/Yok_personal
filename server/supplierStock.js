// สต๊อกซัพ: drop in suppliers' stock lists (Excel / CSV / pictures, several at once). Each file's
// supplier is worked out on its own and the list goes straight into the database, replacing that
// supplier's previous one. The order sheet offers these items while typing a product.
//
// Whose list:  Excel / CSV -> the file name ("distrib2.xlsx" -> DISTRIB)
//              picture     -> the shop name printed on it ("ACMETEL" logo), else the supplier set
//                             for pictures without a name (one supplier always sends those)
// Replacing:   a sheet with a Brand column replaces only those brands of that supplier (the Apple
//              file and the Samsung file of one distributor live side by side); otherwise the
//              supplier's whole list. Files of one supplier sent together are added up first.
import { db } from './db.js';
import { csvToGrid, decodeText, excelGrids, fileKind } from './parse/grid.js';
import { rowsFromGrids, rowsFromText, supplierFromFilename, supplierFromText } from './parse/supplierStock.js';
import { isImage, ocrImage, ocrLines } from './ocr.js';
import { rowsFromPoster } from './parse/poster.js';
import { utf8Name } from './files.js';
import { poSettings } from './purchase.js';
import { capture } from './reportShot.js';
import { stockXlsx } from './stockExport.js';
import { thaiDate } from './export.js';

const err = (message, status = 400) => Object.assign(new Error(message), { status });
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const numOrNull = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[,\s฿]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const sameName = (a, b) => clean(a, 80).toLowerCase() === clean(b, 80).toLowerCase();

// settings of this page, next to the order sheet's in po_settings
const getSetting = (k) => db.prepare('SELECT value FROM po_settings WHERE key = ?').get(k)?.value || '';
const putSetting = (k, v) => db.prepare('INSERT INTO po_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
export const stockSettings = () => ({ unnamed: getSetting('stock_unnamed') });
export function saveStockSettings({ unnamed } = {}) {
  if (unnamed !== undefined) putSetting('stock_unnamed', clean(unnamed, 80));
  return stockSettings();
}

/** Names to recognise: the order sheet's supplier list plus everyone who already has stock. */
export function knownSuppliers() {
  const stocked = db.prepare('SELECT DISTINCT supplier FROM supplier_stock').all().map((r) => r.supplier);
  return [...new Set([...poSettings().suppliers, ...stocked])];
}

/** Replaces the supplier's list (or only the brands in `rows`, when every row has a brand). */
export function saveStock(supplier, rows, source = '') {
  const sup = clean(supplier, 80);
  if (!sup) throw err('ไม่รู้ว่าเป็นสต๊อกของซัพไหน');
  const list = (Array.isArray(rows) ? rows : [])
    .map((r) => ({
      code: clean(r.code, 80),
      product: clean(r.product, 200),
      color: clean(r.color, 60),
      brand: clean(r.brand, 40).toUpperCase(),
      qty: numOrNull(r.qty) === null ? null : Math.round(numOrNull(r.qty)),
      price: numOrNull(r.price),
      retail: numOrNull(r.retail),
    }))
    .filter((r) => r.product);
  if (!list.length) throw err('ไม่มีรายการให้บันทึก');
  const brands = list.every((r) => r.brand) ? [...new Set(list.map((r) => r.brand))] : null;
  const ins = db.prepare('INSERT INTO supplier_stock (supplier, code, product, color, brand, qty, price, retail, source) VALUES (?,?,?,?,?,?,?,?,?)');
  let removed;
  db.exec('BEGIN');
  try {
    removed = brands
      ? db.prepare(`DELETE FROM supplier_stock WHERE supplier = ? AND brand IN (${brands.map(() => '?').join(',')})`).run(sup, ...brands).changes
      : db.prepare('DELETE FROM supplier_stock WHERE supplier = ?').run(sup).changes;
    for (const r of list) ins.run(sup, r.code, r.product, r.color, r.brand, r.qty, r.price, r.retail, clean(source, 200));
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { supplier: sup, saved: list.length, replaced: Number(removed), brands: brands || [] };
}

/** The Thai reading of each English line: the one that overlaps it most top to bottom. */
function pairLines(eng, tha) {
  return eng.map((e) => {
    let best = null;
    let most = 0;
    for (const t of tha) {
      const over = Math.min(e.y1, t.y1) - Math.max(e.y0, t.y0);
      if (over > most) [best, most] = [t, over];
    }
    return { eng: e.text, tha: best && most > (e.y1 - e.y0) * 0.4 ? best.text : '' };
  });
}

/** One uploaded file -> { rows, supplier, how } (how = where the supplier's name came from). */
async function readOne(f, name, known, unnamed) {
  if (isImage(name, f.mimetype) && /\.panels\.png$/i.test(name)) {
    // a poster the page has stacked panel by panel: read in English and in Thai, line by line
    const [eng, tha] = [await ocrLines(f.buffer, { langs: ['eng'], psm: '6' }), await ocrLines(f.buffer, { langs: ['tha'], psm: '6' })];
    const rows = rowsFromPoster(pairLines(eng, tha));
    const printed = supplierFromText(eng.map((l) => l.text).join('\n'), known);
    const match = printed && known.find((k) => sameName(k, printed));
    if (printed) return { rows, supplier: match || printed, how: 'ชื่อในรูป' };
    return { rows, supplier: unnamed, how: 'รูปที่ไม่มีชื่อ' };
  }
  if (isImage(name, f.mimetype)) {
    // psm 4 reads most lists best, but where the prices sit far right of the names it splits each
    // line in two and finds nothing; psm 6 keeps those lines whole. Whichever finds more rows wins.
    const text = await ocrImage(f.buffer, { langs: ['eng'], psm: '4' });
    const whole = await ocrImage(f.buffer, { langs: ['eng'], psm: '6' });
    const [a, b] = [rowsFromText(text), rowsFromText(whole)];
    const rows = b.length > a.length ? b : a;
    const printed = supplierFromText(text, known) || supplierFromText(whole, known);
    const match = printed && known.find((k) => sameName(k, printed));
    if (printed) return { rows, supplier: match || printed, how: 'ชื่อในรูป' };
    return { rows, supplier: unnamed, how: 'รูปที่ไม่มีชื่อ' };
  }
  let rows;
  if (/\.txt$/i.test(name)) rows = rowsFromText(decodeText(f.buffer));
  else if (fileKind(name) === 'csv') rows = rowsFromGrids([csvToGrid(f.buffer)]);
  else if (fileKind(name) === 'excel') rows = rowsFromGrids(excelGrids(f.buffer));
  else throw err('ใช้ได้เฉพาะรูป (PNG, JPG) หรือไฟล์ Excel / CSV');
  return { rows, supplier: supplierFromFilename(name, known), how: 'ชื่อไฟล์' };
}

/**
 * Reads every file, works out whose it is and saves it. `supplier` (optional) puts every file under
 * that name instead. Returns what happened to each file.
 */
export async function importStock(files, { supplier = '' } = {}) {
  const known = knownSuppliers();
  const unnamed = stockSettings().unnamed;
  const files_ = [];
  for (const f of files) {
    const raw = utf8Name(f);
    const name = raw.replace(/\.panels(\.png)$/i, '$1'); // the page's mark for a stacked poster
    try {
      const r = await readOne(f, raw, known, unnamed);
      if (supplier.trim()) Object.assign(r, { supplier: supplier.trim(), how: 'เลือกเอง' });
      if (!r.rows.length) files_.push({ filename: name, error: 'ไม่เจอรายการสินค้าในไฟล์นี้' });
      else if (!r.supplier) files_.push({ filename: name, items: r.rows.length, error: 'รูปนี้ไม่มีชื่อซัพ ตั้งก่อนว่ารูปที่ไม่มีชื่อเป็นของซัพไหน แล้วนำเข้าใหม่' });
      else files_.push({ filename: name, ...r });
    } catch (e) {
      if (e.status === 503) throw e;
      files_.push({ filename: name, error: e.message || 'อ่านไฟล์ไม่สำเร็จ' });
    }
  }
  // files of the same supplier sent together are one list
  const groups = new Map();
  for (const f of files_.filter((x) => !x.error)) {
    const k = f.supplier.toLowerCase();
    const g = groups.get(k) || { supplier: f.supplier, rows: [], names: [] };
    g.rows.push(...f.rows);
    g.names.push(f.filename);
    groups.set(k, g);
  }
  const saved = [];
  for (const g of groups.values()) saved.push(saveStock(g.supplier, g.rows, g.names.join(', ')));
  return {
    files: files_.map(({ rows, ...f }) => ({ ...f, items: f.items ?? rows?.length ?? 0 })),
    saved,
  };
}

export function stockView() {
  return {
    settings: stockSettings(),
    suppliers: db
      .prepare(
        "SELECT supplier, COUNT(*) AS items, SUM(qty) AS qty, MAX(imported_at) AS imported_at, MAX(source) AS source, GROUP_CONCAT(DISTINCT NULLIF(brand, '')) AS brands FROM supplier_stock GROUP BY supplier ORDER BY supplier",
      )
      .all(),
    items: db.prepare('SELECT id, supplier, code, product, color, brand, qty, price, retail FROM supplier_stock ORDER BY product, color, supplier').all(),
  };
}

export function supplierStockRoutes(app, upload) {
  const safe = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message || 'เกิดข้อผิดพลาด' });
    }
  };
  app.get('/api/supplier-stock', (req, res) => res.json(stockView()));
  app.post('/api/supplier-stock/import', upload.array('files', 20), safe(async (req, res) => {
    if (!req.files?.length) throw err('เลือกไฟล์สต๊อกก่อน');
    res.json(await importStock(req.files, { supplier: String(req.body?.supplier || '') }));
  }));
  // every supplier's stock as one list without supplier names (?price=0 leaves the prices out)
  app.get('/api/supplier-stock/export.:fmt', safe(async (req, res) => {
    const fmt = req.params.fmt;
    if (!['xlsx', 'pdf'].includes(fmt)) throw err('ส่งออกได้เฉพาะ .xlsx และ .pdf', 404);
    const prices = req.query.price !== '0';
    const items = db.prepare('SELECT product, color, brand, qty, price, retail FROM supplier_stock').all();
    if (!items.length) throw err('ยังไม่มีสต๊อกซัพ');
    const buf = fmt === 'xlsx'
      ? await stockXlsx(items, { prices })
      : await capture(`http://127.0.0.1:${req.socket.localPort}/purchase/stock-report?price=${prices ? 1 : 0}`, 'pdf', { width: 800 });
    const name = `สต๊อกสินค้า-${thaiDate().replace(/\//g, '.')}.${fmt}`;
    res.setHeader('Content-Type', fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="stock.${fmt}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(buf);
  }));
  app.put('/api/supplier-stock/settings', safe((req, res) => res.json(saveStockSettings(req.body))));
  app.delete('/api/supplier-stock', safe((req, res) => {
    const r = db.prepare('DELETE FROM supplier_stock WHERE supplier = ?').run(clean(req.query.supplier, 80));
    if (!r.changes) throw err('ไม่พบสต๊อกของซัพนี้', 404);
    res.status(204).end();
  }));
}
