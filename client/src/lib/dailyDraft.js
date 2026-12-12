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
  const debts = s.debts || { notes: [] };
  if (debts.notes.length) {
    gap();
    out.push('ติดตามทวงหนี้');
    // one line per customer: what was said last that day
    const byCase = new Map();
    for (const n of debts.notes) byCase.set(n.contract_no, n);
    out.push(`- ติดตามลูกค้า ${num(byCase.size)} ราย`);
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
const HEADS = ['งานที่ทำ', 'สั่งซื้อ', 'ส่งสินค้า', 'สต๊อก', 'ติดตามทวงหนี้', 'งานค้าง / ต้องตามต่อ'];
const isHead = (line) => HEADS.includes(line.trim()) || line.startsWith('ยอดขาย:');
export const HEADER = /^งานจากระบบ \(อัปเดต \d{1,2}[:.]\d{2}\)$/;
/** Whether the text already holds a block pulled from the app (the button then reads "อัปเดต"). */
export const hasBlock = (text) => String(text).split('\n').some((l) => HEADER.test(l.trim()));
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

// ---- parts of a block: a heading line and its lines; the sales line is a part on its own
const SALES = 'ยอดขาย';
const ORDER = ['งานที่ทำ', SALES, 'สั่งซื้อ', 'ส่งสินค้า', 'สต๊อก', 'ติดตามทวงหนี้', 'งานค้าง / ต้องตามต่อ'];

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

/**
 * One part, three ways: `base` = what the app wrote last time, `mine` = the part as it is now
 * (maybe edited), `theirs` = what the app says now.
 * - a line the writer added or edited (not in base) stays;
 * - a line the writer deleted (in base, not in mine) does not come back;
 * - an untouched line from the app that is no longer true (in base and mine, not in theirs) goes;
 * - a new line from the app (in theirs, not in base or mine) is added next to its neighbour.
 */
function mergeItems(base, mine, theirs) {
  const b = new Set(base);
  const t = new Set(theirs);
  const out = mine.filter((l) => !(b.has(l) && !t.has(l)));
  theirs.forEach((l, i) => {
    if (out.includes(l) || b.has(l)) return;
    // after the closest line above it (in the app's order) that is already there,
    // else before the closest one below it, else at the end
    for (let j = i - 1; j >= 0; j--) {
      const at = out.lastIndexOf(theirs[j]);
      if (at >= 0) return void out.splice(at + 1, 0, l);
    }
    for (let j = i + 1; j < theirs.length; j++) {
      const at = out.indexOf(theirs[j]);
      if (at >= 0) return void out.splice(at, 0, l);
    }
    out.push(l);
  });
  return out;
}

/** The merged block text, parts in the app's order; parts the writer made themselves keep their place at the end. */
function mergeBlock(baseText, mineText, theirsText) {
  const base = new Map(parts(baseText).map((p) => [p.key, p]));
  const mine = parts(mineText);
  const theirs = new Map(parts(theirsText).map((p) => [p.key, p]));
  const keys = [...new Set([...mine.map((p) => p.key), ...theirs.keys()])];
  const rank = (k) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  keys.sort((a, b) => rank(a) - rank(b));
  const mineBy = new Map(mine.map((p) => [p.key, p]));
  const out = [];
  for (const k of keys) {
    const m = mineBy.get(k);
    const t = theirs.get(k);
    const items = mergeItems(base.get(k)?.items || [], m?.items || [], t?.items || []);
    if (!items.length) continue;
    const head = m?.head ?? t?.head ?? '';
    out.push([head, ...items].filter((l, i) => i > 0 || l).join('\n'));
  }
  return out.join('\n\n');
}

/**
 * Puts the day's block into `text`. The first time it is added at the end under a header with
 * the time. Pressing again only adds and refreshes what the app wrote: what the writer typed or
 * edited in the block stays, and what they deleted stays deleted. `base` is the block the app
 * wrote last time (null when unknown: then nothing already there is taken out).
 * Returns { text, block, status: 'added' | 'updated' | 'same' | 'empty' }; keep `block` as the next base.
 */
export function mergeDraft(text, draft, time, base = null) {
  if (!draft.trim()) return { text, block: draft, status: 'empty' };
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const at = findBlock(lines);
  if (!at) {
    const body = text.replace(/\s+$/, '');
    return { text: `${body ? `${body}\n\n` : ''}${header(time)}\n${draft}`, block: draft, status: 'added' };
  }
  const hadHeader = HEADER.test(lines[at.start].trim());
  const old = lines.slice(hadHeader ? at.start + 1 : at.start, at.end + 1).join('\n').trim();
  const merged = mergeBlock(base ?? '', old, draft);
  if (merged === old) return { text, block: draft, status: 'same' };
  const next = [...lines.slice(0, at.start), header(time), ...merged.split('\n'), ...lines.slice(at.end + 1)];
  return { text: next.join('\n'), block: draft, status: 'updated' };
}

/** What goes to ChatGPT: the ask, then the summary. */
export const formalPrompt = (text) =>
  `ช่วยเรียบเรียงสรุปงานประจำวันต่อไปนี้ให้เป็นภาษาทางการ อ่านง่าย สำหรับส่งรายงานหัวหน้าทาง LINE คงชื่อ ตัวเลข วันที่ และเลขพัสดุไว้ตามเดิมทุกตัว ห้ามเพิ่มข้อมูลที่ไม่มีในต้นฉบับ\n\n${text.trim()}`;
