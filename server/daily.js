// สรุปงานรายวัน: everything done on one day, gathered from every section of the app.
import { db } from './db.js';
import { listCards } from './cards.js';
import { listDays, dayTotals, todayISO } from './sales.js';
import { view as trackingView } from './tracking.js';
import { isDate } from './util.js';

const fail = (res, status, message) => res.status(status).json({ error: message });
const onDay = (sqlDateTime, date) => String(sqlDateTime || '').slice(0, 10) === date;

export function daySummary(date) {
  const today = todayISO();

  // การ์ดงาน: written for the day, plus what is still open / due as of that day
  const cards = listCards();
  const worked = cards.filter((c) => c.work_date === date);
  const open = cards.filter((c) => c.status === 'doing' && c.work_date < date);
  const due = cards.filter((c) => c.status === 'doing' && c.due_date && c.due_date <= date);
  const brief = (c) => ({ id: c.id, title: c.title, status: c.status, priority: c.priority, minutes: c.minutes, tags: c.tags, due_date: c.due_date, work_date: c.work_date });

  // ยอดขาย
  const [day] = listDays({ from: date, to: date });
  const sales = day?.sales || [];

  // ติดตามสินค้า: rounds sent and invoices brought in that day
  const { shipments } = trackingView();
  // a round counts on the day it was made, and again on a later day a tracking number was added to it
  const parcelDay = new Set(
    db.prepare('SELECT DISTINCT shipment_id AS id FROM track_parcels WHERE substr(created_at, 1, 10) = ?').all(date).map((r) => r.id),
  );
  const sent = shipments.filter((s) => onDay(s.created_at, date) || parcelDay.has(s.id));
  const invoicesIn = db.prepare("SELECT COUNT(*) AS n FROM track_invoices WHERE substr(created_at, 1, 10) = ?").get(date).n;
  // brought in that day and still waiting for a tracking number, per branch
  const waiting = db
    .prepare(
      `SELECT customer_name, COUNT(*) AS invoices FROM track_invoices
       WHERE substr(created_at, 1, 10) = ? AND shipment_id IS NULL GROUP BY customer_no, customer_name ORDER BY MIN(id)`,
    )
    .all(date);

  // ใบสั่งซื้อ: lines ordered that day
  const purchases = db
    .prepare(
      `SELECT p.product, p.qty, p.supplier, b.name AS branch FROM po_lines p JOIN branches b ON b.id = p.branch_id
       WHERE p.order_date = ? ORDER BY p.id`,
    )
    .all(date);

  // สต๊อก: files brought in that day
  const imports = db
    .prepare("SELECT id, title, filename, line_count, created_at FROM imports WHERE substr(created_at, 1, 10) = ? ORDER BY id")
    .all(date);

  // ติดตามทวงหนี้: what was noted about each customer that day
  const debtNotes = db
    .prepare(
      `SELECT n.id, n.body, d.name, d.contract_no FROM debt_notes n JOIN debts d ON d.id = n.debt_id
       WHERE n.note_date = ? ORDER BY n.id`,
    )
    .all(date);
  // ใกล้ครบกำหนด: customers messaged that day before their installment fell due
  const reminded = db
    .prepare("SELECT name, contract_no, due_date, notified_at FROM debt_upcoming WHERE substr(notified_at, 1, 10) = ? ORDER BY due_date, notified_at")
    .all(date);

  return {
    date,
    isToday: date === today,
    cards: {
      worked: worked.map(brief),
      done: worked.filter((c) => c.status === 'done').length,
      minutes: worked.reduce((n, c) => n + c.minutes, 0),
      open: open.map(brief),
      due: due.map(brief),
    },
    sales: {
      totals: dayTotals(sales),
      bills: sales.map((s) => ({ id: s.id, receipt_no: s.receipt_no, buyer: s.buyer, net: s.net, qty: s.qty, slips: s.slips.length })),
    },
    purchases,
    tracking: {
      invoicesIn,
      waiting,
      sent: sent.map((s) => ({
        id: s.id,
        customer_name: s.customer_name,
        note: s.note,
        state: s.state,
        invoices: s.invoices.map((v) => v.inv_no),
        qty: s.qty,
        parcels: s.parcels.map((p) => p.tracking),
      })),
    },
    stock: { imports },
    debts: { notes: debtNotes, reminded },
  };
}

// ---------------------------------------------------------------- the journal
export const MAX_NOTE = 20000;
export const getNote = (date) => db.prepare('SELECT * FROM daily_notes WHERE date = ?').get(date) || null;

/** Saves the day's summary; an empty one removes it (the day counts as not written). */
export function saveNote(date, body) {
  if (!isDate(date)) throw new Error('วันที่ไม่ถูกต้อง');
  const text = String(body ?? '').replace(/\r\n/g, '\n').replace(/\s+$/, '').slice(0, MAX_NOTE);
  if (!text.trim()) {
    db.prepare('DELETE FROM daily_notes WHERE date = ?').run(date);
    return null;
  }
  db.prepare(
    `INSERT INTO daily_notes (date, body) VALUES (?, ?)
     ON CONFLICT(date) DO UPDATE SET body = excluded.body, updated_at = datetime('now','localtime')`,
  ).run(date, text);
  return getNote(date);
}

/** Written entries, newest first; q searches the text. */
export function listNotes({ q = '', limit = 400 } = {}) {
  const needle = String(q).trim();
  return needle
    ? db.prepare("SELECT * FROM daily_notes WHERE body LIKE ? ESCAPE '\\' ORDER BY date DESC LIMIT ?").all(`%${needle.replace(/[\\%_]/g, (m) => `\\${m}`)}%`, limit)
    : db.prepare('SELECT * FROM daily_notes ORDER BY date DESC LIMIT ?').all(limit);
}

/** Whether today is written, and which of the days before it (back to the first entry, at most a week) were missed. */
export function noteStatus(today = todayISO()) {
  const first = db.prepare('SELECT MIN(date) AS d FROM daily_notes').get().d;
  const written = new Set(db.prepare("SELECT date FROM daily_notes WHERE date >= date(?, '-7 day')").all(today).map((r) => r.date));
  const missed = [];
  if (first) {
    for (let i = 1; i <= 7; i++) {
      const d = new Date(`${today}T12:00:00`);
      d.setDate(d.getDate() - i);
      const iso = todayISO(d);
      if (iso < first) break;
      if (!written.has(iso) && !isDayOff(iso)) missed.push(iso);
    }
  }
  return { today, written: written.has(today), dayOff: isDayOff(today), missed };
}

/** วันหยุดประจำ: no reminder, never counted as missed (writing on one is still fine). 0 = Sunday … 4 = Thursday. */
export const DAYS_OFF = [4];
export const isDayOff = (iso) => DAYS_OFF.includes(new Date(`${iso}T12:00:00`).getDay());

export function dailyRoutes(app) {
  app.get('/api/daily', (req, res) => {
    const date = req.query.date || todayISO();
    if (!isDate(date)) return fail(res, 400, 'วันที่ไม่ถูกต้อง');
    res.json({ ...daySummary(date), note: getNote(date), dayOff: isDayOff(date) });
  });
  app.get('/api/daily/status', (req, res) => res.json(noteStatus()));
  app.get('/api/daily/notes', (req, res) => res.json(listNotes({ q: req.query.q })));
  app.put('/api/daily/notes/:date', (req, res) => {
    try {
      res.json({ note: saveNote(req.params.date, req.body?.body), status: noteStatus() });
    } catch (e) {
      fail(res, 400, e.message);
    }
  });
}
