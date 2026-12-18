// ใบสั่งซื้อ: adding the branches' orders up supplier by supplier. Plain JS so tests can import it.
import { MONTH_FULL, fromISO, num } from './thai.js';

export const NO_SUPPLIER = 'ไม่ระบุซัพ';
export const OFFICE = 'ออฟฟิศ';
const key = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Two sheets from the same orders: 'approve' (ขออนุมัติ) names the branch that asked;
 * 'supplier' (ส่งซัพ) is where the supplier delivers: the office, except a franchise gets its own.
 */
export const SHEETS = { approve: 'ขออนุมัติ', supplier: 'ส่งซัพ' };

/** "สาขาที่จัดซื้อ" on the sheet. */
export const buyerOf = (branch, sheet = 'approve') => {
  if (sheet === 'supplier') return branch?.kind === 'franchise' ? branch.name : OFFICE;
  return branch?.name || OFFICE;
};

/**
 * The day's lines -> one group per supplier. Inside, one row per product + colour + branch that
 * asked (สาขาที่จัดซื้อ), with its total, the line ids under it and the branches that asked:
 * [{ supplier, qty, amount, unpriced, items: [{ product, color, buyer, qty, price, amount, ids, approver, mixed, notes, branches: [{ id, code, name, qty }] }] }].
 * price is the ราคาส่ง per piece when every line under the row has the same one (else null);
 * amount adds up qty × price of the lines that have a price; unpriced counts rows missing one.
 * Same name in another case or spacing counts as one. Lines without a supplier come last.
 */
export function bySupplier(lines, branches, sheet = 'approve') {
  const byId = new Map(branches.map((b) => [b.id, b]));
  const order = new Map(branches.map((b, i) => [b.id, i]));
  const groups = new Map();
  for (const l of lines) {
    const b = byId.get(l.branch_id) || { id: l.branch_id, code: '', name: 'สาขาที่ลบไปแล้ว', kind: 'branch' };
    const buyer = buyerOf(b, sheet);
    const sk = key(l.supplier);
    const g = groups.get(sk) || { supplier: String(l.supplier ?? '').trim(), qty: 0, amount: 0, items: new Map(), names: new Map() };
    // the same product for several branches is written one way on the sheet (as first entered)
    if (!g.names.has(key(l.product))) g.names.set(key(l.product), l.product.trim());
    const ik = [key(l.product), key(l.color), buyer].join('|');
    const it = g.items.get(ik) || { product: g.names.get(key(l.product)), color: String(l.color ?? '').trim(), buyer, rank: buyer === OFFICE && sheet === 'supplier' ? -1 : (order.get(b.id) ?? Infinity), qty: 0, amount: 0, prices: new Set(), ids: [], approvers: new Set(), notes: [], branches: new Map() };
    it.qty += l.qty;
    g.qty += l.qty;
    const price = l.price ?? null;
    it.prices.add(price);
    if (price !== null) {
      it.amount += price * l.qty;
      g.amount += price * l.qty;
    }
    it.ids.push(l.id);
    it.approvers.add(l.approver || '');
    const bq = it.branches.get(b.id) || { id: b.id, code: b.code, name: b.name, qty: 0 };
    bq.qty += l.qty;
    it.branches.set(b.id, bq);
    if (l.note) it.notes.push(`${b.code || b.name}: ${l.note}`);
    g.items.set(ik, it);
    groups.set(sk, g);
  }
  return [...groups.values()]
    .map(({ names, ...g }) => ({
      ...g,
      unpriced: [...g.items.values()].filter((it) => it.prices.has(null)).length,
      items: [...g.items.values()]
        .map(({ approvers, prices, ...it }) => ({
          ...it,
          price: prices.size === 1 ? [...prices][0] : null,
          approver: approvers.size === 1 ? [...approvers][0] : '',
          mixed: approvers.size > 1,
          branches: [...it.branches.values()].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)),
        }))
        // one branch's rows together (in the branch list's order), then by product
        .sort((a, b) => a.rank - b.rank || a.buyer.localeCompare(b.buyer, 'th') || a.product.localeCompare(b.product, 'th') || a.color.localeCompare(b.color, 'th')),
    }))
    .sort((a, b) => (!a.supplier ? 1 : !b.supplier ? -1 : a.supplier.localeCompare(b.supplier, 'th')));
}

/** 4590 -> "4,590", 12.5 -> "12.50" ('' for no price). */
export const baht = (n) => {
  if (n === null || n === undefined) return '';
  const r = Math.round(Number(n) * 100) / 100;
  return r.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 });
};

export const fullThai = (iso) => {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
};

/** One supplier's order as text for LINE: what to send, colour, how many, and who it's for. */
export function supplierText(g, date) {
  const out = [`ใบสั่งซื้อ ${g.supplier || NO_SUPPLIER}`, `วันที่ ${fullThai(date)}`, ''];
  g.items.forEach((it, i) => {
    const at = it.price !== null ? ` @ ${baht(it.price)}` : '';
    out.push(`${i + 1}. ${it.product}${it.color ? ` สี${it.color}` : ''} × ${num(it.qty)}${at}${it.buyer === OFFICE ? '' : ` (${it.buyer})`}`);
    for (const n of it.notes) out.push(`   หมายเหตุ ${n}`);
  });
  out.push('', `รวม ${num(g.items.length)} รายการ · ${num(g.qty)} ชิ้น${g.amount ? ` · ${baht(g.amount)} บาท` : ''}`);
  return out.join('\n');
}
