// สรุปงานรายวัน: the block "ดึงงานวันนี้มาช่วยเขียน" writes from what the app knows about the day,
// and putting it into the text again as an update. Plain JS so tests can import it.
import { duration, num, thaiShort } from './thai.js';

const STATE = { delivered: 'ถึงแล้ว', moving: 'กำลังส่ง', problem: 'มีปัญหา', none: 'ยังไม่มีเลขพัสดุ', new: 'รอเช็ก' };
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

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
  if (s.tracking.sent.length || s.tracking.invoicesIn) {
    gap();
    out.push('ส่งสินค้า');
    if (s.tracking.invoicesIn) out.push(`- รับใบ Inv เข้าระบบ ${s.tracking.invoicesIn} ใบ`);
    for (const x of s.tracking.sent) {
      const what = [x.invoices.length ? `${x.invoices.length} ใบ Inv` : '', x.qty ? `${num(x.qty)} ชิ้น` : ''].filter(Boolean).join(' · ');
      const how = x.parcels.length ? `เลขพัสดุ ${x.parcels.join(', ')}` : x.note || '';
      out.push(`- ${x.customer_name || 'ไม่ระบุสาขา'}${what ? ` (${what})` : ''}${how ? ` — ${how}` : ''} [${STATE[x.state] || x.state}]`);
    }
  }
  if (s.stock.imports.length) {
    gap();
    out.push('สต๊อก');
    for (const i of s.stock.imports) out.push(`- นำเข้า ${i.title || i.filename} (${num(i.line_count)} รายการ)`);
  }
  const debts = s.debts || { notes: [], imports: [] };
  if (debts.notes.length || debts.imports.length) {
    gap();
    out.push('ติดตามทวงหนี้');
    for (const i of debts.imports) out.push(`- นำเข้าทะเบียนลูกค้าผิดนัด ${num(i.rows)} ราย${i.added ? ` (ใหม่ ${num(i.added)})` : ''}${i.gone ? ` · หลุดจากรายการ ${num(i.gone)}` : ''}`);
    // one line per customer: what was said last that day
    const byCase = new Map();
    for (const n of debts.notes) byCase.set(n.contract_no, n);
    if (byCase.size) out.push(`- ติดตามลูกค้า ${num(byCase.size)} ราย`);
    for (const n of byCase.values()) out.push(`  • ${n.name} (${n.contract_no}) — ${clip(n.body.split('\n')[0].trim(), 70)}`);
  }
  const carry = [...new Map([...open, ...due].map((c) => [c.id, c])).values()];
  if (carry.length) {
    gap();
    out.push('งานค้าง / ต้องตามต่อ');
    for (const c of carry) out.push(`- ${c.title}${c.due_date ? ` (กำหนด ${thaiShort(c.due_date)})` : ''}`);
  }
  return out.join('\n');
}

// the first line of each part draftFromDay writes; an older block is found by these
const HEADS = ['งานที่ทำ', 'ส่งสินค้า', 'สต๊อก', 'ติดตามทวงหนี้', 'งานค้าง / ต้องตามต่อ'];
const isHead = (line) => HEADS.includes(line.trim()) || line.startsWith('ยอดขาย:');
export const HEADER = /^งานจากระบบ \(อัปเดต \d{1,2}[:.]\d{2}\)$/;
const header = (time) => `งานจากระบบ (อัปเดต ${time})`;

/** Where the block from the app sits in `text`: [start, end] line indexes, or null. */
function findBlock(lines) {
  let start = lines.findIndex((l) => HEADER.test(l.trim()));
  let i;
  if (start >= 0) i = start + 1;
  else {
    // written before the block had a header: the text opens with one of its parts
    const first = lines.findIndex((l) => l.trim());
    if (first < 0 || !isHead(lines[first])) return null;
    start = first;
    i = first;
  }
  // take whole parts (a part runs to the next blank line) while they are the app's parts
  let end = i - 1;
  while (i < lines.length) {
    while (i < lines.length && !lines[i].trim()) i++;
    if (i >= lines.length || !isHead(lines[i])) break;
    while (i < lines.length && lines[i].trim()) i++;
    end = i - 1;
  }
  return { start, end };
}

/**
 * Puts the day's block into `text`. The first time it is added at the end under a header with
 * the time; pressing again replaces that block and the time. When the block already says the
 * same thing, nothing changes. Returns { text, status: 'added' | 'updated' | 'same' | 'empty' }.
 */
export function mergeDraft(text, draft, time) {
  if (!draft.trim()) return { text, status: 'empty' };
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const at = findBlock(lines);
  if (!at) {
    const body = text.replace(/\s+$/, '');
    return { text: `${body ? `${body}\n\n` : ''}${header(time)}\n${draft}`, status: 'added' };
  }
  const hadHeader = HEADER.test(lines[at.start].trim());
  const old = lines.slice(hadHeader ? at.start + 1 : at.start, at.end + 1).join('\n').trim();
  if (old === draft.trim()) return { text, status: 'same' };
  const next = [...lines.slice(0, at.start), header(time), ...draft.split('\n'), ...lines.slice(at.end + 1)];
  return { text: next.join('\n'), status: 'updated' };
}

/** What goes to ChatGPT: the ask, then the summary. */
export const formalPrompt = (text) =>
  `ช่วยเรียบเรียงสรุปงานประจำวันต่อไปนี้ให้เป็นภาษาทางการ อ่านง่าย สำหรับส่งรายงานหัวหน้าทาง LINE คงชื่อ ตัวเลข วันที่ และเลขพัสดุไว้ตามเดิมทุกตัว ห้ามเพิ่มข้อมูลที่ไม่มีในต้นฉบับ\n\n${text.trim()}`;
