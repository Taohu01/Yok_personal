// Finding a product while typing an order: the suppliers' stock lists first, then things ordered before.
// Plain JS so tests can import it.

const low = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const compact = (s) => low(s).replace(/[\s\-_/]+/g, '');

/**
 * Items whose name, colour, supplier or code hold every word typed, in any order. "16pro" finds
 * "16 Pro" and "a07 ดำ" works. In stock comes before sold out, a name that starts with what was
 * typed before one that only contains it.
 * @param {{product, color, supplier, code?, qty?, price?, history?}[]} items
 */
export function searchStock(items, query, limit = 10) {
  const q = low(query);
  if (q.length < 2) return [];
  const words = q.split(' ');
  const hits = [];
  for (const it of items) {
    const hay = low(`${it.product} ${it.color} ${it.supplier} ${it.code || ''}`);
    const flat = compact(hay);
    if (!words.every((w) => hay.includes(w) || flat.includes(compact(w)))) continue;
    const name = low(it.product);
    let score = 0;
    if (name.startsWith(q) || compact(name).startsWith(compact(q))) score += 4;
    for (const w of words) if (new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(hay)) score += 1;
    if (it.history) score -= 1;
    if (it.qty === 0) score -= 6;
    else if (it.qty > 0) score += 2;
    hits.push({ it, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || a.it.product.localeCompare(b.it.product) || String(a.it.color).localeCompare(String(b.it.color)))
    .slice(0, limit)
    .map((h) => h.it);
}

/** Stock items plus past orders that aren't in any stock list, as one list to search. */
export function pickList(stock, history) {
  const seen = new Set(stock.map((s) => low(s.product)));
  const past = history.filter((h) => !seen.has(low(h.product))).map((h) => ({ product: h.product, color: '', supplier: h.supplier, history: true }));
  return [...stock, ...past];
}

const numOr = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Every supplier's stock as one list, without whose it is: the same model and colour from several
 * suppliers becomes one line (quantities added up, the lowest price kept). Sold-out lines are left out.
 * @returns {{product, color, brand, qty, price, retail}[]}
 */
export function mergeStock(items) {
  const lines = new Map();
  for (const it of items) {
    if (!String(it.product ?? '').trim()) continue;
    const k = sameItemKey(it);
    const qty = numOr(it.qty);
    const price = numOr(it.price);
    const retail = numOr(it.retail);
    const l = lines.get(k);
    if (!l) {
      lines.set(k, { product: String(it.product).trim(), color: String(it.color ?? '').trim(), brand: it.brand || '', qty, price, retail });
      continue;
    }
    if (qty !== null) l.qty = (l.qty ?? 0) + qty;
    if (price !== null && (l.price === null || price < l.price)) l.price = price;
    if (retail !== null && (l.retail === null || retail < l.retail)) l.retail = retail;
    if (!l.brand && it.brand) l.brand = it.brand;
  }
  return [...lines.values()]
    .filter((l) => l.qty !== 0)
    .sort((a, b) => a.product.localeCompare(b.product, 'en', { numeric: true, sensitivity: 'base' }) || a.color.localeCompare(b.color));
}

/**
 * Same model and colour, whoever lists it: case, spaces, dashes, "GB" and a leading brand name don't
 * count ("Samsung Galaxy A07 4+64GB w/std Black" = "Galaxy A07 4/64 BLACK").
 */
export function sameItemKey(it) {
  const name = compact(
    String(it.product ?? '')
      .replace(/\bw\/\s*std\b/gi, ' ') // "with standard accessories", some lists add it
      .replace(/\b(samsung|galaxy|apple|xiaomi|xmi)\b/gi, ' ')
      .replace(/(\d)\s*\+\s*(\d)/g, '$1/$2') // 4+64 = 4/64
      .replace(/(\d)\s*gb\b/gi, '$1'),
  );
  return `${name}|${compact(it.color)}`;
}

const priceOf = (o) => (o.price ?? o.retail ?? null);

/**
 * Each model and colour with every supplier's offer, cheapest first (an offer with no price last).
 * `best` is the cheapest supplier that still has it; `spread` the gap to the dearest priced offer.
 * @returns {{key, product, color, offers: {id?, supplier, price, retail, qty}[], best, spread}[]}
 */
export function compareStock(items) {
  const groups = new Map();
  for (const it of items) {
    if (!String(it.product ?? '').trim() || !it.supplier) continue;
    const key = sameItemKey(it);
    const g = groups.get(key) || { key, product: String(it.product).trim(), color: String(it.color ?? '').trim(), offers: [] };
    const price = numOr(it.price);
    const retail = numOr(it.retail);
    const qty = numOr(it.qty);
    // one supplier listing the same thing twice: keep its cheaper line
    const had = g.offers.find((o) => o.supplier.toLowerCase() === String(it.supplier).toLowerCase());
    const offer = { id: it.id, supplier: it.supplier, price, retail, qty };
    if (!had) g.offers.push(offer);
    else if (priceOf(offer) !== null && (priceOf(had) === null || priceOf(offer) < priceOf(had))) Object.assign(had, offer);
    groups.set(key, g);
  }
  const out = [];
  for (const g of groups.values()) {
    g.offers.sort((a, b) => (priceOf(a) ?? Infinity) - (priceOf(b) ?? Infinity));
    const priced = g.offers.filter((o) => priceOf(o) !== null && o.qty !== 0);
    g.best = priced.length ? priced[0].supplier : '';
    g.spread = priced.length > 1 ? priceOf(priced[priced.length - 1]) - priceOf(priced[0]) : 0;
    out.push(g);
  }
  return out.sort((a, b) => a.product.localeCompare(b.product, 'en', { numeric: true, sensitivity: 'base' }) || a.color.localeCompare(b.color));
}

/** Ids of the cheapest offer of each model and colour that more than one supplier has. */
export function cheapestIds(items) {
  const ids = new Set();
  for (const g of compareStock(items)) {
    if (g.offers.length < 2 || !g.best) continue;
    const o = g.offers.find((x) => x.supplier === g.best);
    if (o?.id !== undefined) ids.add(o.id);
  }
  return ids;
}
