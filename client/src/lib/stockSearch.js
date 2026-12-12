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

// Words in a product name that say whose it is (a supplier's own Brand column wins when it has one).
const BRAND_WORDS = {
  SAMSUNG: 'SAMSUNG', GALAXY: 'SAMSUNG',
  APPLE: 'APPLE', IPHONE: 'APPLE', IPAD: 'APPLE', MACBOOK: 'APPLE', AIRPODS: 'APPLE', IMAC: 'APPLE',
  XIAOMI: 'XIAOMI', XMI: 'XIAOMI', REDMI: 'XIAOMI', POCO: 'XIAOMI',
  OPPO: 'OPPO', RENO: 'OPPO', VIVO: 'VIVO', REALME: 'REALME', HONOR: 'HONOR', HUAWEI: 'HUAWEI',
  INFINIX: 'INFINIX', TECNO: 'TECNO', APRO: 'APRO', 'M-HORSE': 'M-HORSE', NOKIA: 'NOKIA', HMD: 'HMD',
  ALLDOCUBE: 'ALLDOCUBE', ZTE: 'ZTE', LENOVO: 'LENOVO', BEYOND: 'BEYOND', BENCO: 'BENCO', TWZ: 'TWZ',
  MOTOROLA: 'MOTOROLA', MOTO: 'MOTOROLA', ONEPLUS: 'ONEPLUS', NOTHING: 'NOTHING', GOOGLE: 'GOOGLE', PIXEL: 'GOOGLE',
};
const BRAND_ALIAS = { GALAXY: 'SAMSUNG', XMI: 'XIAOMI', REDMI: 'XIAOMI', IPHONE: 'APPLE' };

/** The brand of a stock line, in capitals ('' when the name doesn't say). */
export function brandOf(product, brand = '') {
  const own = String(brand ?? '').trim().toUpperCase();
  if (own) return BRAND_ALIAS[own] || own;
  const words = String(product ?? '').toUpperCase().split(/[^A-Z0-9-]+/).filter(Boolean);
  for (const w of words) if (BRAND_WORDS[w]) return BRAND_WORDS[w];
  const name = words.filter((w) => !/^[45]G$/.test(w)).join(' ');
  if (/^(S\d{2}|A\d{2}S?|M\d{2}|Z (FLIP|FOLD)|TAB S\d|TAB A\d)\b/.test(name)) return 'SAMSUNG';
  return '';
}

const numOr = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Every supplier's stock as one list, without whose it is: the same model and colour from several
 * suppliers becomes one line (quantities added up, the lowest price kept). Sold-out lines are left out.
 * @returns {{product, color, brand, qty, price, retail}[]}
 */
export function mergeStock(items) {
  const lines = new Map();
  const keys = itemKeys(items);
  for (const [i, it] of items.entries()) {
    if (!String(it.product ?? '').trim()) continue;
    const k = keys[i];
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
    l.color = fuller(l.color, it.color);
    l.product = shorter(l.product, it.product);
  }
  return [...lines.values()]
    .filter((l) => l.qty !== 0)
    .map((l) => ({ ...l, brand: brandOf(l.product, l.brand) }))
    .sort(
      (a, b) =>
        !a.brand - !b.brand ||
        a.brand.localeCompare(b.brand) ||
        a.product.localeCompare(b.product, 'en', { numeric: true, sensitivity: 'base' }) ||
        a.color.localeCompare(b.color),
    );
}

/**
 * Same model and colour, whoever lists it: case, spaces, dashes, "GB" and a leading brand name don't
 * count ("Samsung Galaxy A07 4+64GB w/std Black" = "Galaxy A07 4/64 BLACK").
 */
export function sameItemKey(it) {
  return `${modelKey(it.product)}|${colorOf(it)}`;
}

const MEMORY = /^\d+\/\d+(gb|tb)?$|^\d+(gb|tb)$/i;
// written after a model by some lists only: chip, battery, charger, "ADP" (with adapter), lot "V1"
const SPEC = /^(\d+(mah|w)|adp|asp|w\/std|v\d)$/i;

/**
 * The model without what only some suppliers write: brand in front, and after the memory
 * ("4/128GB") nothing counts, so "SAMSUNG A57 5G 8/128GB 1580 5000MAH 45W" = "GALAXY A57 5G 8/128"
 * and "Infinix Hot 70 4+128 w/std" = "INFINIX HOT 70 4/128GB G100U 6000MAH 45W".
 */
function modelParts(product) {
  const words = String(product ?? '')
    .replace(/\bw\/\s*std\b/gi, ' ') // "with standard accessories"
    .replace(/(\d)\s*\+\s*(\d)/g, '$1/$2') // 4+64 = 4/64
    .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2')
    .split(/\s+/)
    .filter((w) => w && !/^(samsung|galaxy|apple|xiaomi|xmi)$/i.test(w) && !SPEC.test(w));
  const mem = words.findIndex((w) => MEMORY.test(w));
  const kept = mem >= 0 ? words.slice(0, mem + 1) : words;
  // plain words left after the memory, when the colour stayed in the name ("... 45W QUIET VIOLET")
  const rest = mem >= 0 ? words.slice(mem + 1).filter((w) => /^[a-z]{3,}$/i.test(w)) : [];
  return { model: compact(kept.join(' ').replace(/(\d)\s*gb\b/gi, '$1')), rest: rest.join(' ') };
}
const modelKey = (product) => modelParts(product).model;
/** The colour to match on: its own, or what's left of the name after the memory when it has none. */
const colorOf = (it) => colorWords(String(it.color ?? '').trim() || modelParts(it.product).rest).join(' ');

// a colour written in Thai or spelt another way -> one English word
const COLOR_WORDS = {
  ดำ: 'black', สีดำ: 'black', ขาว: 'white', สีขาว: 'white', เทา: 'gray', grey: 'gray', เงิน: 'silver', ทอง: 'gold',
  น้ำเงิน: 'blue', ฟ้า: 'blue', เขียว: 'green', ม่วง: 'purple', ชมพู: 'pink', แดง: 'red', ส้ม: 'orange',
  เหลือง: 'yellow', ครีม: 'cream', น้ำตาล: 'brown', ไวโอเล็ต: 'purple', violet: 'purple', lavendar: 'lavender', colour: '', color: '', สี: '',
};

/** "Midnight-Black" -> ['black', 'midnight'], "สีดำ" -> ['black']: the colour's words, sorted. */
export function colorWords(color) {
  return [...new Set(
    low(color)
      .split(/[^a-z0-9฀-๿]+/)
      .map((w) => (w in COLOR_WORDS ? COLOR_WORDS[w] : w.startsWith('สี') && COLOR_WORDS[w.slice(2)] ? COLOR_WORDS[w.slice(2)] : w))
      .filter(Boolean),
  )].sort();
}

/**
 * The matching key of each item, in order. Same as sameItemKey, plus: within one model, a colour
 * written shorter by one supplier ("Violet") joins a longer one of another ("Light Violet") when
 * that is the only colour of the model it could be, and no supplier lists both as separate colours.
 */
export function itemKeys(items) {
  const models = new Map(); // model -> colour -> Set(supplier)
  const parts = items.map((it) => {
    const m = modelKey(it.product);
    const c = colorOf(it);
    if (!models.has(m)) models.set(m, new Map());
    const cs = models.get(m);
    if (!cs.has(c)) cs.set(c, new Set());
    cs.get(c).add(low(it.supplier));
    return [m, c];
  });
  const alias = new Map(); // `${model}|${colour}` -> the colour it joins
  for (const [m, cs] of models) {
    const colours = [...cs.keys()].filter(Boolean);
    const within = (a, b) => a !== b && a.split(' ').every((w) => b.split(' ').includes(w));
    for (const a of colours) {
      const longer = colours.filter((b) => within(a, b));
      if (longer.length !== 1) continue;
      const b = longer[0];
      if (colours.some((x) => x !== b && within(x, b) && x !== a)) continue; // b could be more than one of them
      if ([...cs.get(a)].some((s) => cs.get(b).has(s))) continue; // one supplier sells both: two colours
      alias.set(`${m}|${a}`, b);
    }
  }
  return parts.map(([m, c]) => `${m}|${alias.get(`${m}|${c}`) ?? c}`);
}

/** Of two names of one model, the plain one (other lists add chip, battery, charger). */
const plainLen = (s) => String(s ?? '').replace(/\bw\/\s*std\b/gi, '').replace(/\s+/g, ' ').trim().length;
const shorter = (a, b) => (String(b ?? '').trim() && plainLen(b) < plainLen(a) ? String(b).trim() : a);

/** Of two spellings of one colour, the one that says more ("Light Violet" over "Violet"). */
const fuller = (a, b) => {
  const x = String(a ?? '').trim();
  const y = String(b ?? '').trim();
  const [nx, ny] = [colorWords(x).length, colorWords(y).length];
  if (ny !== nx) return ny > nx ? y : x;
  return !/[a-z]/i.test(x) && /[a-z]/i.test(y) ? y : x; // as many words: the English one, like the model names

};

const priceOf = (o) =>(o.price ?? o.retail ?? null);

/**
 * Each model and colour with every supplier's offer, cheapest first (an offer with no price last).
 * `best` is the cheapest supplier that still has it; `spread` the gap to the dearest priced offer.
 * @returns {{key, product, color, offers: {id?, supplier, price, retail, qty}[], best, spread}[]}
 */
export function compareStock(items) {
  const groups = new Map();
  const keys = itemKeys(items);
  for (const [i, it] of items.entries()) {
    if (!String(it.product ?? '').trim() || !it.supplier) continue;
    const key = keys[i];
    const g = groups.get(key) || { key, product: String(it.product).trim(), color: String(it.color ?? '').trim(), offers: [] };
    const price = numOr(it.price);
    const retail = numOr(it.retail);
    const qty = numOr(it.qty);
    // one supplier listing the same thing twice: keep its cheaper line
    const had = g.offers.find((o) => o.supplier.toLowerCase() === String(it.supplier).toLowerCase());
    const offer = { id: it.id, supplier: it.supplier, color: String(it.color ?? '').trim(), price, retail, qty };
    g.color = fuller(g.color, it.color);
    g.product = shorter(g.product, it.product);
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

/**
 * Every supplier's line for this model (and colour, when given), cheapest first, one per supplier:
 * what to offer in the supplier box once a product is typed.
 * @returns {{supplier, price, qty, best?: boolean}[]}
 */
export function offersFor(items, product, color = '') {
  if (!String(product ?? '').trim()) return [];
  const q = { product, color, supplier: '\u0000' };
  const keys = itemKeys([...items, q]);
  const mine = keys.at(-1);
  const model = mine.split('|')[0];
  const per = new Map();
  items.forEach((it, i) => {
    if (!it.supplier || (color ? keys[i] !== mine : keys[i].split('|')[0] !== model)) return;
    const p = priceOf(it);
    const had = per.get(it.supplier);
    if (!had || (p !== null && (priceOf(had) === null || p < priceOf(had)))) per.set(it.supplier, it);
  });
  const list = [...per.values()].map((it) => ({ supplier: it.supplier, price: priceOf(it), qty: it.qty ?? null }));
  list.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  const best = list.find((o) => o.price !== null && o.qty !== 0);
  if (best && list.length > 1) best.best = true;
  return list;
}
