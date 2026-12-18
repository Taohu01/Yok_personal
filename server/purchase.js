// ใบสั่งซื้อ: each branch writes what it wants on a day; the office adds it up supplier by supplier.
// Branch names live in the database (data/ is not in git), entered on the page.
import { db } from './db.js';
import { isDate } from './util.js';
import { todayISO } from './sales.js';
import { capture } from './reportShot.js';

const fail = (res, status, message) => res.status(status).json({ error: message });
const KINDS = ['office', 'branch', 'franchise'];
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const err = (message, status = 400) => Object.assign(new Error(message), { status });

// ---------------------------------------------------------------- branches
export const listBranches = () => db.prepare('SELECT * FROM branches ORDER BY sort, id').all().map((b) => ({ ...b, active: Boolean(b.active) }));

export function addBranch({ code, name, kind = 'branch' } = {}) {
  const n = clean(name, 80);
  if (!n) throw err('ใส่ชื่อสาขาก่อน');
  if (!KINDS.includes(kind)) throw err('ประเภทสาขาไม่ถูกต้อง');
  if (db.prepare('SELECT 1 FROM branches WHERE name = ?').get(n)) throw err(`มีสาขา "${n}" อยู่แล้ว`, 409);
  const sort = (db.prepare('SELECT MAX(sort) AS m FROM branches').get().m ?? 0) + 1;
  const id = Number(db.prepare('INSERT INTO branches (code, name, kind, sort) VALUES (?,?,?,?)').run(clean(code, 8), n, kind, sort).lastInsertRowid);
  return db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
}

/**
 * Many branches pasted at once, one per line: "กข สาขาตัวอย่าง" (a short code first is optional,
 * up to 3 letters). Lines already there are skipped. Returns { added, skipped }.
 */
export function addBranches(text) {
  const added = [];
  const skipped = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = clean(raw, 120);
    if (!line) continue;
    const m = /^(\S{1,3})\s+(.+)$/.exec(line);
    const [code, name] = m && !/^สาขา/.test(m[1]) ? [m[1], m[2]] : ['', line];
    const kind = /franchise|แฟรนไชส์/i.test(name) ? 'franchise' : /^ออฟฟิศ/.test(name) ? 'office' : 'branch';
    const n = name.replace(/\s*\(?(franchise|แฟรนไชส์)\)?\s*/i, ' ').trim();
    if (db.prepare('SELECT 1 FROM branches WHERE name = ?').get(n)) skipped.push(n);
    else added.push(addBranch({ code, name: n, kind }));
  }
  return { added, skipped };
}

export function updateBranch(id, patch = {}) {
  const b = db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
  if (!b) throw err('ไม่พบสาขานี้', 404);
  const next = {
    code: patch.code !== undefined ? clean(patch.code, 8) : b.code,
    name: patch.name !== undefined ? clean(patch.name, 80) : b.name,
    kind: patch.kind ?? b.kind,
    active: patch.active !== undefined ? (patch.active ? 1 : 0) : b.active,
  };
  if (!next.name) throw err('ใส่ชื่อสาขาก่อน');
  if (!KINDS.includes(next.kind)) throw err('ประเภทสาขาไม่ถูกต้อง');
  if (db.prepare('SELECT 1 FROM branches WHERE name = ? AND id <> ?').get(next.name, id)) throw err(`มีสาขา "${next.name}" อยู่แล้ว`, 409);
  db.prepare('UPDATE branches SET code = ?, name = ?, kind = ?, active = ? WHERE id = ?').run(next.code, next.name, next.kind, next.active, id);
  return db.prepare('SELECT * FROM branches WHERE id = ?').get(id);
}

/** A branch with orders on record is only switched off, so old orders keep their branch. */
export function removeBranch(id) {
  if (!db.prepare('SELECT 1 FROM branches WHERE id = ?').get(id)) throw err('ไม่พบสาขานี้', 404);
  if (db.prepare('SELECT 1 FROM po_lines WHERE branch_id = ?').get(id)) {
    db.prepare('UPDATE branches SET active = 0 WHERE id = ?').run(id);
    return { deleted: false };
  }
  db.prepare('DELETE FROM branches WHERE id = ?').run(id);
  return { deleted: true };
}

// ---------------------------------------------------------------- order lines
/** ราคาส่ง per piece: '' / null clears it; "4,590" and "฿4590" read as 4590. */
function priceIn(v) {
  const s = String(v ?? '').replace(/[,\s฿]|บาท/g, '');
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw err('ราคาต้องเป็นตัวเลข 0 ขึ้นไป');
  return Math.round(n * 100) / 100;
}

function lineIn({ product, qty, supplier, note, color, approver, price } = {}, partial = false) {
  const out = {};
  if (!partial || product !== undefined) {
    out.product = clean(product, 160);
    if (!out.product) throw err('ใส่ชื่อสินค้าก่อน');
  }
  if (!partial || qty !== undefined) {
    out.qty = Number(qty ?? 1);
    if (!Number.isInteger(out.qty) || out.qty < 1 || out.qty > 99999) throw err('จำนวนต้องเป็นเลขจำนวนเต็ม 1 ขึ้นไป');
  }
  if (!partial || supplier !== undefined) out.supplier = clean(supplier, 80);
  if (!partial || note !== undefined) out.note = clean(note, 200);
  if (!partial || color !== undefined) out.color = clean(color, 60);
  if (!partial || approver !== undefined) out.approver = clean(approver, 60);
  if (!partial || price !== undefined) out.price = priceIn(price);
  return out;
}

export function addLine({ date, branch_id, ...rest } = {}) {
  if (!isDate(date)) throw err('วันที่ไม่ถูกต้อง');
  if (!db.prepare('SELECT 1 FROM branches WHERE id = ?').get(Number(branch_id))) throw err('ไม่พบสาขานี้', 404);
  const l = lineIn(rest);
  const id = Number(
    db.prepare('INSERT INTO po_lines (order_date, branch_id, product, qty, supplier, note, color, approver, price) VALUES (?,?,?,?,?,?,?,?,?)').run(date, Number(branch_id), l.product, l.qty, l.supplier, l.note, l.color, l.approver, l.price).lastInsertRowid,
  );
  return db.prepare('SELECT * FROM po_lines WHERE id = ?').get(id);
}

export function updateLine(id, patch) {
  const l = lineIn(patch, true);
  const keys = Object.keys(l);
  if (!keys.length) throw err('ไม่มีอะไรให้แก้');
  const r = db.prepare(`UPDATE po_lines SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`).run(...keys.map((k) => l[k]), id);
  if (!r.changes) throw err('ไม่พบรายการนี้', 404);
  return db.prepare('SELECT * FROM po_lines WHERE id = ?').get(id);
}

/** Who approves several lines at once (one summary row is many branches' lines). '' clears it. */
export function approveLines(ids, approver) {
  const list = [].concat(ids ?? []).map(Number).filter(Number.isInteger);
  if (!list.length) throw err('ไม่มีรายการให้อนุมัติ');
  const a = clean(approver, 60);
  const r = db.prepare(`UPDATE po_lines SET approver = ?, updated_at = datetime('now','localtime') WHERE id IN (${list.map(() => '?').join(',')})`).run(a, ...list);
  return { updated: Number(r.changes) };
}

// ---------------------------------------------------------------- settings: buyer + approvers
const list = (json) => {
  try {
    const v = JSON.parse(json || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const names = (v, max) => [...new Set([].concat(v ?? []).map((a) => clean(a, 80)).filter(Boolean))].slice(0, max);

/** The buyer's name, who may approve, and the suppliers you buy from: stored here, not in the code. */
export function poSettings() {
  const m = Object.fromEntries(db.prepare('SELECT key, value FROM po_settings').all().map((r) => [r.key, r.value]));
  return { buyer: m.buyer || '', approvers: list(m.approvers), suppliers: list(m.suppliers) };
}

export function savePoSettings({ buyer, approvers, suppliers } = {}) {
  const put = db.prepare('INSERT INTO po_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  if (buyer !== undefined) put.run('buyer', clean(buyer, 60));
  if (approvers !== undefined) put.run('approvers', JSON.stringify(names(approvers, 10)));
  if (suppliers !== undefined) put.run('suppliers', JSON.stringify(names(suppliers, 200)));
  return poSettings();
}

/** A day's orders, plus the names used before (for the suggestions as you type) and the days on record. */
export function dayOrders(date) {
  const settings = poSettings();
  const used = db.prepare("SELECT supplier, COUNT(*) AS n FROM po_lines WHERE supplier <> '' GROUP BY supplier ORDER BY n DESC, supplier").all().map((r) => r.supplier);
  return {
    date,
    branches: listBranches(),
    settings,
    colors: db.prepare("SELECT color, COUNT(*) AS n FROM po_lines WHERE color <> '' GROUP BY color ORDER BY n DESC, color LIMIT 100").all().map((r) => r.color),
    lines: db.prepare('SELECT * FROM po_lines WHERE order_date = ? ORDER BY id').all(date),
    // the saved list first, then any other name typed on a line before
    suppliers: [...new Set([...settings.suppliers, ...used, ...db.prepare('SELECT DISTINCT supplier FROM supplier_stock ORDER BY supplier').all().map((r) => r.supplier)])],
    products: db.prepare('SELECT product, supplier, COUNT(*) AS n FROM po_lines GROUP BY product ORDER BY n DESC, product LIMIT 400').all().map((r) => ({ product: r.product, supplier: r.supplier })),
    days: db.prepare('SELECT order_date AS date, COUNT(*) AS lines, COUNT(DISTINCT branch_id) AS branches FROM po_lines GROUP BY order_date ORDER BY order_date DESC LIMIT 60').all(),
  };
}

// ---------------------------------------------------------------- routes
export function purchaseRoutes(app) {
  const safe = (fn) => (req, res) => {
    Promise.resolve()
      .then(() => fn(req, res))
      .catch((e) => fail(res, e.status || 400, e.message || 'เกิดข้อผิดพลาด'));
  };

  app.get('/api/branches', (req, res) => res.json(listBranches()));
  app.post('/api/branches', safe((req, res) => res.status(201).json(req.body?.text !== undefined ? addBranches(req.body.text) : addBranch(req.body))));
  app.patch('/api/branches/:id', safe((req, res) => res.json(updateBranch(Number(req.params.id), req.body))));
  app.delete('/api/branches/:id', safe((req, res) => res.json(removeBranch(Number(req.params.id)))));

  app.get('/api/purchase', safe((req, res) => {
    const date = req.query.date || todayISO();
    if (!isDate(date)) throw err('วันที่ไม่ถูกต้อง');
    res.json(dayOrders(date));
  }));
  app.get('/api/purchase/settings', (req, res) => res.json(poSettings()));
  app.put('/api/purchase/settings', safe((req, res) => res.json(savePoSettings(req.body))));
  app.post('/api/purchase/approve', safe((req, res) => res.json(approveLines(req.body?.ids, req.body?.approver))));
  app.post('/api/purchase/lines', safe((req, res) => res.status(201).json(addLine(req.body))));
  app.patch('/api/purchase/lines/:id', safe((req, res) => res.json(updateLine(Number(req.params.id), req.body))));
  app.delete('/api/purchase/lines/:id', safe((req, res) => {
    const r = db.prepare('DELETE FROM po_lines WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) throw err('ไม่พบรายการนี้', 404);
    res.status(204).end();
  }));

  // one supplier's order sheet (or every supplier's) as a picture or a PDF (page: /purchase/report)
  app.get('/api/purchase/report.:fmt', safe(async (req, res) => {
    const fmt = req.params.fmt;
    if (fmt !== 'png' && fmt !== 'pdf') throw err('ส่งออกได้เฉพาะ .png และ .pdf', 404);
    const date = req.query.date || todayISO();
    if (!isDate(date)) throw err('วันที่ไม่ถูกต้อง');
    const supplier = String(req.query.supplier ?? '');
    const sheet = req.query.sheet === 'supplier' ? 'supplier' : 'approve';
    const qs = new URLSearchParams({ date, sheet, ...(req.query.supplier !== undefined ? { supplier } : {}) }).toString();
    const buf = await capture(`http://127.0.0.1:${req.socket.localPort}/purchase/report?${qs}`, fmt, { width: 960 });
    const name = `ใบสั่งซื้อ-${sheet === 'supplier' ? 'ส่งซัพ' : 'ขออนุมัติ'}-${req.query.supplier !== undefined ? supplier || 'ไม่ระบุซัพ' : 'ทุกซัพ'}-${date}.${fmt}`;
    res.setHeader('Content-Type', fmt === 'png' ? 'image/png' : 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="purchase.${fmt}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(buf);
  }));
}
