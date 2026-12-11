// ติดตามสินค้า: which send-outs are in view. Shared by the page and its PDF so both show the same set.

/**
 * `from` alone = that one day, `to` stretches it to a range (every status counts when looking
 * back by date). Without dates, `show` picks by status: active (not there yet) · done · all.
 */
export function shipmentsInView(shipments, { from = '', to = '', show = 'active' } = {}) {
  const byDate = !!(from || to);
  return shipments.filter((s) => {
    if (byDate) {
      const day = s.created_at.slice(0, 10);
      const end = to || from;
      return !((from && day < from) || (end && day > end));
    }
    if (show === 'active') return s.state !== 'delivered';
    if (show === 'done') return s.state === 'delivered';
    return true;
  });
}

/** For the PDF: only send-outs that have parcel numbers, oldest first, branch by branch within a day. */
export const withParcels = (shipments) =>
  shipments
    .filter((s) => s.parcels.length)
    .sort((a, b) => a.created_at.slice(0, 10).localeCompare(b.created_at.slice(0, 10)) || (a.customer_name || '').localeCompare(b.customer_name || '', 'th') || a.id - b.id);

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
