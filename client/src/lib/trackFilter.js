// ติดตามสินค้า: which send-outs are in view. Shared by the page and its PDF so both show the same set.

/**
 * `from` alone = that one day, `to` stretches it to a range (every status counts when looking
 * back by date). Without dates, `show` picks by status: active (not there yet) · done · all.
 */
const dayOf = (at) => String(at || '').slice(0, 10);
const within = (day, from, to) => {
  const end = to || from;
  return !((from && day < from) || (end && day > end));
};
// a parcel number added on a later day means the box went out that day
const sentIn = (s, from, to) => within(dayOf(s.created_at), from, to) || s.parcels.some((p) => p.created_at && within(dayOf(p.created_at), from, to));

export function shipmentsInView(shipments, { from = '', to = '', show = 'active' } = {}) {
  const byDate = !!(from || to);
  return shipments.filter((s) => {
    if (byDate) return sentIn(s, from, to);
    if (show === 'active') return s.state !== 'delivered';
    if (show === 'done') return s.state === 'delivered';
    return true;
  });
}

/** The day a send-out went out: when its first parcel number was added (else when it was made). */
export const sentDay = (s) => dayOf(s.parcels.map((p) => p.created_at).filter(Boolean).sort()[0] || s.created_at);

/**
 * For the PDF: only send-outs that have parcel numbers, oldest first, branch by branch within a day.
 * Looking by date, each keeps only the parcel numbers added in those days (a box added later
 * belongs to the later day's sheet).
 */
export const withParcels = (shipments, { from = '', to = '' } = {}) =>
  shipments
    .map((s) => (from || to ? { ...s, parcels: s.parcels.filter((p) => !p.created_at || within(dayOf(p.created_at), from, to)) } : s))
    .filter((s) => s.parcels.length)
    .sort((a, b) => sentDay(a).localeCompare(sentDay(b)) || (a.customer_name || '').localeCompare(b.customer_name || '', 'th') || a.id - b.id);

/** Which courier a parcel number belongs to: Thailand Post's look like EX123456789TH, the rest are J&T. */
export const COURIERS = { jt: 'J&T Express', thaipost: 'ไปรษณีย์ไทย' };
export const courierOf = (tracking) => (/^[A-Z]{2}\d{9}TH$/i.test(String(tracking ?? '').trim()) ? 'thaipost' : 'jt');

/** The sheet's rows split by courier, each send-out keeping only that courier's numbers: [{ courier, name, rows }]. */
export function byCourier(rows) {
  return Object.entries(COURIERS)
    .map(([courier, name]) => ({ courier, name, rows: rows.map((s) => ({ ...s, parcels: s.parcels.filter((p) => courierOf(p.tracking) === courier) })).filter((s) => s.parcels.length) }))
    .filter((g) => g.rows.length);
}

/**
 * The sheet often holds several days. The day to start on: today when the sheet has it,
 * else its latest day; 'all' when every row is the same day (or none has a date).
 */
export function firstDay(rows, today) {
  const days = [...new Set(rows.map((r) => r.day || ''))];
  if (days.length < 2) return 'all';
  if (days.includes(today)) return today;
  return days.filter(Boolean).sort().at(-1) || 'all';
}
