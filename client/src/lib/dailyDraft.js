// สรุปงานรายวัน: the block "ดึงงานวันนี้มาช่วยเขียน" writes from what the app knows about the day,
// and putting it into the text again as an update. Plain JS so tests can import it.
import { MONTH_FULL, duration, fromISO, num, thaiShort } from './thai.js';

/** Who writes the summary: the second line of its title. */
export const ROLE = 'เจ้าหน้าที่จัดซื้อ/ติดตามทวงหนี้';
const fullThai = (iso) => {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
};
/** The two-line title at the top: the day written about, then who wrote it. */
export const titleFor = (date) => `วันที่ ${fullThai(date)}\n${ROLE}`;
const TITLE = new RegExp(`^\\s*วันที่ [^\\n]*\\n${ROLE.replace('/', '\\/')}[ \\t]*(\\n|$)`);

/** The text without its title, and whether it had one. */
export function splitTitle(text) {
  const m = TITLE.exec(text);
  return m ? { body: text.slice(m[0].length).replace(/^\s*\n/, ''), had: true } : { body: text, had: false };
}

/** The title on top of `body`, a blank line between. */
export const withTitle = (body, date) => `${titleFor(date)}\n${body.trim() ? `\n${body.replace(/^\s+/, '')}` : ''}`;

const STATE = { delivered: 'ถึงแล้ว', moving: 'กำลังส่ง', problem: 'มีปัญหา', none: 'ยังไม่มีเลขพัสดุ', new: 'รอเช็ก' };

/** The day's work as text: cards, sales, send-outs, stock files, debt follow-ups, what is left. */
export function draftFromDay(s) {
  const out = [];
  const gap = () => out.length && out.push('');
  const { worked, open, due } = s.cards;
  if (worked.length) {
    out.push('งานที่ทำ');
    for (const c of worked) out.push(`- ${c.status === 'done' ? '✓' : '…'} ${c.title}${c.minutes ? ` (${duration(c.minutes)})` : ''}${c.status === 'done' ? '' : ' — ยังไม่เสร็จ'}`);
  }
  const t = s.sales.totals;
  if (t.bills) {
    gap();
    out.push(`ยอดขาย: ${num(t.bills)} บิล · ${num(t.qty)} ชิ้น · สุทธิ ${num(t.net)} บาท${t.discount ? ` · ส่วนลด ${num(t.discount)} บาท` : ''}${t.noSlip ? ` · ยังไม่มีสลิป ${t.noSlip} บิล` : ''}`);
  }
  const buys = s.purchases || [];
  if (buys.length) {
    gap();
    out.push('สั่งซื้อ');
    for (const p of buys) out.push(`- ${p.product} × ${num(p.qty)}${p.branch ? ` (${p.branch})` : ''}${p.supplier ? ` — ${p.supplier}` : ''}`);
  }
  const waiting = s.tracking.waiting || [];
  if (s.tracking.sent.length || s.tracking.invoicesIn) {
    gap();
    out.push('ส่งสินค้า');
    if (s.tracking.invoicesIn) out.push(`- รับใบ Inv เข้าระบบ ${s.tracking.invoicesIn} ใบ`);
    for (const x of s.tracking.sent) {
      const what = [x.invoices.length ? `${x.invoices.length} ใบ Inv` : '', x.qty ? `${num(x.qty)} ชิ้น` : ''].filter(Boolean).join(' · ');
      const how = x.parcels.length ? `เลขพัสดุ ${x.parcels.join(', ')}` : x.note || '';
      out.push(`- ${x.customer_name || 'ไม่ระบุสาขา'}${what ? ` (${what})` : ''}${how ? ` — ${how}` : ''} [${STATE[x.state] || x.state}]`);
    }
    for (const w of waiting) out.push(`- ${w.customer_name || 'ไม่ระบุสาขา'} (${w.invoices} ใบ Inv) — รอเลขพัสดุ`);
  }
  if (s.stock.imports.length) {
    gap();
    out.push('สต๊อก');
    for (const i of s.stock.imports) out.push(`- นำเข้า ${i.title || i.filename} (${num(i.line_count)} รายการ)`);
  }
  const debts = { notes: [], reminded: [], ...s.debts };
  if (debts.notes.length || debts.reminded.length) {
    gap();
    out.push('ติดตามทวงหนี้');
  }
  if (debts.reminded.length) {
    out.push(`- ส่งข้อความเตือนลูกค้าที่ใกล้ครบกำหนดชำระ ${num(debts.reminded.length)} ราย`);
    // who, and how many days ahead of the due date the message went
    for (const r of debts.reminded) {
      const sent = String(r.notified_at || s.date || '').slice(0, 10);
      const ahead = sent && r.due_date ? Math.round((fromISO(r.due_date) - fromISO(sent)) / 86400000) : null;
      const when = ahead === null ? '' : ahead > 0 ? `เตือนก่อนครบกำหนด ${ahead} วัน` : ahead === 0 ? 'เตือนวันครบกำหนด' : `เลยกำหนดมาแล้ว ${-ahead} วัน`;
      out.push(`  • ${r.name} (${r.contract_no})${when ? ` — ${when}` : ''}${r.due_date ? ` (ครบ ${thaiShort(r.due_date)})` : ''}`);
    }
  }
  if (debts.notes.length) {
    // one line per customer: what was said last that day
    const byCase = new Map();
    for (const n of debts.notes) byCase.set(n.contract_no, n);
    out.push(`- ติดตามลูกค้า ${num(byCase.size)} ราย`);
    for (const n of byCase.values()) out.push(`  • ${n.name} (${n.contract_no}) — ${n.body.replace(/\s*\n\s*/g, ' ').trim()}`);
  }
  const carry = [...new Map([...open, ...due].map((c) => [c.id, c])).values()];
  if (carry.length) {
    gap();
    out.push('งานค้าง / ต้องตามต่อ');
    for (const c of carry) out.push(`- ${c.title}${c.due_date ? ` (กำหนด ${thaiShort(c.due_date)})` : ''}`);
  }
  return out.join('\n');
}

// the first line of each part draftFromDay writes
const HEADS = ['งานที่ทำ', 'สั่งซื้อ', 'ส่งสินค้า', 'สต๊อก', 'ติดตามทวงหนี้', 'งานค้าง / ต้องตามต่อ'];
export const HEADER = /^งานจากระบบ \(อัปเดต \d{1,2}[:.]\d{2}\)$/;
/** Whether the text already holds a block pulled from the app (the button then reads "อัปเดต"). */
export const hasBlock = (text) => String(text).split('\n').some((l) => HEADER.test(l.trim()));
const header = (time) => `งานจากระบบ (อัปเดต ${time})`;

// ---- parts of a block: a heading line and its lines; the sales line is a part on its own
const SALES = 'ยอดขาย';
const ORDER = ['งานที่ทำ', SALES, 'สั่งซื้อ', 'ส่งสินค้า', 'สต๊อก', 'ติดตามทวงหนี้', 'งานค้าง / ต้องตามต่อ'];
const rank = (k) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);

/** Block text -> [{ key, head, items }] (head is '' for the sales part, whose one line is its item). */
function parts(text) {
  const out = [];
  for (const para of String(text).split(/\n\s*\n/)) {
    const lines = para.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    if (lines[0].startsWith(`${SALES}:`)) out.push({ key: SALES, head: '', items: lines });
    else out.push({ key: lines[0].trim(), head: lines[0], items: lines.slice(1) });
  }
  return out;
}

// lines are compared without the spaces around them; a "stem" also ignores the numbers in it
const key = (l) => l.trim().replace(/\s+/g, ' ');
const stem = (l) => key(l).replace(/[\d,.]+/g, '#');

/**
 * Brings the day's work into `text`, line by line, wherever it is on the page: the writer may move
 * lines, rename the headings or write around them, and nothing is pulled in twice.
 * - a line from the app that is already somewhere in the text is left where it is;
 * - a line the app offered last time (`base`) and the writer deleted does not come back, nor does
 *   the same line with only its numbers changed ("รับใบ Inv เข้าระบบ 5 ใบ" -> "6 ใบ");
 * - a line the app wrote last time, untouched and no longer true, goes ("… ก — ยังไม่เสร็จ");
 * - a new line goes next to its neighbour from the same part, else under its heading, else its part
 *   is added before the next part that is there, else at the end under "งานจากระบบ (อัปเดต …)".
 * `base` is the block the app wrote last time (null when unknown: then nothing is taken out).
 * Returns { text, block, status: 'added' | 'updated' | 'same' | 'empty' }; keep `block` as the next base.
 */
export function mergeDraft(text, draft, time, base = null) {
  if (!draft.trim()) return { text, block: draft, status: 'empty' };
  let lines = String(text).replace(/\r\n/g, '\n').split('\n');
  if (lines.length === 1 && !lines[0].trim()) lines = [];
  const theirs = parts(draft);
  const now = new Set(theirs.flatMap((p) => p.items).map(key));
  const before = new Set(parts(base ?? '').flatMap((p) => p.items).map(key));
  const had = new Set(lines.map(key));
  const fromApp = [...now, ...before].some((k) => had.has(k)) || lines.some((l) => HEADER.test(l.trim()));
  // what the writer took out of what the app offered last time
  const deleted = new Set([...before].filter((k) => !had.has(k)).map(stem));
  let changed = false;

  // 1. the app's own lines that are no longer true; a heading of the app's left with nothing under it goes too
  const stale = (l) => before.has(key(l)) && !now.has(key(l));
  const drop = new Set(lines.flatMap((l, i) => (stale(l) ? [i] : [])));
  if (drop.size) {
    changed = true;
    const stillHeads = new Set(theirs.map((p) => key(p.head)));
    lines.forEach((l, i) => {
      if (!HEADS.includes(l.trim()) || stillHeads.has(key(l))) return;
      let j = i + 1;
      let all = j < lines.length && !!lines[j].trim();
      for (; j < lines.length && lines[j].trim(); j++) if (!drop.has(j)) all = false;
      if (!all) return;
      drop.add(i);
      if (j < lines.length) drop.add(j); // the blank line after it
      else if (i > 0 && !lines[i - 1].trim()) drop.add(i - 1);
    });
    lines = lines.filter((_, i) => !drop.has(i));
  }

  // 2. new lines, next to where they belong
  const has = (l) => lines.some((x) => key(x) === key(l));
  const lastIndex = (l) => lines.findLastIndex((x) => key(x) === key(l));
  const paraEnd = (i) => {
    while (i + 1 < lines.length && lines[i + 1].trim()) i++;
    return i;
  };
  const newParts = [];
  for (const p of theirs) {
    const fresh = [];
    p.items.forEach((l, i) => {
      if (has(l) || before.has(key(l)) || deleted.has(stem(l))) return;
      changed = true;
      for (let j = i - 1; j >= 0; j--) {
        const at = lastIndex(p.items[j]);
        if (at >= 0) return void lines.splice(at + 1, 0, l);
      }
      for (let j = i + 1; j < p.items.length; j++) {
        const at = lines.findIndex((x) => key(x) === key(p.items[j]));
        if (at >= 0) return void lines.splice(at, 0, l);
      }
      const h = p.head ? lines.findIndex((x) => key(x) === key(p.head)) : -1;
      if (h >= 0) return void lines.splice(paraEnd(h) + 1, 0, l);
      fresh.push(l);
    });
    if (fresh.length) newParts.push({ ...p, items: fresh });
  }
  let added = false;
  for (const p of newParts) {
    const block = [p.head, ...p.items].filter(Boolean);
    // before the first heading of a later part that is in the text
    const at = lines.findIndex((x) => HEADS.includes(x.trim()) && rank(x.trim()) > rank(p.key));
    if (at >= 0 && fromApp) {
      lines.splice(at, 0, ...block, '');
      continue;
    }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const head = !added && !lines.some((l) => HEADER.test(l.trim())) ? [header(time)] : [];
    lines.push(...(lines.length ? [''] : []), ...head, ...block);
    added = true;
  }

  if (!changed) return { text, block: draft, status: 'same' };
  lines = lines.map((l) => (HEADER.test(l.trim()) ? header(time) : l));
  return { text: lines.join('\n'), block: draft, status: fromApp ? 'updated' : 'added' };
}

/** What goes to ChatGPT: the ask, then the summary. */
export const formalPrompt = (text) =>
  `ช่วยเรียบเรียงสรุปงานประจำวันต่อไปนี้ให้เป็นภาษาทางการ อ่านง่าย สำหรับส่งรายงานหัวหน้าทาง LINE คงชื่อ ตัวเลข วันที่ และเลขพัสดุไว้ตามเดิมทุกตัว ห้ามเพิ่มข้อมูลที่ไม่มีในต้นฉบับ\n\n${text.trim()}`;
