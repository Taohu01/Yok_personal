// ติดตามทวงหนี้: reads the POS export "ทะเบียนลูกค้าผิดนัดชำระ" (CSV or Excel) from a grid.
// Columns are found by their header text, so a reordered or trimmed export still reads.

/** header text (spaces removed) -> field, and how to read the cell */
const COLUMNS = {
  'ชื่อ-นามสกุล': ['name', 'text'],
  เบอร์โทร: ['phone', 'phone'],
  เลขบัตรประชาชน: ['id_card', 'text'],
  ที่อยู่: ['address', 'text'],
  'ที่ทำงาน/อาชีพ': ['occupation', 'text'],
  บุคคลอ้างอิง: ['ref_name', 'text'],
  เบอร์ผู้อ้างอิง: ['ref_phone', 'phone'],
  รุ่นมือถือ: ['model', 'text'],
  IMEI: ['imei', 'text'],
  เลขที่สัญญา: ['contract_no', 'text'],
  วันที่ทำสัญญา: ['contract_date', 'date'],
  สาขาที่ผ่อน: ['branch', 'text'],
  ราคา: ['price', 'money'],
  ยอดงวด: ['installment', 'money'],
  ชำระแล้ว: ['paid', 'money'],
  คงเหลือ: ['remaining', 'money'],
  'ค่าปรับผิดนัด(กรอกเอง)': ['fine_manual', 'money'],
  'ค่าปรับล่าช้า(ระบบผ่อน)': ['fine_late', 'money'],
  ค่าปลดล็อกเครื่อง: ['unlock_fee', 'money'],
  งวดที่ค้าง: ['overdue_count', 'int'],
  วันที่ผิดนัด: ['overdue_since', 'date'],
  'ผิดนัดมาแล้ว(วัน)': ['days_late', 'int'],
  ติดต่อล่าสุด: ['last_contact', 'date'],
  สถานะ: ['status', 'text'],
  หมายเหตุ: ['pos_remark', 'text'],
  ผู้บันทึก: ['recorded_by', 'text'],
};

export const DEBT_FIELDS = [...new Set(Object.values(COLUMNS).map(([f]) => f))];

const key = (v) => String(v ?? '').replace(/\s+/g, '');
const text = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim();

/** "06/12/2569", "6/12/2026 20:52", an Excel serial or a Date -> "2026-12-06"; anything else -> '' */
export function debtDate(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text(v));
  if (!m) return '';
  let y = +m[3];
  if (y > 2400) y -= 543;
  const d = new Date(Date.UTC(y, +m[2] - 1, +m[1]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[1]) return '';
  return d.toISOString().slice(0, 10);
}

function money(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = text(v).replace(/[,\s฿]/g, '').replace(/บาท$/, '');
  if (!s || s === '-' || s === '—') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Excel drops a phone number's leading 0 when the cell is a number */
function phone(v) {
  if (typeof v === 'number') return String(v).padStart(10, '0');
  return text(v);
}

const READ = {
  text,
  phone,
  date: debtDate,
  money,
  int: (v) => {
    const n = money(v);
    return n === null ? null : Math.round(n);
  },
};

export function isDebtGrid(grid) {
  return grid.some((r) => {
    const k = r.map(key);
    return k.includes('เลขที่สัญญา') && k.includes('ชื่อ-นามสกุล');
  });
}

/** -> { printed, rows: [{contract_no, name, ...}] } */
export function parseDebtGrid(grid) {
  const h = grid.findIndex((r) => {
    const k = r.map(key);
    return k.includes('เลขที่สัญญา') && k.includes('ชื่อ-นามสกุล');
  });
  if (h < 0) throw new Error('ไม่ใช่ไฟล์ทะเบียนลูกค้าผิดนัด: หาหัวตาราง "เลขที่สัญญา" กับ "ชื่อ-นามสกุล" ไม่เจอ');

  const cols = [];
  grid[h].forEach((cell, i) => {
    const c = COLUMNS[key(cell)];
    if (c) cols.push({ i, field: c[0], read: READ[c[1]] });
  });

  const printedCell = grid
    .slice(0, h)
    .flat()
    .map(text)
    .find((s) => s.startsWith('พิมพ์'));
  // the first line above the table names the shop, e.g. "ร้าน · ออฟฟิศ"
  const shop =
    grid
      .slice(0, h)
      .map((r) => r.map(text).find(Boolean) || '')
      .find((s) => s && !/^(ทะเบียน|สถานะ|พิมพ์|ข้อมูลลูกค้า)/.test(s)) || '';

  const byContract = new Map();
  for (const r of grid.slice(h + 1)) {
    const row = {};
    for (const c of cols) row[c.field] = c.read(r[c.i]);
    if (!row.contract_no) continue; // the total line and blank lines
    // a column the file does not have is left out, so an import keeps what is already stored
    byContract.set(row.contract_no, row); // the same contract twice: the later line wins
  }
  if (!byContract.size) throw new Error('ไฟล์นี้ไม่มีรายชื่อลูกค้า');
  return { printed: printedCell ? printedCell.replace(/^พิมพ์\s*/, '') : '', shop: shop.slice(0, 80), rows: [...byContract.values()] };
}
