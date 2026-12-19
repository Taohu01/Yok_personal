// ติดตามทวงหนี้ · ใกล้ครบกำหนด: the contracts due soon, from the POS PDF "รายชื่อที่ต้องทวงค่างวด".
// Only those not late yet are kept (due today or in a few days); the late ones are on the
// overdue register already. We tick each one when the customer has been messaged.
import { db } from './db.js';
import { readDueListPdf } from './parse/dueList.js';
import { utf8Name } from './files.js';
import { todayISO } from './sales.js';

const fail = (res, status, message) => res.status(status).json({ error: message });
const KEEP = new Set(['upcoming', 'today']);
const FIELDS = ['installment_no', 'name', 'plan', 'model', 'branch', 'installment', 'fine', 'unlock_fee', 'total', 'note'];
const MONEY = new Set(['installment', 'fine', 'unlock_fee', 'total']);

/**
 * Replaces the list with this file's contracts that are not late yet. A contract and due date
 * seen before keeps its notified_at (the message was already sent for that installment).
 */
export function importUpcoming(filename, parsed) {
  const keep = parsed.rows.filter((r) => KEEP.has(r.kind) && r.due_date);
  db.exec('BEGIN');
  try {
    db.exec('UPDATE debt_upcoming SET in_latest = 0 WHERE in_latest = 1');
    const put = db.prepare(
      `INSERT INTO debt_upcoming (contract_no, due_date, ${FIELDS.join(', ')}) VALUES (?, ?${', ?'.repeat(FIELDS.length)})
       ON CONFLICT(contract_no, due_date) DO UPDATE SET ${FIELDS.map((f) => `${f} = excluded.${f}`).join(', ')},
         in_latest = 1, updated_at = datetime('now','localtime')`,
    );
    for (const r of keep) put.run(r.contract_no, r.due_date, ...FIELDS.map((f) => r[f] ?? (MONEY.has(f) ? null : '')));
    db.prepare('INSERT INTO debt_upcoming_imports (filename, printed, rows) VALUES (?, ?, ?)').run(filename, parsed.printed || '', keep.length);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { filename, printed: parsed.printed, rows: keep.length, skipped: parsed.rows.length - keep.length };
}

const dayGap = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

/** The current list, soonest due first, with how many days are left (counted from today). */
export function listUpcoming(today = todayISO()) {
  return db
    .prepare('SELECT * FROM debt_upcoming WHERE in_latest = 1 ORDER BY due_date, branch, contract_no')
    .all()
    .map((r) => ({ ...r, in_latest: true, days: dayGap(today, r.due_date) }));
}

/** The customers messaged on `date` (whatever list they came from), soonest due first. */
export function remindedOn(date) {
  return db
    .prepare('SELECT * FROM debt_upcoming WHERE substr(notified_at, 1, 10) = ? ORDER BY due_date, notified_at')
    .all(date)
    .map((r) => ({ ...r, in_latest: !!r.in_latest, ahead: dayGap(date, r.due_date) }));
}

/** Messaged the customer (on) or not (off); the time is kept. */
export function setNotified(id, on) {
  const r = db.prepare("UPDATE debt_upcoming SET notified_at = CASE WHEN ? THEN datetime('now','localtime') ELSE '' END WHERE id = ?").run(on ? 1 : 0, Number(id));
  if (!r.changes) throw Object.assign(new Error('ไม่พบรายการนี้'), { status: 404 });
  return db.prepare('SELECT * FROM debt_upcoming WHERE id = ?').get(Number(id));
}

export function upcomingRoutes(app, upload) {
  app.get('/api/debts/upcoming', (req, res) => {
    const today = todayISO();
    const last = db.prepare('SELECT * FROM debt_upcoming_imports ORDER BY id DESC LIMIT 1').get() || null;
    const sent = /^\d{4}-\d{2}-\d{2}$/.test(req.query.sent || '') ? req.query.sent : null;
    res.json({ today, rows: listUpcoming(today), lastImport: last, ...(sent && { reminded: remindedOn(sent) }) });
  });

  app.post('/api/debts/upcoming/import', upload.array('files', 10), async (req, res) => {
    const files = req.files || [];
    if (!files.length) return fail(res, 400, 'ไม่ได้เลือกไฟล์');
    try {
      // several PDFs picked together: one list
      const parsed = [];
      for (const f of files) {
        const name = utf8Name(f);
        if (!/\.pdf$/i.test(name)) throw new Error(`${name}: รายชื่อครบกำหนดต้องเป็นไฟล์ PDF จาก POS`);
        try {
          parsed.push({ name, data: await readDueListPdf(f.buffer) });
        } catch (e) {
          throw new Error(files.length > 1 ? `${name}: ${e.message}` : e.message);
        }
      }
      const all = { printed: parsed[0].data.printed, rows: parsed.flatMap((p) => p.data.rows) };
      res.json(importUpcoming(parsed.map((p) => p.name).join(', '), all));
    } catch (e) {
      fail(res, 400, e.message);
    }
  });

  app.patch('/api/debts/upcoming/:id', (req, res) => {
    try {
      res.json(setNotified(req.params.id, req.body?.notified === true));
    } catch (e) {
      fail(res, e.status || 400, e.message);
    }
  });
}
