// ติดตามสินค้า API.
// Transfer invoices (PDF) wait under their customer until a tracking number is typed in next to
// the customer's name; that seals them into a shipment. No carrier API: the page opens J&T's own
// tracking page with the numbers filled in, and the status seen there is set here by hand.
import { db } from './db.js';
import { parseInvoicePdf } from './parse/invoice.js';
import { fileKind } from './parse/grid.js';
import { capture } from './reportShot.js';
import { isDate } from './util.js';

const fail = (res, status, message) => res.status(status).json({ error: message });
const utf8Name = (f) => Buffer.from(f.originalname, 'latin1').toString('utf8');

/** Statuses a parcel can be set to; 'new' = not looked at yet. */
export const STATES = ['new', 'moving', 'delivered', 'returned', 'problem'];

function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** A customer is its Customer No.; the name is used when a PDF has no number. */
export const customerKey = (no, name) => (String(no ?? '').trim() ? `no:${String(no).trim().toUpperCase()}` : `name:${String(name ?? '').trim()}`);

const plainName = (n) => String(n ?? '').replace(/\s+/g, '').replace(/สาขา/g, '').replace(/[()]/g, '');

/**
 * One branch under two customer numbers: invoices from two companies of the group carry each
 * company's own number for the same branch ("AB001 ร้านตัวอย่าง เมืองใหม่ ร้านตัวอย่าง สาขาเมืองใหม่" and "XY009 ร้านตัวอย่าง เมืองใหม่").
 * A name that is all inside exactly one other, longer name joins it. Returns customerKey -> the
 * branch's key and name (the fuller one).
 * @param {{customer_no, customer_name}[]} customers
 */
export function branchKeys(customers) {
  const named = new Map();
  for (const c of customers) {
    const k = customerKey(c.customer_no, c.customer_name);
    if (!named.has(k)) named.set(k, { key: k, no: c.customer_no || '', name: c.customer_name || '', plain: plainName(c.customer_name) });
  }
  const all = [...named.values()];
  const out = new Map();
  for (const c of all) {
    const fuller = c.plain.length >= 4 ? all.filter((o) => o !== c && o.plain.length > c.plain.length && o.plain.includes(c.plain)) : [];
    const to = fuller.length === 1 ? fuller[0] : c;
    out.set(c.key, { key: to.key, no: to.no, name: to.name });
  }
  return out;
}

/** Tracking numbers as typed or scanned: several per box allowed, split on spaces/commas/new lines. */
export function splitTrackings(input) {
  const list = (Array.isArray(input) ? input : String(input ?? '').split(/[\s,;]+/))
    .map((t) => String(t).toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .filter(Boolean);
  const bad = list.find((t) => t.length < 8 || t.length > 30);
  if (bad) {
    const e = new Error(`"${bad}" ไม่ใช่เลขพัสดุ (ต้องเป็นตัวอักษรหรือตัวเลข 8–30 ตัว)`);
    e.status = 400;
    throw e;
  }
  return [...new Set(list)];
}

/** A note in place of (or beside) tracking numbers, e.g. "ส่งเอง" or "สาขามารับเอง". */
export const cleanNote = (note) => String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);

// ---------------------------------------------------------------- reading
function parcelOut(p) {
  return { ...p, events: JSON.parse(p.events || '[]') };
}

export function view() {
  const invoices = db.prepare('SELECT * FROM track_invoices ORDER BY inv_date, inv_time, id').all();
  const items = new Map();
  for (const i of db.prepare('SELECT * FROM track_items ORDER BY invoice_id, line').all()) {
    (items.get(i.invoice_id) || items.set(i.invoice_id, []).get(i.invoice_id)).push(i);
  }
  const withItems = invoices.map((v) => {
    const its = items.get(v.id) || [];
    return { ...v, items: its, qty: its.reduce((n, i) => n + i.qty, 0) };
  });

  const branches = branchKeys(invoices);
  const branchOf = (no, name) => branches.get(customerKey(no, name)) || { key: customerKey(no, name), no, name };
  const pendingMap = new Map();
  for (const v of withItems.filter((x) => !x.shipment_id)) {
    const b = branchOf(v.customer_no, v.customer_name);
    const k = b.key;
    const g = pendingMap.get(k) || { key: k, customer_no: b.no, customer_name: b.name, invoices: [] };
    g.invoices.push(v);
    pendingMap.set(k, g);
  }
  const pending = [...pendingMap.values()].map((g) => ({ ...g, qty: g.invoices.reduce((n, v) => n + v.qty, 0) }));
  pending.sort((a, b) => a.customer_name.localeCompare(b.customer_name, 'th'));

  const parcels = new Map();
  for (const p of db.prepare('SELECT * FROM track_parcels ORDER BY id').all()) {
    (parcels.get(p.shipment_id) || parcels.set(p.shipment_id, []).get(p.shipment_id)).push(parcelOut(p));
  }
  const shipments = db
    .prepare('SELECT * FROM track_shipments ORDER BY id DESC')
    .all()
    .map((s) => {
      const ps = parcels.get(s.id) || [];
      const invs = withItems.filter((v) => v.shipment_id === s.id);
      // no numbers: when a note stands in for them, the status is set by hand on the send-out itself
      const state = !ps.length ? (s.note ? (STATES.includes(s.state) && s.state !== 'new' ? s.state : 'moving') : 'none') : ps.every((p) => p.state === 'delivered') ? 'delivered' : ps.some((p) => p.state === 'problem' || p.state === 'returned') ? 'problem' : 'moving';
      return { ...s, branch_key: branchOf(s.customer_no, s.customer_name).key, parcels: ps, invoices: invs, qty: invs.reduce((n, v) => n + v.qty, 0), state };
    });
  return { pending, shipments };
}

// ---------------------------------------------------------------- writing
export function saveInvoices(invoices, filename) {
  const added = [];
  const duplicates = [];
  const insInv = db.prepare(
    'INSERT INTO track_invoices (inv_no, inv_date, inv_time, customer_no, customer_name, salesman, ref_no, issuer, filename) VALUES (?,?,?,?,?,?,?,?,?)',
  );
  const insItem = db.prepare('INSERT INTO track_items (invoice_id, line, sku, description, qty, unit, imei) VALUES (?,?,?,?,?,?,?)');
  tx(() => {
    for (const v of invoices) {
      if (db.prepare('SELECT 1 FROM track_invoices WHERE inv_no = ?').get(v.invNo)) {
        duplicates.push(v.invNo);
        continue;
      }
      const id = Number(insInv.run(v.invNo, v.invDate, v.invTime, v.customerNo, v.customerName, v.salesman, v.refNo, v.issuer, filename).lastInsertRowid);
      for (const it of v.items) insItem.run(id, it.line, it.sku, it.description, it.qty, it.unit, it.imei);
      added.push(v.invNo);
    }
  });
  joinSentBox(added);
  return { added, duplicates };
}

/**
 * Invoices that went in a box already sent: same branch (under any of its customer numbers), made
 * the same day before the send-out was entered. They join that send-out instead of waiting on their
 * own. One made after the box went out is a new parcel and keeps waiting.
 * @param {string[]} [invNos]  only these (default: every waiting invoice)
 * @returns {number} how many joined
 */
export function joinSentBox(invNos) {
  const waiting = db.prepare('SELECT id, inv_no, inv_date, inv_time, customer_no, customer_name FROM track_invoices WHERE shipment_id IS NULL').all();
  const list = invNos ? waiting.filter((v) => invNos.includes(v.inv_no)) : waiting;
  if (!list.length) return 0;
  const branches = branchKeys(db.prepare('SELECT DISTINCT customer_no, customer_name FROM track_invoices').all());
  const canon = (no, name) => branches.get(customerKey(no, name))?.key || customerKey(no, name);
  const sent = db.prepare('SELECT id, customer_no, customer_name, created_at FROM track_shipments ORDER BY created_at').all();
  const set = db.prepare('UPDATE track_invoices SET shipment_id = ? WHERE id = ? AND shipment_id IS NULL');
  let n = 0;
  tx(() => {
    for (const v of list) {
      if (!v.inv_date) continue;
      const made = `${v.inv_date} ${v.inv_time || '00:00:00'}`;
      const box = sent.find((s) => canon(s.customer_no, s.customer_name) === canon(v.customer_no, v.customer_name) && s.created_at.slice(0, 10) === v.inv_date && s.created_at >= made);
      if (box) n += Number(set.run(box.id, v.id).changes);
    }
  });
  return n;
}

/**
 * Seals a customer's waiting invoices (or the given ones) into a shipment with its tracking numbers,
 * or with a note instead when the invoices went without one.
 */
export function ship({ customer_no = '', customer_name = '', invoiceIds, trackings, note }) {
  const codes = splitTrackings(trackings);
  const text = cleanNote(note);
  if (!codes.length && !text) {
    const e = new Error('ใส่เลขพัสดุหรือหมายเหตุก่อน');
    e.status = 400;
    throw e;
  }
  const branches = branchKeys(db.prepare('SELECT DISTINCT customer_no, customer_name FROM track_invoices').all());
  const canon = (no, name) => branches.get(customerKey(no, name))?.key || customerKey(no, name);
  const key = canon(customer_no, customer_name);
  const waiting = db
    .prepare('SELECT id, customer_no, customer_name FROM track_invoices WHERE shipment_id IS NULL')
    .all()
    .filter((v) => canon(v.customer_no, v.customer_name) === key && (!invoiceIds?.length || invoiceIds.map(Number).includes(v.id)));
  // the send-out goes under the branch's fuller name
  const head = [...branches.values()].find((b) => b.key === key);
  if (head) Object.assign(waiting[0] || {}, { customer_no: head.no, customer_name: head.name });
  if (!waiting.length) {
    const e = new Error('ไม่มีใบ Inv ที่รอเลขพัสดุของสาขานี้');
    e.status = 404;
    throw e;
  }
  // a parcel number this branch's send-out already has: the invoices went in that box, join it
  const same = codes.length
    ? db
        .prepare(`SELECT s.id, s.customer_no, s.customer_name FROM track_parcels p JOIN track_shipments s ON s.id = p.shipment_id WHERE p.tracking IN (${codes.map(() => '?').join(',')})`)
        .all(...codes)
        .find((s) => canon(s.customer_no, s.customer_name) === key)
    : null;
  return tx(() => {
    const id = same
      ? same.id
      : Number(db.prepare('INSERT INTO track_shipments (customer_no, customer_name, note) VALUES (?, ?, ?)').run(waiting[0].customer_no, waiting[0].customer_name, text).lastInsertRowid);
    if (same && text) db.prepare("UPDATE track_shipments SET note = TRIM(note || ' ' || ?) WHERE id = ?").run(text, id);
    const set = db.prepare('UPDATE track_invoices SET shipment_id = ? WHERE id = ?');
    for (const v of waiting) set.run(id, v.id);
    const add = db.prepare('INSERT OR IGNORE INTO track_parcels (shipment_id, tracking) VALUES (?, ?)');
    const had = new Set(db.prepare('SELECT tracking FROM track_parcels WHERE shipment_id = ?').all(id).map((p) => p.tracking));
    for (const c of codes) if (!had.has(c)) add.run(id, c);
    return id;
  });
}

/** Puts waiting invoices into a send-out already made (they went in the same box). Returns how many. */
export function addInvoices(shipmentId, ids) {
  if (!db.prepare('SELECT 1 FROM track_shipments WHERE id = ?').get(Number(shipmentId))) {
    const e = new Error('ไม่พบรอบส่งนี้');
    e.status = 404;
    throw e;
  }
  const list = [].concat(ids ?? []).map(Number).filter(Number.isInteger);
  const set = db.prepare('UPDATE track_invoices SET shipment_id = ? WHERE id = ? AND shipment_id IS NULL');
  return tx(() => list.reduce((n, id) => n + Number(set.run(Number(shipmentId), id).changes), 0));
}

export function addParcels(shipmentId, trackings) {
  const codes = splitTrackings(trackings);
  const add = db.prepare('INSERT OR IGNORE INTO track_parcels (shipment_id, tracking) VALUES (?, ?)');
  tx(() => codes.forEach((c) => add.run(shipmentId, c)));
  return codes;
}

/** Sets the status read off J&T's page, for the given parcels. Returns how many changed. */
export function setState(ids, state) {
  if (!STATES.includes(state)) {
    const e = new Error('สถานะไม่ถูกต้อง');
    e.status = 400;
    throw e;
  }
  const list = [].concat(ids ?? []).map(Number).filter(Number.isInteger);
  if (!list.length) return 0;
  const upd = db.prepare("UPDATE track_parcels SET state = ?, error = '', checked_at = datetime('now','localtime') WHERE id = ?");
  return tx(() => list.reduce((n, id) => n + Number(upd.run(state, id).changes), 0));
}

/** Status of a send-out that has a note instead of tracking numbers. Returns 1 if it was found. */
export function setShipmentState(id, state) {
  if (!STATES.includes(state) || state === 'new') {
    const e = new Error('สถานะไม่ถูกต้อง');
    e.status = 400;
    throw e;
  }
  return Number(db.prepare('UPDATE track_shipments SET state = ? WHERE id = ?').run(state, Number(id)).changes);
}

// ---------------------------------------------------------------- routes
export function trackingRoutes(app, upload) {
  const safe = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      fail(res, e.status || (e.code ? 502 : 500), e.message || 'เกิดข้อผิดพลาด');
    }
  };

  app.get('/api/tracking', (req, res) => res.json(view()));

  // the branches with parcel numbers among the send-outs in view, as a PDF or a picture (page: /tracking/report)
  app.get('/api/tracking/report.:fmt', safe(async (req, res) => {
    const fmt = req.params.fmt;
    if (fmt !== 'pdf' && fmt !== 'png') return fail(res, 404, 'ส่งออกได้เฉพาะ .pdf และ .png');
    const { from = '', to = '', show = 'active' } = req.query;
    if ((from && !isDate(from)) || (to && !isDate(to))) return fail(res, 400, 'วันที่ไม่ถูกต้อง');
    if (!['active', 'done', 'all'].includes(show)) return fail(res, 400, 'ตัวเลือกไม่ถูกต้อง');
    const qs = new URLSearchParams(from || to ? { from, to } : { show }).toString();
    const buf = await capture(`http://127.0.0.1:${req.socket.localPort}/tracking/report?${qs}`, fmt, { width: 800 });
    const name = `เลขพัสดุ-${from || to ? [from, to].filter(Boolean).join('-ถึง-') : show}.${fmt}`;
    res.setHeader('Content-Type', fmt === 'png' ? 'image/png' : 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="parcels.${fmt}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(buf);
  }));

  app.post('/api/tracking/invoices', upload.array('files', 50), safe(async (req, res) => {
    const files = req.files || [];
    if (!files.length) return fail(res, 400, 'ไม่ได้เลือกไฟล์');
    const out = { added: [], duplicates: [], errors: [] };
    for (const f of files) {
      const name = utf8Name(f);
      if (fileKind(name) !== 'pdf') {
        out.errors.push({ filename: name, error: 'ใบ Inv ต้องเป็นไฟล์ PDF' });
        continue;
      }
      try {
        const r = saveInvoices(await parseInvoicePdf(f.buffer), name);
        out.added.push(...r.added);
        out.duplicates.push(...r.duplicates);
      } catch (e) {
        out.errors.push({ filename: name, error: e.message || 'อ่านไฟล์ไม่สำเร็จ' });
      }
    }
    const any = out.added.length || out.duplicates.length;
    res.status(any ? 201 : 422).json(any ? { ...out, view: view() } : { ...out, error: out.errors.map((e) => `${e.filename}: ${e.error}`).join(' · ') });
  }));

  app.delete('/api/tracking/invoices/:id', (req, res) => {
    const r = db.prepare('DELETE FROM track_invoices WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบใบ Inv นี้');
    db.prepare('DELETE FROM track_shipments WHERE id NOT IN (SELECT shipment_id FROM track_invoices WHERE shipment_id IS NOT NULL)').run();
    res.json(view());
  });

  /** Moves one invoice back to "waiting for a tracking number". */
  app.post('/api/tracking/invoices/:id/unship', (req, res) => {
    const r = db.prepare('UPDATE track_invoices SET shipment_id = NULL WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบใบ Inv นี้');
    db.prepare('DELETE FROM track_shipments WHERE id NOT IN (SELECT shipment_id FROM track_invoices WHERE shipment_id IS NOT NULL)').run();
    res.json(view());
  });

  app.post('/api/tracking/ship', safe(async (req, res) => {
    const id = ship(req.body || {});
    res.status(201).json({ shipmentId: id, view: view() });
  }));

  app.post('/api/tracking/shipments/:id/parcels', safe(async (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM track_shipments WHERE id = ?').get(id)) return fail(res, 404, 'ไม่พบรอบส่งนี้');
    addParcels(id, req.body?.trackings);
    res.status(201).json({ view: view() });
  }));
  app.post('/api/tracking/shipments/:id/invoices', safe(async (req, res) => {
    const added = addInvoices(Number(req.params.id), req.body?.ids);
    res.json({ added, view: view() });
  }));

  app.delete('/api/tracking/parcels/:id', (req, res) => {
    const r = db.prepare('DELETE FROM track_parcels WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบเลขพัสดุนี้');
    res.json(view());
  });

  /** Undo a send-out: its invoices wait for a tracking number again. */
  app.post('/api/tracking/shipments/:id/unship', (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM track_shipments WHERE id = ?').get(id)) return fail(res, 404, 'ไม่พบรอบส่งนี้');
    tx(() => {
      db.prepare('UPDATE track_invoices SET shipment_id = NULL WHERE shipment_id = ?').run(id);
      db.prepare('DELETE FROM track_shipments WHERE id = ?').run(id);
    });
    res.json(view());
  });

  /** Change or clear a send-out's note. */
  app.patch('/api/tracking/shipments/:id', (req, res) => {
    const r = db.prepare('UPDATE track_shipments SET note = ? WHERE id = ?').run(cleanNote(req.body?.note), Number(req.params.id));
    if (!r.changes) return fail(res, 404, 'ไม่พบรอบส่งนี้');
    res.json(view());
  });

  /** Status seen on J&T's page, for one parcel. */
  app.patch('/api/tracking/parcels/:id', safe(async (req, res) => {
    if (!setState(req.params.id, req.body?.state)) return fail(res, 404, 'ไม่พบเลขพัสดุนี้');
    res.json(view());
  }));

  /** Same status for every parcel of a send-out (e.g. all delivered); a send-out with only a note keeps its own. */
  app.post('/api/tracking/shipments/:id/state', safe(async (req, res) => {
    const id = Number(req.params.id);
    const ids = db.prepare('SELECT id FROM track_parcels WHERE shipment_id = ?').all(id).map((p) => p.id);
    if (ids.length) setState(ids, req.body?.state);
    else if (!setShipmentState(id, req.body?.state)) return fail(res, 404, 'ไม่พบรอบส่งนี้');
    res.json(view());
  }));
}
