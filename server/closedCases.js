// ปิดเคส: closed contracts. Screenshots of the POS contract page are read (OCR) into name + branch
// for the user to check; only what they save is kept (the pictures are not stored).
import { db } from './db.js';
import { isImage, ocrImage } from './ocr.js';
import { closedCasesFromText } from './parse/closedCase.js';
import { isDate } from './util.js';
import { utf8Name } from './files.js';
import { todayISO } from './sales.js';
import ExcelJS from 'exceljs';
import { thaiDate } from './export.js';

export const MAX_REASON = 2000;
const fail = (res, status, message) => res.status(status).json({ error: message });
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Branch names the shop uses, by preference: [ใบสั่งซื้อ branches, those in ติดตามทวงหนี้ and ปิดเคส]. */
export function branchTiers() {
  const po = db.prepare('SELECT name FROM branches WHERE active = 1 ORDER BY sort, id').all().map((r) => r.name);
  const debts = db.prepare("SELECT DISTINCT branch FROM debts WHERE branch != ''").all().map((r) => r.branch);
  const used = db.prepare("SELECT DISTINCT branch FROM closed_cases WHERE branch != ''").all().map((r) => r.branch);
  return [po, [...new Set([...debts, ...used])].filter((b) => !po.includes(b))];
}
/** All of them in one list (for picking). */
export const knownBranches = () => branchTiers().flat();

export const listClosed = () => db.prepare('SELECT * FROM closed_cases ORDER BY closed_date DESC, id').all();

function fields(body, { partial = false } = {}) {
  const out = {};
  if (!partial || 'name' in body) {
    out.name = clean(body.name, 120);
    if (!out.name) throw new Error('ใส่ชื่อลูกค้า');
  }
  if (!partial || 'branch' in body) out.branch = clean(body.branch, 120);
  if (!partial || 'reason' in body) out.reason = String(body.reason ?? '').trim().slice(0, MAX_REASON);
  if (!partial || 'closed_date' in body) {
    out.closed_date = body.closed_date || todayISO();
    if (!isDate(out.closed_date)) throw new Error('วันที่ปิดเคสไม่ถูกต้อง');
  }
  return out;
}

/** Saves several cases at once (all or none). */
export function addClosed(list) {
  const rows = [].concat(list || []).map((c) => fields(c || {}));
  if (!rows.length) throw new Error('ไม่มีรายการให้บันทึก');
  const ins = db.prepare('INSERT INTO closed_cases (name, branch, reason, closed_date) VALUES (?, ?, ?, ?)');
  db.exec('BEGIN');
  try {
    const ids = rows.map((r) => Number(ins.run(r.name, r.branch, r.reason, r.closed_date).lastInsertRowid));
    db.exec('COMMIT');
    return ids.map((id) => db.prepare('SELECT * FROM closed_cases WHERE id = ?').get(id));
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function updateClosed(id, body) {
  const f = fields(body || {}, { partial: true });
  const keys = Object.keys(f);
  if (keys.length) {
    const r = db
      .prepare(`UPDATE closed_cases SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`)
      .run(...keys.map((k) => f[k]), id);
    if (!r.changes) throw Object.assign(new Error('ไม่พบเคสนี้'), { status: 404 });
  }
  return db.prepare('SELECT * FROM closed_cases WHERE id = ?').get(id);
}

/** The list as the page filters it: ?branch=…&wait=1 (no reason yet)&q=… */
export function filterClosed(cases, { branch = '', wait = false, q = '' } = {}) {
  const needle = String(q).trim().toLowerCase();
  return cases.filter(
    (c) => (!branch || c.branch === branch) && (!wait || !c.reason.trim()) && (!needle || [c.name, c.branch, c.reason].join(' ').toLowerCase().includes(needle)),
  );
}

const beDate = (iso) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${Number(y) + 543}`;
};

/** ปิดเคส as an Excel sheet: ลำดับ · วันที่ปิดเคส · ชื่อลูกค้า · สาขาที่ออกสัญญา · เหตุผล */
export async function closedXlsx(cases, { title = 'รายงานปิดเคส', date = new Date() } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'yok สมุดงาน';
  const ws = wb.addWorksheet('ปิดเคส');
  const head = ['ลำดับ', 'วันที่ปิดเคส', 'ชื่อลูกค้า', 'สาขาที่ออกสัญญา', 'เหตุผล'];
  ws.columns = [{ width: 7 }, { width: 14 }, { width: 34 }, { width: 26 }, { width: 46 }];
  const font = { name: 'Tahoma', size: 11 };
  const thin = { style: 'thin', color: { argb: 'FFC9D3D3' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  ws.mergeCells(1, 1, 1, head.length);
  Object.assign(ws.getCell(1, 1), { value: `${title} ${thaiDate(date)}`, font: { ...font, size: 15, bold: true, color: { argb: 'FF005A9C' } } });
  ws.getRow(1).height = 26;
  const h = ws.getRow(3);
  h.values = head;
  h.eachCell((c) => {
    c.font = { ...font, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF005A9C' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = border;
  });
  cases.forEach((c, i) => {
    const row = ws.getRow(4 + i);
    row.values = [i + 1, beDate(c.closed_date), c.name, c.branch, c.reason];
    row.eachCell({ includeEmpty: true }, (cell, n) => {
      cell.font = font;
      cell.border = border;
      cell.alignment = { vertical: 'top', wrapText: n === 5, horizontal: n <= 2 ? 'center' : 'left' };
    });
  });
  const total = ws.getRow(4 + cases.length);
  total.values = ['', '', `รวม ${cases.length} ราย`, '', `ยังไม่ใส่เหตุผล ${cases.filter((c) => !c.reason.trim()).length} ราย`];
  total.eachCell((c) => (c.font = { ...font, bold: true }));
  ws.views = [{ state: 'frozen', ySplit: 3 }];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + cases.length, column: head.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function closedRoutes(app, upload) {
  app.get('/api/closed-cases/export.xlsx', async (req, res) => {
    try {
      const cases = filterClosed(listClosed(), { branch: req.query.branch || '', wait: req.query.wait === '1', q: req.query.q || '' });
      if (!cases.length) return fail(res, 400, 'ไม่มีรายการให้ส่งออก');
      const buf = await closedXlsx(cases);
      const name = `ปิดเคส-${thaiDate().replace(/\//g, '.')}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="closed-cases.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.send(buf);
    } catch (e) {
      fail(res, 500, e.message);
    }
  });


  app.get('/api/closed-cases', (req, res) => {
    res.json({ today: todayISO(), cases: listClosed(), branches: knownBranches() });
  });

  // read screenshots (each may hold several customers); nothing is saved here
  app.post('/api/closed-cases/read', upload.array('files', 20), async (req, res) => {
    const files = req.files || [];
    if (!files.length) return fail(res, 400, 'ไม่ได้เลือกรูป');
    const branches = branchTiers();
    const out = [];
    for (const f of files) {
      const name = utf8Name(f);
      if (!isImage(name, f.mimetype)) {
        out.push({ file: name, cases: [], error: 'ไม่ใช่ไฟล์รูปภาพ' });
        continue;
      }
      try {
        // mode 4 keeps a list's rows apart; a single contract page may read better in mode 6
        const read = async (psm) => closedCasesFromText(await ocrImage(f.buffer, { langs: ['tha', 'eng'], psm }), branches);
        let cases = await read('4');
        if (cases.length < 2) {
          const other = await read('6');
          if (other.length > cases.length || (other.length === cases.length && !cases[0]?.branch)) cases = other;
        }
        out.push({ file: name, cases });
      } catch (e) {
        out.push({ file: name, cases: [], error: `อ่านรูปไม่ได้: ${e.message}` });
      }
    }
    res.json({ results: out });
  });

  app.post('/api/closed-cases', (req, res) => {
    try {
      res.status(201).json({ cases: addClosed(req.body?.cases ?? req.body) });
    } catch (e) {
      fail(res, 400, e.message);
    }
  });

  app.patch('/api/closed-cases/:id', (req, res) => {
    try {
      res.json(updateClosed(Number(req.params.id), req.body));
    } catch (e) {
      fail(res, e.status || 400, e.message);
    }
  });

  app.delete('/api/closed-cases/:id', (req, res) => {
    const r = db.prepare('DELETE FROM closed_cases WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบเคสนี้');
    res.status(204).end();
  });
}
