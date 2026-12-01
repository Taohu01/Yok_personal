import { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTH_FULL, WEEKDAY_SHORT, autoSlash, fromISO, parseThaiDate, thaiInputDate, todayISO } from '../lib/thai.js';

/** Days shown for a month: blanks before the 1st so it lands on its weekday (Sunday first). */
function monthDays(year, month) {
  const lead = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => todayISO(new Date(year, month, i + 1)))];
}

function Calendar({ value, min, max, onPick }) {
  const start = fromISO(value || todayISO());
  const [view, setView] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const today = todayISO();
  const step = (n) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));
  return (
    <div className="w-70 p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className="rounded p-1.5 text-mute hover:bg-wash hover:text-ink" onClick={() => step(-1)} aria-label="เดือนก่อน">
          <ChevronLeft size={18} />
        </button>
        <span className="font-semibold" aria-live="polite">
          {MONTH_FULL[view.m]} <span className="num">{view.y + 543}</span>
        </span>
        <button type="button" className="rounded p-1.5 text-mute hover:bg-wash hover:text-ink" onClick={() => step(1)} aria-label="เดือนถัดไป">
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[13px]">
        {WEEKDAY_SHORT.map((w, i) => (
          <span key={w} className={['py-1 font-semibold', i === 0 ? 'text-danger' : 'text-mute'].join(' ')}>
            {w}
          </span>
        ))}
        {monthDays(view.y, view.m).map((iso, i) => {
          if (!iso) return <span key={`b${i}`} />;
          const off = (min && iso < min) || (max && iso > max);
          const picked = iso === value;
          return (
            <button
              key={iso}
              type="button"
              disabled={off}
              onClick={() => onPick(iso)}
              aria-label={thaiInputDate(iso)}
              aria-pressed={picked}
              className={[
                'num rounded-md py-1.5 text-[14px]',
                picked ? 'bg-cover font-semibold text-cover-ink' : iso === today ? 'font-semibold text-cover-deep ring-1 ring-cover-deep ring-inset' : 'hover:bg-wash',
                off ? 'cursor-not-allowed opacity-35 hover:bg-transparent' : '',
              ].join(' ')}
            >
              {Number(iso.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between border-t border-seam-soft pt-2">
        <button type="button" className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]" onClick={() => onPick(todayISO())} disabled={(min && today < min) || (max && today > max)}>
          วันนี้
        </button>
        {value && (
          <button type="button" className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]" onClick={() => onPick('')}>
            ล้าง
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Date box in Thai: type it ("1/12/69", "1 ธ.ค. 2569", …) or pick it from a Thai calendar (พ.ศ.).
 * value / onChange use ISO "YYYY-MM-DD" ('' when empty), like <input type="date">.
 */
export function ThaiDateInput({ value, onChange, label, min, max, placeholder = 'วว/ดด/ปปปป' }) {
  const [text, setText] = useState(thaiInputDate(value));
  const [bad, setBad] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef();
  const popId = useId();

  // follow changes made from outside (calendar, วันนี้ / เมื่อวาน, ล้าง)
  useEffect(() => {
    setText(thaiInputDate(value));
    setBad(false);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  function commit() {
    const iso = parseThaiDate(text);
    if (iso === null || (iso && ((min && iso < min) || (max && iso > max)))) return setBad(true);
    setBad(false);
    if (iso === value) setText(thaiInputDate(iso));
    else onChange(iso);
  }

  return (
    <span ref={box} className="relative inline-flex" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <input
        value={text}
        onChange={(e) => (setText(autoSlash(text, e.target.value)), setBad(false))}        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit())}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={bad}
        title={bad ? 'วันที่ไม่ถูกต้อง พิมพ์แบบ 1/12/2569 หรือ 1 ธ.ค. 69' : 'พิมพ์วันที่ เช่น 1/12/2569 หรือ 1 ธ.ค. 69'}
        className={['field num w-36 py-1 pr-9 text-[14px] placeholder:font-normal', bad ? 'border-danger text-danger' : ''].join(' ')}
      />
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={`เลือก${label}จากปฏิทิน`}
        aria-expanded={open}
        aria-controls={popId}
        className="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-mute hover:bg-wash hover:text-cover-deep"
      >
        <CalendarDays size={17} />
      </button>
      {open && (
        <div id={popId} role="dialog" aria-label={label} className="absolute top-full left-0 z-30 mt-1 rounded-lg border border-seam bg-white shadow-lg">
          <Calendar
            value={value}
            min={min}
            max={max}
            onPick={(iso) => {
              onChange(iso);
              setOpen(false);
            }}
          />
        </div>
      )}
    </span>
  );
}
