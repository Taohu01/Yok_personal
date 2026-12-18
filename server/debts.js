// ติดตามทวงหนี้: cases from the POS "ทะเบียนลูกค้าผิดนัดชำระ" export, plus notes of what was said.
// Importing again updates the figures by contract number; notes are never touched by an import.
import { db } from './db.js';
import { csvToGrid, excelGrids, fileKind } from './parse/grid.js';
import { isDebtGrid, parseDebtGrid } from './parse/debts.js';
import { isDate } from './util.js';
import { utf8Name } from './files.js';
import { todayISO } from './sales.js';
import { capture } from './reportShot.js';

export const MAX_NOTE = 4000;
const fail = (res, status, message) => res.status(status).json({ error: message });

/** A CSV or Excel file -> parsed debt rows (the first sheet that has the register's header). */
export function readDebtFile(filename, buf) {
  const kind = fileKind(filename);
  if (kind === 'csv') return parseDebtGrid(csvToGrid(buf));
  if (kind === 'excel') {
    const grids = excelGrids(buf);
    return parseDebtGrid(grids.find(isDebtGrid) || grids[0] || []);
  }
  throw new Error(`${filename}: รองรับเฉพาะไฟล์ .xlsx .xls และ .csv`);
}

/**
 * Upserts every row by contract number. Every case that is not in this file (nor in `keep`:
 * the other files picked with it) is marked in_latest = 0, whatever its status: the page
 * shows only what the newest import holds. Notes and ต้องล็อกเครื่อง stay with the case.
 */
export function importDebts(filename, parsed, keep = []) {
  const has = db.prepare('SELECT id FROM debts WHERE contract_no = ?');
  let added = 0;
  let gone = 0;
  db.exec('BEGIN');
  try {
    for (const row of parsed.rows) {
      const fields = Object.keys(row).filter((f) => f !== 'contract_no');
      const found = has.get(row.contract_no);
      if (found) {
        db.prepare(
          `UPDATE debts SET ${fields.map((f) => `${f} = ?`).join(', ')}, in_latest = 1, updated_at = datetime('now','localtime') WHERE id = ?`,
        ).run(...fields.map((f) => row[f] ?? defaultFor(f)), found.id);
      } else {
        added++;
        db.prepare(`INSERT INTO debts (contract_no${fields.map((f) => `, ${f}`).join('')}) VALUES (?${', ?'.repeat(fields.length)})`).run(
          row.contract_no,
          ...fields.map((f) => row[f] ?? defaultFor(f)),
        );
      }
    }
    if (parsed.rows.length) {
      const inFile = [...new Set([...parsed.rows.map((r) => r.contract_no), ...keep])];
      gone = Number(
        db
          .prepare(
            `UPDATE debts SET in_latest = 0, updated_at = datetime('now','localtime')
             WHERE in_latest = 1 AND contract_no NOT IN (${inFile.map(() => '?').join(',')})`,
          )
          .run(...inFile).changes,
      );
    }
    db.prepare('INSERT INTO debt_imports (filename, printed, shop, rows, added, gone) VALUES (?,?,?,?,?,?)').run(filename, parsed.printed, parsed.shop || '', parsed.rows.length, added, gone);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { filename, printed: parsed.printed, rows: parsed.rows.length, added, updated: parsed.rows.length - added, gone };
}

const NUMERIC = new Set(['price', 'installment', 'paid', 'remaining', 'fine_manual', 'fine_late', 'unlock_fee', 'overdue_count', 'days_late']);
const defaultFor = (f) => (NUMERIC.has(f) ? null : '');

/** Days since it fell overdue, counted to `today`; falls back to the number printed in the file. */
export function daysLate(d, today = todayISO()) {
  if (d.overdue_since && isDate(d.overdue_since)) {
    return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d.overdue_since}T00:00:00Z`)) / 86400000));
  }
  return d.days_late ?? null;
}

export function listDebts(today = todayISO()) {
  const notes = db.prepare('SELECT * FROM debt_notes ORDER BY note_date DESC, id DESC').all();
  const byDebt = new Map();
  for (const n of notes) {
    if (!byDebt.has(n.debt_id)) byDebt.set(n.debt_id, []);
    byDebt.get(n.debt_id).push(n);
  }
  return db
    .prepare('SELECT * FROM debts ORDER BY in_latest DESC, overdue_since ASC, name')
    .all()
    .map((d) => ({ ...d, in_latest: Boolean(d.in_latest), must_lock: Boolean(d.must_lock), returned: Boolean(d.returned), settled: Boolean(d.settled), late: daysLate(d, today), notes: byDebt.get(d.id) || [] }));
}

/** The marks set by hand on a case (an import never touches them). */
export const FLAGS = ['must_lock', 'returned', 'settled'];

/** One mark on or off: ต้องล็อกเครื่อง (must_lock) · รับเครื่องคืนแล้ว (returned) · ชำระแล้ว (settled). */
export function setFlag(id, flag, on) {
  if (!FLAGS.includes(flag)) throw Object.assign(new Error('ไม่รู้จักปุ่มนี้'), { status: 400 });
  const r = db.prepare(`UPDATE debts SET ${flag} = ? WHERE id = ?`).run(on ? 1 : 0, Number(id));
  if (!r.changes) throw Object.assign(new Error('ไม่พบลูกค้ารายนี้'), { status: 404 });
  return { id: Number(id), [flag]: !!on };
}
export const setMustLock = (id, on) => setFlag(id, 'must_lock', on);

function noteIn({ body, date } = {}) {
  const text = String(body ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTE);
  if (!text) throw new Error('ยังไม่ได้พิมพ์โน้ต');
  const day = date || todayISO();
  if (!isDate(day)) throw new Error('วันที่ไม่ถูกต้อง');
  return { text, day };
}

/** Changes a note's text and date; it keeps when it was first written. */
export function updateNote(noteId, note) {
  const { text, day } = noteIn(note);
  const r = db.prepare('UPDATE debt_notes SET body = ?, note_date = ? WHERE id = ?').run(text, day, noteId);
  if (!r.changes) throw Object.assign(new Error('ไม่พบโน้ตนี้'), { status: 404 });
  return db.prepare('SELECT * FROM debt_notes WHERE id = ?').get(noteId);
}

export function addNote(debtId, note) {
  const { text, day } = noteIn(note);
  if (!db.prepare('SELECT 1 FROM debts WHERE id = ?').get(debtId)) throw Object.assign(new Error('ไม่พบลูกค้ารายนี้'), { status: 404 });
  const id = Number(db.prepare('INSERT INTO debt_notes (debt_id, note_date, body) VALUES (?,?,?)').run(debtId, day, text).lastInsertRowid);
  return db.prepare('SELECT * FROM debt_notes WHERE id = ?').get(id);
}

export function debtRoutes(app, upload) {
  // รายงานสรุปผลการติดตาม: the report page (/debts/report) saved as a picture or a PDF
  app.get('/api/debts/report.:fmt', async (req, res) => {
    const fmt = req.params.fmt;
    if (fmt !== 'png' && fmt !== 'pdf') return fail(res, 404, 'ส่งออกได้เฉพาะ .png และ .pdf');
    const date = req.query.date || todayISO();
    if (!isDate(date)) return fail(res, 400, 'วันที่ไม่ถูกต้อง');
    try {
      const url = `http://127.0.0.1:${req.socket.localPort}/debts/report?date=${date}&shot=1`;
      const buf = await capture(url, fmt, { width: 2080 }); // DebtReport.jsx WIDTH
      const name = `รายงานติดตามลูกค้าผิดนัด-${date}.${fmt}`;
      res.setHeader('Content-Type', fmt === 'png' ? 'image/png' : 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="debt-report-${date}.${fmt}"; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.send(buf);
    } catch (e) {
      fail(res, e.status || 500, `ส่งออกรายงานไม่ได้: ${e.message}`);
    }
  });

  app.get('/api/debts', (req, res) => {
    const last = db.prepare('SELECT * FROM debt_imports ORDER BY id DESC LIMIT 1').get() || null;
    res.json({ today: todayISO(), cases: listDebts(), lastImport: last });
  });

  app.post('/api/debts/import', upload.array('files', 10), (req, res) => {
    const files = req.files || [];
    if (!files.length) return fail(res, 400, 'ไม่ได้เลือกไฟล์');
    try {
      // read every file first: one bad file saves nothing
      const parsed = files.map((f) => {
        const name = utf8Name(f);
        try {
          return { name, data: readDebtFile(name, f.buffer) };
        } catch (e) {
          throw new Error(files.length > 1 ? `${name}: ${e.message}` : e.message);
        }
      });
      // files picked together count as one list
      const all = parsed.flatMap((p) => p.data.rows.map((r) => r.contract_no));
      res.json({ results: parsed.map((p) => importDebts(p.name, p.data, all)) });
    } catch (e) {
      fail(res, 400, e.message);
    }
  });

  app.patch('/api/debts/:id', (req, res) => {
    try {
      const flag = FLAGS.find((f) => req.body?.[f] !== undefined);
      if (!flag) return fail(res, 400, 'ไม่มีอะไรให้แก้');
      res.json(setFlag(req.params.id, flag, req.body[flag] === true));
    } catch (e) {
      fail(res, e.status || 400, e.message);
    }
  });

  app.delete('/api/debts/:id', (req, res) => {
    const r = db.prepare('DELETE FROM debts WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบลูกค้ารายนี้');
    res.status(204).end();
  });

  app.post('/api/debts/:id/notes', (req, res) => {
    try {
      res.status(201).json(addNote(Number(req.params.id), req.body));
    } catch (e) {
      fail(res, e.status || 400, e.message);
    }
  });

  app.patch('/api/debt-notes/:id', (req, res) => {
    try {
      res.json(updateNote(Number(req.params.id), req.body));
    } catch (e) {
      fail(res, e.status || 400, e.message);
    }
  });

  app.delete('/api/debt-notes/:id', (req, res) => {
    const r = db.prepare('DELETE FROM debt_notes WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบโน้ตนี้');
    res.status(204).end();
  });
}
