// "รายชื่อที่ต้องทวงค่างวด" (PDF from the POS): every contract the POS will remind today, grouped
// by branch. Each contract is two or three text lines:
//   ABC0001 | ชื่อลูกค้า | อีก 3 วันครบกำหนด | 1/5 | 1,000 | - | - | 1,000 | หมายเหตุ
//   ผ่อน    | รุ่นมือถือ |                    | 22 ธ.ค. 2569
// The columns are read from the x positions of the header line (เลขที่สัญญา … หมายเหตุ).
import { pdfPages } from './grid.js';

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const COLS = [
  ['contract', /เลขที่สัญญา/],
  ['customer', /ลูกค้า/],
  ['notice', /แจ้งวัน/],
  ['due', /งวดที่/],
  ['installment', /ค่างวด/],
  ['fine', /ค่าปรับ/],
  ['unlock', /ค่าปลด/],
  ['total', /ยอดที่ต้อง/],
  ['note', /หมายเหตุ/],
];
const CONTRACT = /^[A-Z][A-Z0-9]{3,}$/;

/** "22 ธ.ค. 2569" -> "2026-12-22" ('' when it is not a date). */
export function thaiDateISO(text) {
  const m = String(text ?? '').match(/(\d{1,2})\s*([ก-๙.]+)\s*(\d{4})/);
  if (!m) return '';
  const mo = MONTHS.indexOf(m[2]);
  if (mo < 0) return '';
  const y = Number(m[3]) - (Number(m[3]) > 2400 ? 543 : 0);
  return `${y}-${String(mo + 1).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
}

const money = (s) => {
  const t = String(s ?? '').replace(/,/g, '').trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

/** What the "แจ้งวันนี้" column says: upcoming (อีก N วัน) · today · overdue (เลยกำหนด N วัน). */
export function noticeKind(text) {
  const t = String(text ?? '');
  if (/อีก\s*\d+\s*วัน/.test(t)) return 'upcoming';
  if (/ครบกำหนดวันน/.test(t)) return 'today';
  if (/เลยกำหนด/.test(t)) return 'overdue';
  return '';
}

/**
 * The pages of the PDF (as pdfPages gives them) -> { printed, rows }.
 * rows: { contract_no, name, plan, model, branch, notice, kind, installment_no, due_date,
 *         installment, fine, unlock_fee, total, note }
 */
export function parseDueList(pages) {
  const lines = pages.flatMap((p) => p.lines);
  const text = (l) => l.items.map((i) => i.str).join(' ');
  let printed = '';
  let branch = '';
  let cols = null;
  let row = null;
  const rows = [];
  const colOf = (x) => {
    let k = cols[0].key;
    for (const c of cols) if (x + 4 >= c.x) k = c.key;
    return k;
  };
  const done = () => {
    if (row) rows.push(row);
    row = null;
  };

  for (const l of lines) {
    const t = text(l).trim();
    if (!t || /หน้า\s*\d+\s*\/\s*\d+/.test(t)) continue;
    if (/^รายชื่อที่ต้องทวงค่างวด/.test(t)) {
      printed = printed || t.replace(/^รายชื่อที่ต้องทวงค่างวด\s*[—-]\s*/, '');
      continue;
    }
    const heading = t.match(/^(.+?)\s*·\s*\d+\s*สัญญา$/);
    if (heading && l.items.length === 1) {
      done();
      branch = heading[1].trim();
      continue;
    }
    if (/เลขที่สัญญา/.test(t)) {
      done();
      cols = COLS.map(([key, re]) => ({ key, x: l.items.find((i) => re.test(i.str))?.x })).filter((c) => c.x !== undefined);
      continue;
    }
    if (!cols) continue;

    const cell = {};
    for (const it of l.items) {
      const k = colOf(it.x);
      cell[k] = cell[k] ? `${cell[k]} ${it.str}` : it.str;
    }
    const first = String(cell.contract ?? '').trim();
    if (CONTRACT.test(first) && cell.notice) {
      done();
      row = {
        contract_no: first,
        name: String(cell.customer ?? '').trim(),
        plan: '',
        model: '',
        branch,
        notice: String(cell.notice).trim(),
        kind: noticeKind(cell.notice),
        installment_no: String(cell.due ?? '').trim(),
        due_date: '',
        installment: money(cell.installment),
        fine: money(cell.fine),
        unlock_fee: money(cell.unlock),
        total: money(cell.total),
        note: String(cell.note ?? '').trim(),
      };
      continue;
    }
    if (!row) continue;
    // the lines under a contract: plan, product (may wrap), due date, a note
    if (cell.contract && !row.plan) row.plan = String(cell.contract).trim();
    if (cell.customer) row.model = [row.model, String(cell.customer).trim()].filter(Boolean).join(' ');
    if (cell.due && !row.due_date) row.due_date = thaiDateISO(cell.due);
    if (cell.note) row.note = [row.note, String(cell.note).trim()].filter(Boolean).join(' · ');
  }
  done();
  return { printed, rows };
}

/** A PDF file -> parsed list. Refuses a PDF that is not this list. */
export async function readDueListPdf(buf) {
  let pages;
  try {
    pages = await pdfPages(buf);
  } catch {
    throw new Error('เปิดไฟล์ PDF นี้ไม่ได้ (ไฟล์อาจเสีย) ลองดาวน์โหลดจาก POS ใหม่');
  }
  const parsed = parseDueList(pages);
  if (!parsed.rows.length) throw new Error('ไม่ใช่ไฟล์ "รายชื่อที่ต้องทวงค่างวด" จาก POS หรืออ่านรายชื่อไม่ได้');
  return parsed;
}
