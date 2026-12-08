// ติดตามทวงหนี้: reading what a note says. Shared by the page and the report; plain JS so tests can import it.

/** One-tap phrases for what happens most (the buttons above the note box). */
export const CHOICES = ['เลื่อนนัดจ่าย', 'โทรไม่ติด / ไม่รับสาย', 'ทัก LINE แล้ว'];

/** The quick phrases a note contains, in button order. */
export const choicesIn = (body) => CHOICES.filter((c) => String(body).includes(c));

const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/**
 * The payment date a note mentions ("นัดจ่าย 9/12", "13/12/2569", "8.12.69"), as YYYY-MM-DD,
 * or '' if none. The last date written wins. Without a year, the date is taken near
 * `noteDate`: a month and day well before it means next year.
 */
export function appointmentIn(body, noteDate) {
  const [ny, nm, nd] = String(noteDate).split('-').map(Number);
  const base = Date.UTC(ny, nm - 1, nd);
  let found = '';
  // a lone d/m(/y): not part of a longer number such as a phone number or amount
  const re = /(?<![\d/.-])(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2,4}))?(?![\d/.-]?\d)/g;
  for (const m of String(body).matchAll(re)) {
    const d = +m[1];
    const mo = +m[2];
    let y;
    if (m[3]) {
      y = +m[3];
      if (y < 100) y += y >= 50 ? 2500 : 2000; // "69" is พ.ศ. 2569
      if (y > 2400) y -= 543;
    } else {
      y = ny;
      if (Date.UTC(y, mo - 1, d) < base - 120 * 86400000) y += 1; // "5/1" written in December
    }
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (mo < 1 || mo > 12 || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) continue;
    found = iso(y, mo, d);
  }
  return found;
}
