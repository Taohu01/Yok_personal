// ปิดเคส: the customer's name and the branch that made the contract, out of the OCR text of a
// screenshot of a contract page in the POS. The labels differ between screens, so this looks for
// "ชื่อ…" / "สาขา…" labels, then for a name that starts with a title, then for a known branch name.

const THAI = '฀-๿';
// OCR slips: "ํา" for "ำ", and the title "นาง" read "นาจ" / "นาอ" ("นาอสาว…", "นาจริตนาวลี")
const tidyThai = (s) =>
  String(s)
    .replace(/[ \t]+/g, ' ')
    .replace(/ํา/g, 'ำ')
    .replace(/(^|[\s|:：,])นา[จอ](?=สาว|[ก-ฮ])/g, '$1นาง')
    .trim();

/** Whether `a` and `b` differ by at most one letter added, dropped or changed. */
function nearly(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
/** Whether `p` is in `s`, allowing one OCR slip when `p` is long enough not to match by chance. */
function containsNearly(s, p) {
  if (s.includes(p)) return true;
  if (p.length < 4) return false;
  for (let n = p.length - 1; n <= p.length + 1; n++) for (let i = 0; i + n <= s.length; i++) if (nearly(s.slice(i, i + n), p)) return true;
  return false;
}

/**
 * Letters only, for comparing branch names: no spaces, no "สาขา", no brackets, and no vowel or tone
 * marks above or below the line (OCR mixes them up: "ท่าน้ำ" is read "ทําน้า").
 */
export const plainBranch = (s) =>
  String(s)
    .replace(/\s+/g, '')
    .replace(/ส\S?าข\S?า|[()（）]/g, '')
    .replace(/ำ/g, 'า')
    .replace(/[ัิ-ฺ็-๎]/g, '')
    .toLowerCase();

const TITLE = /(นางสาว|น\.ส\.|นาง|นาย|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|Mr\.?|Mrs\.?|Ms\.?|Miss)\s*/;
// labels that may follow the value on the same line
const NEXT_LABEL = /\s+(?:เบอร์|โทร|เลขบัตร|บัตรประชาชน|เลขที่|ที่อยู่|อาชีพ|สาขา|วันที่|สถานะ|รุ่น|IMEI|ยอด|ราคา|งวด|อายุ|เพศ|อีเมล|Line|ไลน์)\S*\s*[:：]?.*$/i;
const NAME_LABEL = /(?:ชื่อ\s*-?\s*นามสกุล|ชื่อ\s*-?\s*สกุล|ชื่อลูกค้า|ชื่อผู้เช่าซื้อ|ชื่อผู้ซื้อ|ผู้เช่าซื้อ|ลูกค้า|ชื่อ)\s*[:：]?\s*(.+)/;
const BRANCH_LABEL = /(?:สาขาที่ออกสัญญา|สาขาที่ทำสัญญา|สาขาที่ขาย|สาขา)\s*[:：]\s*(.+)|(?:สาขาที่ออกสัญญา|สาขาที่ทำสัญญา|สาขาที่ขาย)\s+(.+)/;

function cleanName(v) {
  let s = tidyThai(v).replace(NEXT_LABEL, '').replace(/[|:：;,_*~"“”]+/g, ' ').trim();
  s = s.replace(/\s*\d[\d\s-]*$/, '').trim(); // a phone or id number after the name
  // first name and last name, plus the title when it stands as a word of its own
  const words = s.split(/\s+/).filter(Boolean);
  const titleAlone = new RegExp(`^${TITLE.source}$`).test(`${words[0] || ''} `);
  let n = titleAlone ? 3 : 2;
  if (/^\(.*\)$/.test(words[n - 1] || '')) n++; // a nickname in brackets: "นางสาวมารี (เทส) มีทรง"
  return words.slice(0, n).join(' ');
}

/**
 * { name, branch } from the text of one screenshot ('' when not found).
 * `branches`: names the shop knows (from ใบสั่งซื้อ and ติดตามทวงหนี้); a branch named in the text is
 * given as the shop writes it.
 */
export function closedCaseFromText(text, branches = []) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim());
  let name = '';
  let branch = '';
  for (const raw of lines) {
    const l = tidyThai(raw);
    if (!name) {
      const m = NAME_LABEL.exec(l);
      if (m && !/สาขา|ผู้ค้ำ|บุคคลอ้างอิง|อ้างอิง|พนักงาน|ผู้บันทึก/.test(l.slice(0, m.index + 12))) {
        const v = cleanName(m[1]);
        if (realName(v)) name = v;
      }
    }
    if (!branch) {
      const m = BRANCH_LABEL.exec(l);
      if (m) branch = tidyThai(m[1] || m[2]).replace(NEXT_LABEL, '').replace(/[|:：]+/g, ' ').trim();
    }
  }
  // no label: the first line that starts with a title
  if (!name) {
    for (const raw of lines) {
      const l = tidyThai(raw);
      const m = new RegExp(`(?:^|\\s)${TITLE.source}([${THAI}A-Za-z].*)`).exec(l);
      if (m) {
        name = cleanName(l.slice(m.index));
        break;
      }
    }
  }
  // the branch as the shop writes it: the longest known name found in the label's value, else anywhere
  const find = branchFinder(branches);
  branch = (branch && find(branch)) || branch || find(lines.join(' ')) || '';
  return { name, branch };
}

/**
 * s -> the longest known branch named in it (as the shop writes it), or undefined.
 * `branches`: a list of names, or lists in order of preference ([ใบสั่งซื้อ names, the rest]):
 * "ร้านตัวอย่าง สาขาเมืองใหม่" is given as the ใบสั่งซื้อ's "สาขาเมืองใหม่" when that matches too.
 */
function branchFinder(branches) {
  const tiers = (Array.isArray(branches[0]) ? branches : [branches]).map((list) =>
    [...new Set(list.map((b) => String(b).trim()).filter(Boolean))]
      .map((b) => ({ b, p: plainBranch(b) }))
      .filter((x) => x.p.length >= 2)
      .sort((a, b) => b.p.length - a.p.length),
  );
  return (s) => {
    const p = plainBranch(s);
    // exact first (every list), then with one slip
    for (const test of [(x) => p.includes(x.p), (x) => containsNearly(p, x.p)])
      for (const known of tiers) {
        const hit = known.find(test);
        if (hit) return hit.b;
      }
    return undefined;
  };
}

// a "name" that is only the next column's heading ("ชื่อลูกค้า  สาขา  สถานะ")
const HEADING_WORD = /^(?:สาขา|สถานะ|เบอร์|โทร|เลข|วันที่|ยอด|รุ่น|ราคา|งวด|ที่อยู่|ลำดับ|หมายเหตุ|IMEI)/i;
const realName = (n) => /[ก-๙A-Za-z]{2,}/.test(n) && !HEADING_WORD.test(n);

// a line about someone other than the customer
const NOT_CUSTOMER = /ผู้ค้ำ|บุคคลอ้างอิง|อ้างอิง|พนักงาน|ผู้บันทึก|ผู้อนุมัติ|ผู้ขาย/;

/**
 * Every customer in one screenshot: a list or table (one row per customer) or several contract
 * cards, each [{ name, branch }]. A name is a title + name ("นายสมมติ ทดสอบดี") or a "ชื่อ…" label.
 * Its branch: a branch on the same line, else the first one below it before the next customer.
 * One customer (or none found this way): the single-page reading.
 */
export function closedCasesFromText(text, branches = []) {
  const lines = String(text)
    .split(/\r?\n/)
    .map(tidyThai)
    .filter(Boolean);
  const find = branchFinder(branches);
  const titled = new RegExp(`(?:^|[\\s|:：,])${TITLE.source}([${THAI}A-Za-z])`);
  const branchIn = (l) => {
    const m = BRANCH_LABEL.exec(l);
    const label = m && tidyThai(m[1] || m[2]).replace(NEXT_LABEL, '').replace(/[|:：]+/g, ' ').trim();
    return find(l) || label || '';
  };

  const people = []; // { name, line, branch }
  lines.forEach((l, i) => {
    if (NOT_CUSTOMER.test(l)) return;
    let name = '';
    const lab = NAME_LABEL.exec(l);
    if (lab && !/สาขา/.test(l.slice(0, lab.index + 8))) name = cleanName(lab[1]);
    if (!realName(name)) name = '';
    if (!name) {
      const m = titled.exec(l);
      if (m) name = cleanName(l.slice(m.index).replace(/^[\s|:：,]+/, ''));
    }
    if (!realName(name)) return;
    // the branch on the row itself, not counting the name
    const rest = l.replace(name, ' ');
    people.push({ name, line: i, branch: branchIn(rest) });
  });
  if (people.length < 2) {
    const one = closedCaseFromText(text, branches);
    return one.name || one.branch ? [one] : [];
  }

  // a branch not on the name's line: the first one below it, before the next customer; none found
  // stays blank for the user to fill in (guessing the row above's branch would hide a misread)
  const out = people.map((p, k) => {
    const end = k + 1 < people.length ? people[k + 1].line : lines.length;
    let branch = p.branch;
    for (let j = p.line + 1; j < end && !branch; j++) branch = branchIn(lines[j]);
    return { name: p.name, branch };
  });
  // the same customer read twice (a name label and a title on the next line)
  return out.filter((p, i) => out.findIndex((q) => q.name === p.name) === i);
}
