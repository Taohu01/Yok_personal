// สต๊อกซัพ: a supplier's stock list (Excel sheet, or the text read out of a picture) -> one row per
// product + colour: { code, product, color, qty, price, retail }. qty / price / retail are null when
// the list doesn't say. Every supplier lays it out differently, so columns are found by their header.

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const low = (s) => norm(s).toLowerCase();

// header words -> column, best first. "name" ranks: a full description beats a cut-down search name.
const NAME = ['item description', 'description', 'ชื่อสินค้า', 'รายการสินค้า', 'ชื่อ', 'สินค้า', 'รายการ', 'รุ่น', 'model', 'product', 'search name', 'name'];
const QTY = ['available stock', 'available', 'คงเหลือ', 'จำนวนคงเหลือ', 'stock', 'จำนวน', 'qty', 'quantity', 'grand total'];
const PRICE = ['ราคาส่ง', 'wholesale', 'dealer', 'ราคาทุน', 'ทุน', 'ราคาตัวแทน'];
const RETAIL = ['ราคาปลีก', 'retail', 'srp', 'ราคาหน้าร้าน'];
const PRICE_ANY = ['ราคา', 'price'];
const CODE = ['item number', 'รหัสสินค้า', 'รหัส', 'sku', 'part number', 'item code', 'code'];
const COLOR = ['สี', 'color', 'colour'];

/** Which column a header row puts each field in, or null when it isn't a header row. */
function headerOf(row) {
  const cells = row.map(low);
  const find = (words, taken = []) => {
    for (const w of words) {
      const i = cells.findIndex((c, k) => !taken.includes(k) && (c === w || (w.length > 3 && c.includes(w))));
      if (i >= 0) return i;
    }
    return -1;
  };
  const name = find(NAME);
  if (name < 0) return null;
  const code = find(CODE, [name]);
  const qty = find(QTY, [name]);
  let price = find(PRICE, [name]);
  const retail = find(RETAIL, [name, price]);
  if (price < 0) price = find(PRICE_ANY, [name, retail]);
  const color = cells.findIndex((c, k) => k !== name && COLOR.includes(c));
  // a second, shorter name column ("Search name") helps when the description starts with specs
  const alt = cells.findIndex((c, k) => k !== name && (c === 'search name' || c === 'ชื่อย่อ'));
  const brand = cells.findIndex((c) => c === 'brand' || c === 'ยี่ห้อ');
  if (qty < 0 && price < 0 && retail < 0) return null;
  return { name, alt, brand, rank: NAME.indexOf(NAME.find((w) => cells[name] === w || cells[name].includes(w))), code: cells[code] === 'cscode' ? -1 : code, qty, price, retail, color };
}

const number = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').replace(/[,\s฿]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
};

// ---------------------------------------------------------------- colour out of the name
const COLORS = 'glacier sage black white silver gold gray grey blue green red pink purple orange yellow violet lavender graphite cream navy mint titanium bronze brown beige teal coral midnight starlight ultramarine sand olive jade aqua cyan magenta lilac champagne copper peach burgundy coffee'.split(' ');
const THAI_COLORS = ['ดำ', 'ขาว', 'เงิน', 'ทอง', 'เทา', 'น้ำเงิน', 'ฟ้า', 'เขียว', 'แดง', 'ชมพู', 'ม่วง', 'ส้ม', 'เหลือง', 'ครีม', 'น้ำตาล', 'บรอนซ์'];
// words that go in front of a colour in phone names: "MIDNIGHT BLACK", "OCEAN BLUE", "STARWISH PURPLE"
const MODIFIERS = 'star cobalt light dark deep midnight starry space rose sky ice natural desert jet sierra alpine pacific bolt pale mist cosmic phantom awesome icy ocean urban lunar ink arc helios starwish wander vast sparkling orchid palm burgundy titanium graphite aurora glacier'.split(' ');
// "4/128GB", "8+256", "128GB", "1TB": RAM/storage, after which a name only has specs and the colour
const MEMORY = /^\d+[/+]\d+(gb|tb)?$|^\d+(gb|tb)$/i;
const PLAIN = /^[A-Za-z]{2,}$/;
const SPEC_WORDS = 'adp asp lte wifi esim sim dual nfc new with and std gen'.split(' ');
// "DARK-COFFEE": the last part after a hyphen counts
const isColorWord = (w) => {
  const t = w.toLowerCase().split('-').pop();
  return COLORS.includes(t) || THAI_COLORS.includes(w);
};
/** "Light Violet", "DarkBlue", "ดำ": a short phrase that ends in a colour. */
export const isColor = (s) => {
  const t = norm(s);
  if (!t || t.length > 25) return false;
  const last = t.split(' ').pop();
  return isColorWord(last) || new RegExp(`(${COLORS.join('|')})$`, 'i').test(last) || THAI_COLORS.some((c) => t.endsWith(c));
};

/**
 * "HONOR PLAY 20A 4/128GB MIDNIGHT BLACK" -> { product: 'HONOR PLAY 20A 4/128GB', color: 'MIDNIGHT BLACK' }.
 * A long spec line ("GALAXY A07 5G 6/128, 6.7" ..., Black") keeps the part before the first comma.
 */
export function splitName(text) {
  const s0 = norm(text).replace(/[\s#*~_|]+$/, '').trim(); // OCR leaves "~~" or "|" after a name
  // "... Black w/std" / "... BLACK (ปุ่มกด)": look for the colour in front of the tail, keep the tail on the name
  const tail = s0.match(/\s+((?:w\/\s?std|\([^()]*\))(?:\s+(?:w\/\s?std|\([^()]*\)))*)$/i);
  if (tail) {
    const head = splitName(s0.slice(0, tail.index));
    if (head.color) return { product: `${head.product} ${tail[1].replace(/w\/\s?std/i, 'w/std')}`, color: head.color };
  }
  let s = s0;
  if (s.length > 50 && s.includes(',')) {
    const parts = s.split(',').map(norm).filter(Boolean);
    const last = parts.at(-1).split(/\s[-–]\s/).pop();
    return { product: parts[0], color: parts.length > 1 && isColor(last) ? last : '' };
  }
  // "Cable (20 cm) - Bolt Black"
  const dash = s.match(/^(.*\S)\s+[-–]\s+([^-–]{2,25})$/);
  if (dash && isColor(dash[2])) return { product: dash[1], color: dash[2] };
  const words = s.split(' ');
  // after the memory ("4/128GB", "8+256", "128GB") plain words are the colour's name, whatever they are:
  // "... 4/128GB G100U 6000MAH 45W SHADOW BLACK", "... 4+128 Dive Blue", "... 12/256GB 45W RED BLAZE"
  const mem = words.findLastIndex((w) => MEMORY.test(w));
  let run = words.length;
  if (mem > 0) while (run - 1 > mem && PLAIN.test(words[run - 1]) && !SPEC_WORDS.includes(words[run - 1].toLowerCase())) run--;
  if (words.length > 1 && isColorWord(words.at(-1))) {
    let k = words.length - 1;
    while (k > 1 && MODIFIERS.includes(words[k - 1].toLowerCase())) k--;
    k = Math.min(k, run);
    return { product: words.slice(0, k).join(' '), color: words.slice(k).join(' ') };
  }
  if (run < words.length && words.slice(run).some((w) => isColorWord(w))) return { product: words.slice(0, run).join(' '), color: words.slice(run).join(' ') };
  return { product: s, color: '' };
}

const skip = (name) => !name || /^(grand )?total$|^รวม|^ยอดรวม/i.test(name);

// colour codes in item numbers: "SS-GLXY-A085F(DB)4/64"
const CODE_COLORS = { BK: 'Black', WH: 'White', GY: 'Gray', SL: 'Silver', BL: 'Blue', LB: 'Light Blue', DB: 'Dark Blue', GR: 'Green', LG: 'Light Green', PK: 'Pink', LV: 'Light Violet', VL: 'Violet', GD: 'Gold', CR: 'Cream', GP: 'Graphite', NV: 'Navy', RD: 'Red', YL: 'Yellow', OR: 'Orange', MT: 'Mint' };
const hasMemory = (s) => /\d+\s*\/\s*\d+|\d+\s*(gb|tb)\b/i.test(s);

/**
 * A name cut from a long spec line can lose what tells variants apart: put back the memory
 * ("RAM 8GB, ROM 256GB" -> "8/256"), use the short name when the description opens with specs,
 * and read the colour from the item number when the text has none.
 */
function fillIn({ product, color }, full, alt, code) {
  let p = product;
  if (!/[A-Za-zก-๙]{3}/.test(p) && alt) p = splitName(alt).product;
  if (!hasMemory(p)) {
    const ram = full.match(/RAM\s*(\d+)\s*GB/i);
    const rom = full.match(/ROM\s*(\d+)\s*(GB|TB)/i);
    const fromCode = code.match(/\)\s*(\d+\/\d+)/);
    if (ram && rom) p = `${p} ${ram[1]}/${rom[1]}${rom[2].toUpperCase() === 'TB' ? 'TB' : ''}`;
    else if (fromCode) p = `${p} ${fromCode[1]}`;
  }
  let c = color;
  const cc = code.match(/\(([A-Z]{2})\)/);
  if (!c && cc && CODE_COLORS[cc[1]]) c = CODE_COLORS[cc[1]];
  return { product: p.replace(/\s*\b(\d+\/\d+)\s+\1$/, ' $1'), color: c };
}

// ---------------------------------------------------------------- Excel
/** One sheet. Same item on several rows (one per warehouse) adds up. */
export function rowsFromGrid(grid) {
  let h = null;
  let at = 0;
  for (; at < Math.min(grid.length, 20); at++) if ((h = headerOf(grid[at]))) break;
  if (!h) return { rows: [], rank: 99 };
  const out = new Map();
  for (const r of grid.slice(at + 1)) {
    const raw = norm(r[h.name]);
    if (skip(raw) || skip(norm(r[0]))) continue;
    const code = h.code >= 0 ? norm(r[h.code]).replace(/#+$/, '') : '';
    const named = fillIn(splitName(raw), raw, h.alt >= 0 ? norm(r[h.alt]) : '', code);
    const color = h.color >= 0 ? norm(r[h.color]) || named.color : named.color;
    const key = code ? `c:${code.toLowerCase()}` : `n:${low(named.product)}|${low(color)}`;
    const row = out.get(key) || { code, product: named.product, color, qty: null, price: null, retail: null, ...(h.brand >= 0 ? { brand: norm(r[h.brand]).toUpperCase() } : {}) };
    const q = h.qty >= 0 ? number(r[h.qty]) : null;
    if (q !== null) row.qty = (row.qty ?? 0) + q;
    if (h.price >= 0 && row.price === null) row.price = number(r[h.price]);
    if (h.retail >= 0 && row.retail === null) row.retail = number(r[h.retail]);
    out.set(key, row);
  }
  return { rows: [...out.values()], rank: h.rank };
}

/**
 * A whole workbook. The same list often sits twice (raw data + a pivot of it): sheets with a
 * better name column go first and an item already seen (same code) is not taken again.
 */
export function rowsFromGrids(grids) {
  const sheets = grids.map(rowsFromGrid).filter((s) => s.rows.length).sort((a, b) => a.rank - b.rank);
  const seen = new Set();
  const rows = [];
  for (const s of sheets)
    for (const r of s.rows) {
      const k = r.code ? r.code.toLowerCase() : `${low(r.product)}|${low(r.color)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      rows.push(r);
    }
  return rows;
}

// ---------------------------------------------------------------- text read from a picture
const NUM_TOKEN = /^\d[\d,.]*$/;
const priceLike = (t) => /^\d{1,3}(,\d{3})+(\.\d{1,2})?$|^\d+\.\d{2}$/.test(t);
/** "4,499" / "4499.00" / "780" / "11.311" (a misread comma) -> number. */
const priceOf = (t) => (/^\d{1,3}\.\d{3}$/.test(t) ? Number(t.replace('.', '')) : number(t));

/**
 * "17 HONOR PLAY 20A 4/128GB MIDNIGHT BLACK   5,299.00 4,663.00" -> one row. The numbers at the
 * end are the prices; with two, the bigger is retail. Two plain numbers ("1,290 780") count too,
 * a single one only when it looks like money (4,499 or 590.00): "IPHONE 15" alone is a name.
 * A whole number after prices with decimals ("... 4,663.00 12") is the quantity in stock.
 */
export function rowsFromText(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    let s = norm(line)
      .replace(/\b(\d{1,3}) (\d{3}) (\d{2})\b/g, '$1,$2.$3') // "19 999 00"
      .replace(/^\|\s*/, '')
      .replace(/\s*\|\s*(?=\d)/g, ' ') // table lines in front of numbers
      .replace(/(\d)\s*[|_]+\s*$/, '$1')
      .replace(/\s\|\s/g, ' I '); // "ALLDOCUBE | PLAY": a capital I read as a bar
    if (!/[A-Za-zก-๙]{2}/.test(s) || /^#/.test(s)) continue;
    s = s.replace(/^\d{1,4}[.)]?\s+/, '');
    const words = s.split(' ');
    const nums = [];
    while (words.length > 1 && nums.length < 3 && NUM_TOKEN.test(words.at(-1))) nums.unshift(words.pop());
    let qty = null;
    if (nums.length >= 2 && /^\d{1,5}$/.test(nums.at(-1)) && /\.\d{2}$/.test(nums.at(-2))) qty = Number(nums.pop());
    // at most two prices; anything before them is part of the name ("TABLET 10.1")
    while (nums.length > 2) words.push(nums.shift());
    if (!nums.length || (nums.length === 1 && !priceLike(nums[0]))) continue;
    const prices = nums.map(priceOf).filter((n) => n !== null);
    if (!prices.length) continue;
    // "4299.00" read without its point comes out as 429900: next to the other price it's 100× too big
    if (prices.length === 2)
      for (const i of [0, 1]) {
        const other = prices[1 - i];
        if (/^\d{3,}00$/.test(nums[i]) && prices[i] > other * 10 && prices[i] / 100 >= other * 0.5 && prices[i] / 100 <= other * 3) prices[i] /= 100;
      }
    const named = splitName(words.join(' '));
    // Thai in brackets ("(ปุ่มกด)") comes out of an English reading as noise like "(i]una)": drop
    // brackets that hold nothing recognisable, keep ones such as "(Wifi)" or "(5G)"
    const product = named.product.replace(/\s*\((?![^()]*(?:wi-?fi|lte|\dg|\d))[^()]*\)/gi, '').trim();
    const { color } = named;
    if (product.replace(/[^A-Za-zก-๙]/g, '').length < 3) continue;
    const sorted = [...prices].sort((a, b) => b - a);
    out.push({ code: '', product, color, qty, price: sorted.at(-1), retail: prices.length > 1 ? sorted[0] : null });
  }
  // a table border in front of a row can be read as "I" or "l": "IAPRO STAR" when other rows say "APRO"
  const firsts = new Set(out.map((r) => r.product.split(' ')[0].toUpperCase()));
  for (const r of out) {
    const [w, ...rest] = r.product.split(' ');
    if (/^[Il|]/.test(w) && w.length > 3 && firsts.has(w.slice(1).toUpperCase())) r.product = [w.slice(1), ...rest].join(' ');
  }
  return out;
}

// ---------------------------------------------------------------- whose list is it
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9ก-๙]/g, '');

/** A name from the list of known suppliers that `text` spells out (spaces and case don't matter). */
export function knownIn(text, known) {
  const t = squash(text);
  return [...known].sort((a, b) => squash(b).length - squash(a).length).find((k) => squash(k).length >= 3 && t.includes(squash(k))) || '';
}

/**
 * The shop name printed above a price list (a logo such as "ACMETEL"): a known supplier found in
 * the lines before the first priced row, else a Latin word there that sounds like a phone shop.
 */
export function supplierFromText(text, known = []) {
  const lines = String(text).split(/\r?\n/).map(norm).filter(Boolean);
  const first = lines.findIndex((l) => rowsFromText(l).length);
  const head = lines.slice(0, first < 0 ? 8 : Math.min(first, 8));
  const hit = knownIn(head.join(' '), known);
  if (hit) return hit;
  for (const l of head) {
    const by = l.match(/\bpower+ed\s+by\s+([A-Z][\w-]{2,})/i); // "Powered by SHOPNAME"
    if (by) return by[1];
  }
  for (const l of head) {
    if (/\b(i|smart|head|ear|micro)phones?\b/i.test(l) && !/(TELECOM|MOBILE|SHOP|STORE|MART)/i.test(l)) continue; // a model, not a shop
    const m = l.match(/\b([A-Z][A-Za-z0-9&]*(?:TELECOM|MOBILE|PHONE|SHOP|STORE|MART)[A-Za-z]*|[A-Z][A-Za-z0-9&]+\s(?:TELECOM|MOBILE|PHONE|SHOP|STORE|MART))\b/i);
    if (m) return m[1];
  }
  return '';
}

/** "distrib2.xlsx", "DISTRIB (1).xlsx", "distrib_stock_11-12.xlsx" -> a known supplier, else "DISTRIB". */
export function supplierFromFilename(filename, known = []) {
  const base = norm(String(filename).replace(/\.[^.]+$/, '').replace(/[_\-.]+/g, ' ').replace(/\(\d+\)/g, ''));
  const hit = knownIn(base, known);
  if (hit) return hit;
  const word = base.replace(/\b(stock|สต็อก|สต๊อก|copy|สำเนา)\b/gi, '').replace(/[\d\s]+$/, '').replace(/\d+/g, '').trim();
  return /^[\x20-\x7e]+$/.test(word) ? word.toUpperCase() : word;
}
