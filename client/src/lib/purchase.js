// ใบสั่งซื้อ: adding the branches' orders up supplier by supplier. Plain JS so tests can import it.
import { MONTH_FULL, fromISO, num } from './thai.js';

export const NO_SUPPLIER = 'ไม่ระบุซัพ';
export const OFFICE = 'ออฟฟิศ';
const key = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** "สาขาที่จัดซื้อ": a franchise buys in its own name; every other branch buys through the office. */
export const buyerOf = (branch) => (branch?.kind === 'franchise' ? branch.name : OFFICE);

/**
 * The day's lines -> one group per supplier. Inside, one row per product + colour + buying branch
 * (ออฟฟิศ or a franchise), with its total, the line ids under it and the branches that asked:
 * [{ supplier, qty, items: [{ product, color, buyer, qty, ids, approver, mixed, notes, branches: [{ id, code, name, qty }] }] }].
 * Same name in another case or spacing counts as one. Lines without a supplier come last.
 */
export function bySupplier(lines, branches) {
  const byId = new Map(branches.map((b) => [b.id, b]));
  const order = new Map(branches.map((b, i) => [b.id, i]));
  const groups = new Map();
  for (const l of lines) {
    const b = byId.get(l.branch_id) || { id: l.branch_id, code: '', name: 'สาขาที่ลบไปแล้ว', kind: 'branch' };
    const buyer = buyerOf(b);
    const sk = key(l.supplier);
    const g = groups.get(sk) || { supplier: String(l.supplier ?? '').trim(), qty: 0, items: new Map() };
    const ik = [key(l.product), key(l.color), buyer].join('|');
    const it = g.items.get(ik) || { product: l.product.trim(), color: String(l.color ?? '').trim(), buyer, qty: 0, ids: [], approvers: new Set(), notes: [], branches: new Map() };
    it.qty += l.qty;
    g.qty += l.qty;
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
    .map((g) => ({
      ...g,
      items: [...g.items.values()]
        .map(({ approvers, ...it }) => ({
          ...it,
          approver: approvers.size === 1 ? [...approvers][0] : '',
          mixed: approvers.size > 1,
          branches: [...it.branches.values()].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)),
        }))
        .sort((a, b) => a.product.localeCompare(b.product, 'th') || a.color.localeCompare(b.color, 'th') || (a.buyer === OFFICE ? -1 : b.buyer === OFFICE ? 1 : a.buyer.localeCompare(b.buyer, 'th'))),
    }))
    .sort((a, b) => (!a.supplier ? 1 : !b.supplier ? -1 : a.supplier.localeCompare(b.supplier, 'th')));
}

export const fullThai = (iso) => {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
};

/** One supplier's order as text for LINE: what to send, colour, how many, and who it's for. */
export function supplierText(g, date) {
  const out = [`ใบสั่งซื้อ ${g.supplier || NO_SUPPLIER}`, `วันที่ ${fullThai(date)}`, ''];
  g.items.forEach((it, i) => {
    out.push(`${i + 1}. ${it.product}${it.color ? ` สี${it.color}` : ''} × ${num(it.qty)}${it.buyer === OFFICE ? '' : ` (${it.buyer})`}`);
    for (const n of it.notes) out.push(`   หมายเหตุ ${n}`);
  });
  out.push('', `รวม ${num(g.items.length)} รายการ · ${num(g.qty)} ชิ้น`);
  return out.join('\n');
}
