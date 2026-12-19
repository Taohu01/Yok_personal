// ติดตามทวงหนี้ · ใกล้ครบกำหนด: the reminder message pasted into LINE. Plain JS so tests can import it.
import { MONTH_FULL, fromISO, num } from './thai.js';

const baht = (n) => (n === null || n === undefined ? '—' : num(Math.round(n * 100) / 100));
const fullThai = (iso) => {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
};

/** "(อีก 3 วันจะครบกำหนด)", counted from today. */
export const daysText = (days) => (days > 0 ? `(อีก ${days} วันจะครบกำหนด)` : days === 0 ? '(ครบกำหนดวันนี้)' : `(เลยกำหนดมาแล้ว ${-days} วัน)`);

/** The reminder to paste into LINE. */
export function reminderText(r) {
  const name = r.name.replace(/^(นาย|นางสาว|นาง|น\.ส\.)\s*/, '').replace(/\s*-\s*$/, '');
  return [
    `เรียน คุณ${name}`,
    'เนื่องจากระบบแจ้งเตือนอัตโนมัติขัดข้อง จึงขอแจ้งผ่านข้อความนี้แทน',
    `แจ้งเตือนค่างวดที่ ${r.installment_no} สัญญา ${r.contract_no}`,
    `ครบกำหนดชำระวันที่ ${fullThai(r.due_date)}`,
    daysText(r.days),
    `ยอดชำระ ${baht(r.total ?? r.installment)} บาท`,
    'หากชำระแล้วขออภัยมา ณ ที่นี้ ขอบคุณที่ใช้บริการ',
  ].join('\n');
}
