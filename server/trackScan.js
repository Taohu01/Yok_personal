// ติดตามสินค้า: tracking numbers from a picture (OCR) or spreadsheet of the courier sheet.
// Step 1 (scan) reads the rows and guesses the customer of each; nothing is saved.
// Step 2 (apply) saves the rows the person confirmed: numbers of one customer go into one send-out.
import { db } from './db.js';
import { csvToGrid, decodeText, excelGrids, fileKind } from './parse/grid.js';
import { matchCustomer, normName, rowsFromGrid, rowsFromText } from './parse/trackSheet.js';
import { isImage, ocrImage } from './ocr.js';
import { addParcels, customerKey, ship, splitTrackings, view } from './tracking.js';

const RECENT_DAYS = 14; // a send-out this recent can still take more boxes
const fail = (res, status, message) => res.status(status).json({ error: message });
const utf8Name = (f) => Buffer.from(f.originalname, 'latin1').toString('utf8');
const keyOf = (c) => customerKey(c.customer_no, c.customer_name);

/** Where a scanned number can go: a customer's invoices waiting for a number, or a recent send-out. */
export function targets(v = view()) {
  const cutoff = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
  return {
    pending: v.pending.map((g) => ({ target: `p:${g.key}`, key: g.key, customer_no: g.customer_no, customer_name: g.customer_name, invoices: g.invoices.length, qty: g.qty })),
    shipments: v.shipments
      .filter((s) => s.created_at.slice(0, 10) >= cutoff)
      .map((s) => ({ target: `s:${s.id}`, key: keyOf(s), customer_no: s.customer_no, customer_name: s.customer_name, created_at: s.created_at, parcels: s.parcels.length, note: s.note })),
  };
}

function aliases() {
  return new Map(db.prepare('SELECT alias, customer_no, customer_name FROM track_aliases').all().map((a) => [a.alias, customerKey(a.customer_no, a.customer_name)]));
}

/** Rows read off the sheet -> the same rows with a suggested target ('' = skip) and why. */
export function plan(rows) {
  const t = targets();
  const known = new Map(db.prepare('SELECT p.tracking, s.customer_name FROM track_parcels p JOIN track_shipments s ON s.id = p.shipment_id').all().map((r) => [r.tracking, r.customer_name]));
  // one entry per customer; waiting invoices win over an earlier send-out of the same customer
  const byKey = new Map();
  for (const s of t.shipments) if (!byKey.has(s.key)) byKey.set(s.key, s);
  for (const p of t.pending) byKey.set(p.key, p);
  const customers = [...byKey.values()];
  const names = aliases();
  const out = rows.map((r) => {
    if (known.has(r.tracking)) return { ...r, target: '', status: 'exists', why: `มีอยู่แล้ว (${known.get(r.tracking) || 'ไม่ระบุสาขา'})` };
    const m = matchCustomer(r.name, customers, names, keyOf);
    if (!m) return { ...r, target: '', status: 'unknown', why: r.name ? 'ไม่รู้ว่าเป็นสาขาไหน เลือกเอง' : 'ไม่มีชื่อสาขา เลือกเอง' };
    return { ...r, target: m.customer.target, status: m.by === 'alias' || m.score >= 0.9 ? 'sure' : 'guess', score: Math.round(m.score * 100) / 100 };
  });
  return { rows: out, ...t };
}

/**
 * Saves confirmed rows [{ tracking, name, target }]: each customer's numbers become one send-out
 * (or are added to the chosen recent one). The sheet name is remembered for that customer.
 */
export function apply(rows) {
  const v = view();
  const t = targets(v);
  const all = new Map([...t.pending, ...t.shipments].map((x) => [x.target, x]));
  const known = new Set(db.prepare('SELECT tracking FROM track_parcels').all().map((r) => r.tracking));
  const groups = new Map();
  const skipped = [];
  for (const r of rows || []) {
    const [code] = splitTrackings([r.tracking]);
    if (!code) continue;
    if (!r.target) {
      skipped.push(code);
      continue;
    }
    if (known.has(code)) {
      skipped.push(code);
      continue;
    }
    const dest = all.get(r.target);
    if (!dest) {
      const e = new Error(`ปลายทางของเลข ${code} ไม่มีแล้ว (อาจถูกบันทึกหรือลบไปก่อน) สแกนใหม่อีกครั้ง`);
      e.status = 409;
      throw e;
    }
    const g = groups.get(r.target) || { dest, codes: [], names: new Set() };
    if (!g.codes.includes(code)) g.codes.push(code);
    if (r.name) g.names.add(r.name);
    groups.set(r.target, g);
  }
  const remember = db.prepare(
    `INSERT INTO track_aliases (alias, customer_no, customer_name) VALUES (?, ?, ?)
     ON CONFLICT(alias) DO UPDATE SET customer_no = excluded.customer_no, customer_name = excluded.customer_name, updated_at = datetime('now','localtime')`,
  );
  const done = [];
  const errors = [];
  for (const [target, g] of groups) {
    const { dest } = g;
    try {
      if (target.startsWith('p:')) ship({ customer_no: dest.customer_no, customer_name: dest.customer_name, trackings: g.codes });
      else addParcels(Number(target.slice(2)), g.codes);
      for (const n of g.names) if (normName(n)) remember.run(normName(n), dest.customer_no, dest.customer_name);
      done.push({ customer_name: dest.customer_name, count: g.codes.length, kind: target[0] === 'p' ? 'new' : 'added' });
    } catch (e) {
      errors.push(`${dest.customer_name}: ${e.message}`);
    }
  }
  return { done, skipped, errors };
}

/** Reads every row with a tracking number from the uploaded pictures / spreadsheets. */
export async function readFiles(files) {
  const rows = [];
  const errors = [];
  for (const f of files) {
    const name = utf8Name(f);
    try {
      if (isImage(name, f.mimetype)) rows.push(...rowsFromText(await ocrImage(f.buffer)));
      // cells copied from Excel and pasted: tab-separated text, no OCR needed
      else if (/\.txt$/i.test(name)) rows.push(...rowsFromText(decodeText(f.buffer)));
      else if (fileKind(name) === 'csv') rows.push(...rowsFromGrid(csvToGrid(f.buffer)));
      // every sheet: the courier sheet may not be the first one
      else if (fileKind(name) === 'excel') for (const grid of excelGrids(f.buffer)) rows.push(...rowsFromGrid(grid));
      else errors.push({ filename: name, error: 'ใช้ได้เฉพาะรูป (PNG, JPG) หรือไฟล์ Excel / CSV' });
    } catch (e) {
      if (e.status === 503) throw e;
      errors.push({ filename: name, error: e.message || 'อ่านไฟล์ไม่สำเร็จ' });
    }
  }
  const seen = new Set();
  return { rows: rows.filter((r) => !seen.has(r.tracking) && seen.add(r.tracking)), errors };
}

export function scanRoutes(app, upload) {
  const safe = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      fail(res, e.status || 500, e.message || 'เกิดข้อผิดพลาด');
    }
  };

  app.post('/api/tracking/scan', upload.array('files', 10), safe(async (req, res) => {
    const files = req.files || [];
    if (!files.length) return fail(res, 400, 'ไม่ได้เลือกไฟล์');
    const { rows, errors } = await readFiles(files);
    if (!rows.length) {
      return fail(res, 422, errors.length ? errors.map((e) => `${e.filename}: ${e.error}`).join(' · ') : 'ไม่พบเลขพัสดุในไฟล์ (ต้องมีคอลัมน์เลขพัสดุ 10–16 หลัก) ถ้าเป็นรูป ลองใช้รูปที่ชัดกว่านี้ หรือครอปเฉพาะตาราง');
    }
    res.json({ ...plan(rows), errors });
  }));

  app.post('/api/tracking/scan/apply', safe(async (req, res) => {
    const r = apply(req.body?.rows);
    res.status(r.done.length ? 201 : 200).json({ ...r, view: view() });
  }));
}
