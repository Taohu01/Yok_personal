// A price poster: panels of rows like "5G  A07**  6/128 ม่วง5890ดำ  5,850" under brand headings
// ("Samsung", "vivo", "Iphone 17 ศูนย์ไทย"), colours written in Thai, run together, sometimes with
// their own price in between ("ม่วง5890ดำ" = purple 5,890, black at the row's price).
// The picture is read twice, line by line: in English (model, memory, price come out right) and in
// Thai (the colours and words like หมด come out right). This puts the two readings of each row together.

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const thai = (s) => String(s ?? '').normalize('NFC').replace(/ํา/g, 'ำ').replace(/ํ\s?้า|้ํา/g, '้ำ');

// colour as the Thai reading tends to give it -> the colour
const COLOR_FORMS = [
  [/น[้ํ]*[ำา]เงินเข[้]?ม/, 'น้ำเงินเข้ม'],
  [/[นบ][้ํ]*[ำา]เงิน/, 'น้ำเงิน'],
  [/[นบ][้ํ]*[ำา]ตาล/, 'น้ำตาล'],
  [/ม่วงเข[้]?ม/, 'ม่วงเข้ม'],
  [/ค?ด[ำา]|ตำ|ต[ํ]?า/, 'ดำ'],
  [/[เแ][ขซ]ี[ยะ1]?[วว]|เขียว/, 'เขียว'],
  [/ม่วง/, 'ม่วง'],
  [/ฟ[้]?[าฬ]|ฬา|ฟฬา/, 'ฟ้า'],
  [/เงิน/, 'เงิน'],
  [/ขาว/, 'ขาว'],
  [/เทา/, 'เทา'],
  [/ทอง/, 'ทอง'],
  [/[ชซ]มพ[ูุ]?/, 'ชมพู'],
  [/ส[้ั]ม/, 'ส้ม'],
  [/แดง/, 'แดง'],
  [/[คด]รีม/, 'ครีม'],
  [/เหลือง/, 'เหลือง'],
  [/พีช/, 'พีช'],
  [/เกร/, 'เทา'],
  [/บลู/, 'น้ำเงิน'],
  [/ซิลเวอ/, 'เงิน'],
  [/ทะเลทราย/, 'ทะเลทราย'],
  [/ธรรมชาติ/, 'ธรรมชาติ'],
];

/** "ม่วง5890ดำ" -> [{colors:['ม่วง'], price:5890}, {colors:['ดำ'], price:null}] */
export function colorGroups(text) {
  const s = thai(text);
  const groups = [];
  let cur = [];
  let i = 0;
  while (i < s.length) {
    const num = s.slice(i).match(/^\d{1,3}(?:,\d{3})+|^\d{4,6}/);
    if (num) {
      if (cur.length) groups.push({ colors: cur, price: Number(num[0].replace(/,/g, '')) });
      cur = [];
      i += num[0].length;
      continue;
    }
    let hit = null;
    for (const [re, name] of COLOR_FORMS) {
      const m = s.slice(i).match(new RegExp('^(?:' + re.source + ')'));
      if (m && (!hit || m[0].length > hit[0].length)) hit = [m[0], name];
    }
    if (hit) {
      if (!cur.includes(hit[1])) cur.push(hit[1]);
      i += hit[0].length;
    } else i++;
  }
  if (cur.length) groups.push({ colors: cur, price: null });
  return groups;
}

const BRANDS = { samsung: 'Samsung', vivo: 'vivo', oppo: 'OPPO', redmi: 'Redmi', realme: 'realme', infinix: 'Infinix', tecno: 'Tecno', zte: 'ZTE', honor: 'HONOR', poco: 'POCO', beyond: 'Beyond', benco: 'Benco', lenovo: 'Lenovo', twz: 'TWZ', hmd: 'HMD', nokia: 'Nokia' };
// the model already says what it is
const SELF_NAMED = /^(i\s?phone|i\s?pad|apple|air\s?pod|pencil|tab\b|pad\b|applewatch|adapter|link|หัวชาร์จ|หูฟัง)/i;

// RAM/storage: the storage is one of the real sizes, so "3/64312937" (a price run into it) is 3/64
const ROM = '(?:1024|512|256|128|64|32|16)';
const ALONE = '(?:1024|512|256|128|64)'; // storage on its own ("iPhone 16 128"): not 16, that's a model
const MEM = String.raw`(\d{1,2}\s?\/\s?(?:${ROM}|[12]\s?TB)|${ALONE}\s?(?:GB)?(?=\D|$)|[12]\s?TB)`;

// words of model names; any other all-lowercase word is the English reading of Thai ("กล่องบุบ")
const MODEL_WORDS = new Set('pro max plus lite promax mini ultra wifi sim esim fe gen air edge note smart hot spark pop pad flip fold duo th prime neo turbo power'.split(' '));

/** "AQ7**" -> "A07", "Al7" -> "A17", "[1Phone" -> "iPhone": the usual slips of the English reading. */
export function fixModel(m, brand = '') {
  let s = norm(
    m
      .replace(/^[\s[\]|(){}]+/, '')
      .replace(/[*%¥#_@$§~=]+/g, ' ')
      .replace(/^[lI1tT]{0,2}p(?:h|n)o(?:n|m)e\s?/i, 'iPhone ')
      .replace(/^[lI1tT]{0,2}pad\s?/i, 'iPad ')
      .replace(/^[lI|]?z\s?\d?\s?(?:f|r|a|fa)\s?[il]{0,2}p\s?/i, 'Z Flip ')
      .replace(/^[lI|]?z\s?f\s?o?l?d\s?/i, 'Z Fold ')
      .replace(/^(Z Flip|Z Fold) ?(\d)(?:5[6G]?|\s5G)\b/, '$1 $2 5G') // "Z Flip 556" = Z Flip 5 5G
      .replace(/^(Z Flip|Z Fold) ?[a-z]\b/, '$1')
      .replace(/^iPhone [il](\d)/, 'iPhone 1$1') // i4promax -> 14promax
      .replace(/^iPhone 1s\b/, 'iPhone 15')
      .replace(/(\d)(plus|plis|pro\s?max|promax|pro|max)\b/gi, '$1 $2')
      .replace(/\bPlis\b/i, 'Plus')
      .replace(/\bgen\s?(?:1i|i1|ii|11)\s?/i, 'gen 11 ')
      .replace(/\bwi-?fi\s?th\b/i, 'Wi-Fi th')
      .replace(/^([sS])(\d{2})\s?(Ultra|FE|Plus)?\b/, (x, s, n, t) => `S${n}${t ? ' ' + t : ''}`)
      .replace(/\b([A-Z])O(S?)5\b/, '$105') // YOS5 -> Y05
      .replace(/(\d)id\b/, '$1d') // Y21id -> Y21d
      .replace(/\bA1(1\d)\b/, 'A$1') // A117 -> A17
      .replace(/(\d)\s?Ultr[ae]\b/gi, '$1 Ultra')
      .replace(/\bUltre\b/gi, 'Ultra')
      .replace(/\bFilp\b/gi, 'Flip')
      .replace(/\bA[lI]{2}\b/g, 'A11')
      .replace(/\b([A-Z])[OQ](\d)/g, '$10$2')
      .replace(/\b([A-Z])[lI|](\d)/g, '$11$2')
      .replace(/\b([A-Z]\d)[lI](\b|\d)/g, '$11$2')
      .replace(/([a-z])l(\d)/g, '$11$2') // Renol6 -> Reno16
      .replace(/^([A-Z])[il]{2}(d)\b/, '$111$2') // Yiid -> Y11d
      .replace(/\bAO[S8]\b/, 'A08')
      .replace(/\bA([GS])([A-Z]?)\b/g, (x, d, t) => `A${d === 'G' ? 6 : 5}${t}`) // AGT -> A6T, ASX -> A5X
      .replace(/\bA[S3](\d{2})\b/, 'A$1') // AS57 -> A57, A337 -> A37
      .replace(/\bFEX\b/i, 'FE')
      .replace(/(S\d{2})FEX?\b/i, '$1 FE'),
  );
  if (/samsung/i.test(brand)) s = s.replace(/^[8$§]?(2[3-9])\b/, 'S$1');
  s = s.replace(/(Pro)n[a-z]{3,}/, '$1'); // "A7Pronsadyu": Thai read as English, stuck on
  return norm(s.split(' ').filter((w) => !/^[a-z]{3,}$/.test(w) || MODEL_WORDS.has(w)).join(' '));
}

/**
 * @param {{eng: string, tha: string}[]} lines  each line of the picture as read in English and in Thai
 * @returns {{product, color, qty, price, retail}[]}
 */
export function rowsFromPoster(lines) {
  const rows = [];
  let brand = '';
  for (const { eng, tha } of lines) {
    const e = norm(eng);
    const t = thai(norm(tha));
    const m = e.match(new RegExp(String.raw`^[\s[\]|]*(?:([45S]G)[\s_[\]|]*)?(.+?)\s*` + MEM + String.raw`(.*)$`, 'i'));
    const last = e.match(/(\d{1,3}(?:,\d{3})+|\d{3,6})(?:\.\d+)?\s*$/);
    if (!m || (!last && !/หมด|สอบถาม|call/i.test(t + ' ' + e))) {
      // a heading: "Samsung", "vivo", "Iphone 17 ศูนย์ไทย ไม่แอค", "HMD ประกันศูนย์ ไทยเท่านั้น"
      const w = e.split(' ')[0]?.toLowerCase().replace(/[^a-z]/g, '');
      if (e && !/\d{3}/.test(e) && e.length < 40) brand = BRANDS[w] || (w ? '' : brand);
      continue;
    }
    const net = (m[1] || '').toUpperCase().replace('SG', '5G');
    let model = fixModel(m[2], brand);
    const notes = [];
    if (!/[A-Za-z]/.test(model)) continue;
    let mem = m[3].replace(/\s+/g, '').toUpperCase();
    if (/^\d+$/.test(mem)) mem += 'GB';
    // the price: the row's last number; "หมด" = sold out; "call" / "สอบถาม" = ask
    const out = /หมด/.test(t) || /\b(HUA|wun|win|uUA|vn|wa)\s*$/i.test(e);
    const ask = /สอบถาม|call|caii/i.test(t + ' ' + e);
    // "7777": a สอบถาม read as digits
    const price = out || ask || !last || /([1-9])\1\1$/.test(last[1].replace(/,/g, '')) ? null : Number(last[1].replace(/,/g, ''));
    if (price !== null && (price < 100 || price > 200000)) continue;
    // colours: the Thai reading after the memory, up to the price
    const memAt = t.search(/\d{1,2}\s?[\/|]\s?\d{2,4}|\s(?:32|64|128|256|512)\s?(?:GB|TB)?|1\s?TB/i);
    let tail = memAt >= 0 ? t.slice(memAt).replace(/^\s?[\d\/|]+\s?(?:GB|TB)?/i, '') : t;
    tail = tail.replace(/(\d{1,3}(?:,\d{3})+|\d{3,6})\s*$/, '').replace(/หมด|สอบถาม|สีสอบถาม/g, ' ');
    if (/กล่องบุบ/.test(t)) notes.push('(กล่องบุบ)');
    if (/แอค/.test(t) && !/ไม่แอค/.test(t)) notes.push('(แอค)');
    const who = brand || (/^(S\d{2}|Z (Flip|Fold))\b/.test(model) ? 'Samsung' : '');
    const named = who && !SELF_NAMED.test(model) && !model.toLowerCase().startsWith(who.toLowerCase()) ? `${who} ` : '';
    const product = norm(`${named}${model}${net === '5G' && !/\b5G\b/i.test(model) ? ' 5G' : ''} ${mem} ${notes.join(' ')}`);
    const groups = colorGroups(tail);
    const base = { product, qty: out ? 0 : null, retail: null };
    if (!groups.length) rows.push({ ...base, color: '', price });
    for (const g of groups) for (const c of g.colors) rows.push({ ...base, color: c, price: g.price ?? price });
  }
  return rows;
}
