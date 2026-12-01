const MONTH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromISO(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "21 พ.ย. 69" */
export function thaiShort(iso) {
  const d = typeof iso === 'string' ? fromISO(iso) : iso;
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${String((d.getFullYear() + 543) % 100).padStart(2, '0')}`;
}

/** "ศุกร์ 21 พ.ย." with วันนี้ / เมื่อวาน */
export function thaiDayHeading(iso) {
  const d = fromISO(iso);
  const today = fromISO(todayISO());
  const diff = Math.round((today - d) / 86400000);
  const base = `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${d.getFullYear() + 543}`;
  if (diff === 0) return `วันนี้ · ${base}`;
  if (diff === 1) return `เมื่อวาน · ${base}`;
  return `${DAY[d.getDay()]} · ${base}`;
}

/** SQLite "2026-11-21 14:03:10" -> "21 พ.ย. 69 · 14:03" */
export function thaiStamp(sqlDateTime) {
  if (!sqlDateTime) return '';
  const [date, time = ''] = sqlDateTime.split(' ');
  return `${thaiShort(date)} · ${time.slice(0, 5)}`;
}

export function duration(minutes) {
  const m = Number(minutes) || 0;
  if (!m) return '';
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} นาที`;
  return r ? `${h} ชม. ${r} นาที` : `${h} ชม.`;
}

const nf = new Intl.NumberFormat('th-TH');
export const num = (n) => (n === null || n === undefined ? '—' : nf.format(n));

export function bahtShort(n) {
  if (!n) return '฿0';
  if (n >= 1e6) return `฿${(n / 1e6).toLocaleString('th-TH', { maximumFractionDigits: 2 })} ล้าน`;
  return `฿${nf.format(Math.round(n))}`;
}

// ------------------------------------------------------------------ typed Thai dates
export const MONTH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const WEEKDAY_SHORT = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

/** ISO -> "1/12/2569", the form the date box shows and accepts back */
export function thaiInputDate(iso) {
  if (!iso) return '';
  const d = fromISO(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() + 543}`;
}

const monthFromName = (word) => {
  const w = word.replace(/\./g, '');
  if (!w) return 0;
  const i = MONTH_SHORT.findIndex((m) => m.replace(/\./g, '') === w);
  if (i >= 0) return i + 1;
  const j = MONTH_FULL.findIndex((m) => m.startsWith(w));
  return j >= 0 ? j + 1 : 0;
};

/**
 * A date as typed: "1/12/69", "1-12-2569", "1.12.2026", "1 ธ.ค. 69", "1 ธันวาคม 2569", "1/12" (this year).
 * Two-digit and 25xx years are พ.ศ.; 19xx/20xx are ค.ศ. Returns ISO, '' for empty, or null if it is not a real date.
 */
export function parseThaiDate(text, today = new Date()) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  let d, m, y;
  const named = s.match(/^(\d{1,2})\s*([ก-๙.]+)\s*(\d{2,4})?$/);
  // digits only, as when the slashes were left out: 01122569 / 011269
  const packed = s.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/);
  const numeric = s.match(/^(\d{1,2})\s*[/.\-\s]\s*(\d{1,2})(?:\s*[/.\-\s]\s*(\d{2,4}))?$/);
  if (named) [, d, m, y] = [null, named[1], monthFromName(named[2]), named[3]];
  else if (numeric) [, d, m, y] = [null, numeric[1], numeric[2], numeric[3]];
  else if (packed) [, d, m, y] = [null, packed[1], packed[2], packed[3]];
  else return null;
  d = Number(d);
  m = Number(m);
  if (y === undefined) y = today.getFullYear();
  else {
    y = Number(y);
    if (y < 100) y += 2500; // "69" -> 2569
    if (y > 2400) y -= 543; // พ.ศ. -> ค.ศ.
  }
  const date = new Date(y, m - 1, d);
  if (!m || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return todayISO(date);
}

/**
 * While typing digits into the date box: "01" -> "01/", "01/12" -> "01/12/". Only when adding
 * characters (deleting a "/" leaves it gone), and a "/" typed right after an automatic one is dropped.
 */
export function autoSlash(prev, next) {
  if (next.length <= prev.length) return next;
  if (/\/\/$/.test(next) && prev.endsWith('/')) return prev;
  if (/^\d{2}$/.test(next) || /^\d{1,2}\/\d{2}$/.test(next)) return `${next}/`;
  return next;
}
