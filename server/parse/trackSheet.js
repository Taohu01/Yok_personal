// Reads a courier sheet ("branch | qty | tracking no. | carrier | date | amount"), from OCR text or a
// spreadsheet, and matches each branch name to a customer on the invoices.

/** A tracking number as OCR may print it: letters O/o read for 0, stray spaces. */
function asTracking(cell) {
  let s = String(cell ?? '').replace(/[\s-]/g, '');
  // all digits but for a few O / I / l that OCR read in place of 0 / 1
  if (/^[\dOoIl|]{10,16}$/.test(s) && (s.match(/\d/g) || []).length >= 3) s = s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
  s = s.toUpperCase();
  if (!/^[A-Z]{0,4}\d{10,16}[A-Z]{0,3}$/.test(s)) return '';
  return s;
}

const isInt = (c) => /^\d{1,3}$/.test(String(c).trim());
const DATE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/;

/** "1&T", "J8T", "j&t" ... -> "J&T"; other carriers kept as read. */
function carrierOf(cell) {
  const s = String(cell ?? '').trim();
  if (/^[1IJjl][&8]?[Tt]$|J\s*&\s*T|^.&T$/i.test(s)) return 'J&T';
  return s;
}

/**
 * The day a row was sent, as YYYY-MM-DD ('' when unknown): "03/12/2569", "3-12-69", "03/12/2026",
 * or an Excel date stored as a serial number.
 */
export function dayOf(dateText, serial) {
  let y;
  let m;
  let d;
  const t = DATE.exec(dateText || '');
  if (t) {
    [d, m, y] = [+t[1], +t[2], +t[3]];
    if (y < 100) y += y >= 50 ? 2500 : 2000; // "69" is พ.ศ. 2569
    if (y > 2400) y -= 543;
  } else if (serial) {
    const x = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    [y, m, d] = [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()];
    if (y > 2400) y -= 543; // the date was typed with a Thai year, so Excel holds it 543 years on
  } else return '';
  const x = new Date(Date.UTC(y, m - 1, d));
  if (x.getUTCMonth() !== m - 1 || x.getUTCDate() !== d) return '';
  return x.toISOString().slice(0, 10);
}
// an Excel date cell read as a number: 2009–2064, or the same years typed in พ.ศ. (2552–2607)
const isSerial = (c) => /^\d{5,6}(\.\d+)?$/.test(c) && ((+c >= 40000 && +c <= 60000) || (+c >= 238000 && +c <= 258000));
const isDateCell = (c) => DATE.test(c) || isSerial(c);

/** One row of cells -> { name, qty, tracking, carrier, date, day, amount } or null when it has no tracking number. */
export function readRow(cells) {
  const list = cells.map((c) => String(c ?? '').trim()).filter((c) => c !== '');
  const at = list.findIndex((c) => asTracking(c));
  if (at < 0) return null;
  // a date before the number (e.g. the day the goods came in) is not part of the branch name
  const before = list.slice(0, at).filter((c) => !isDateCell(c));
  const after = list.slice(at + 1);
  // the quantity is the whole number right before the tracking number (when the name is separate from it)
  let qty = null;
  if (before.length > 1 && isInt(before.at(-1))) qty = Number(before.pop());
  const name = before
    .join(' ')
    .replace(/^[|\s:;,.\-–]+|[|\s:;,.\-–]+$/g, '')
    .replace(/\s+/g, ' ');
  const dateCell = after.find((c) => DATE.test(c)) || '';
  const carrierCell = after.find((c) => /[A-Za-z&]/.test(c) && !DATE.test(c)) || '';
  const serial = dateCell ? '' : after.find(isSerial) || '';
  const nums = after.filter((c) => c !== serial && /^\d+(?:[.,]\d+)?$/.test(c.replace(/,/g, '')));
  return {
    name,
    qty,
    tracking: asTracking(list[at]),
    carrier: carrierOf(carrierCell),
    date: dateCell.match(DATE)?.[0] || '',
    day: dayOf(dateCell, serial ? Math.floor(+serial) : 0),
    amount: nums.length ? nums.at(-1) : '',
  };
}

/** OCR text: columns come out separated by 2+ spaces (or a tab / bar); a line with single spaces is split into words. */
export function rowsFromText(text) {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    let cells = line.split(/\s{2,}|\t|\s\|\s?/);
    if (cells.length < 3) {
      // no wide gaps: words; keep the name's words together by only splitting around numbers later
      cells = line.trim().split(/\s+/);
    }
    const r = readRow(cells);
    if (r) rows.push(r);
  }
  return dedupe(rows);
}

/** A spreadsheet grid (array of rows of cells). */
export function rowsFromGrid(grid) {
  return dedupe(grid.map((r) => readRow(r)).filter(Boolean));
}

function dedupe(rows) {
  const seen = new Set();
  return rows.filter((r) => !seen.has(r.tracking) && seen.add(r.tracking));
}

// ------------------------------------------------------------------ matching names

/**
 * Compares Thai names the way OCR gets them wrong least: no spaces or punctuation, no tone marks,
 * and "ํา" (nikhahit + sara aa, as OCR often prints it) the same as "ำ".
 */
export function normName(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/ํา/g, 'ำ')
    .replace(/[็-๎]/g, '')
    .toLowerCase()
    // keep Thai vowel signs (category M): only tone marks were dropped above
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

function bigrams(s) {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** 0..1, how alike two names are after normName. */
export function similarity(a, b) {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 3 && long.includes(short)) return 0.75 + 0.2 * (short.length / long.length);
  const A = bigrams(x);
  const B = bigrams(y);
  if (!A.length || !B.length) return 0;
  const pool = [...B];
  let hit = 0;
  for (const g of A) {
    const i = pool.indexOf(g);
    if (i >= 0) {
      hit++;
      pool.splice(i, 1);
    }
  }
  return (2 * hit) / (A.length + B.length);
}

export const MATCH_AT = 0.6;

/**
 * Best customer for a sheet name. `customers`: [{ customer_no, customer_name }]; `aliases`: Map(normName -> customer key).
 * Returns { customer, score, by: 'alias' | 'name' } or null.
 */
export function matchCustomer(name, customers, aliases, keyOf) {
  const n = normName(name);
  if (!n) return null;
  const remembered = aliases?.get(n);
  if (remembered) {
    const c = customers.find((x) => keyOf(x) === remembered);
    if (c) return { customer: c, score: 1, by: 'alias' };
  }
  let best = null;
  for (const c of customers) {
    const score = Math.max(similarity(name, c.customer_name), c.customer_no ? similarity(name, c.customer_no) : 0);
    if (!best || score > best.score) best = { customer: c, score, by: 'name' };
  }
  return best && best.score >= MATCH_AT ? best : null;
}
