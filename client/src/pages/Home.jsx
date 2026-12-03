// หน้าแรก: greeting over the landscape, today's date / season / time, and the month calendar.
import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, CloudRain, Sun, Wind } from 'lucide-react';
import Landscape from '../components/Landscape.jsx';
import { MONTH_FULL, WEEKDAY_SHORT } from '../lib/thai.js';

const WEEKDAY_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

/** The clock, ticking on the minute. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      const d = new Date();
      setNow(d);
      timer = setTimeout(tick, 60_000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50);
    };
    timer = setTimeout(tick, 60_000 - (new Date().getSeconds() * 1000 + new Date().getMilliseconds()) + 50);
    const wake = () => document.visibilityState === 'visible' && setNow(new Date());
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);
  return now;
}

function greeting(h) {
  if (h >= 5 && h < 12) return 'สวัสดีตอนเช้า';
  if (h >= 12 && h < 17) return 'สวัสดีตอนบ่าย';
  if (h >= 17 && h < 21) return 'สวัสดีตอนเย็น';
  return 'สวัสดีตอนดึก';
}

/** Thailand's three seasons as the Meteorological Department counts them. */
function season(d) {
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  if (md >= 216 && md <= 515) return { name: 'ฤดูร้อน', icon: Sun };
  if (md >= 516 && md <= 1015) return { name: 'ฤดูฝน', icon: CloudRain };
  return { name: 'ฤดูหนาว', icon: Wind };
}

const pad = (n) => String(n).padStart(2, '0');
const longDate = (d) => `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;

function Hero({ now }) {
  const s = season(now);
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return (
    <section className="relative -mx-4 overflow-hidden sm:-mx-6 lg:-mx-9" aria-label="วันนี้">
      <Landscape hour={now.getHours()} className="absolute inset-0 h-full w-full" />
      <div className="relative flex min-h-[260px] flex-col gap-5 px-5 pt-7 pb-16 sm:min-h-[280px] sm:flex-row sm:items-start sm:justify-between sm:px-8 lg:px-10 lg:pt-9">
        <div className="t-stagger max-w-xl">
          <h1 className="font-stamp text-[30px] leading-tight font-bold text-balance text-cover-deep sm:text-[36px]">{greeting(now.getHours())}</h1>
          <p className="mt-1.5 text-[16px] text-on-page-mute">วัน{WEEKDAY_FULL[now.getDay()]} · ภาพรวมสมุดงานของวันนี้</p>
        </div>
        <dl className="t-stagger grid w-fit shrink-0 gap-2 rounded-[14px] border border-seam bg-leaf px-4 py-3 text-[15px] shadow-leaf">
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">วันที่</dt>
            <CalendarDays size={17} className="shrink-0 text-cover-deep" aria-hidden="true" />
            <dd className="font-semibold">{longDate(now)}</dd>
          </div>
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">ฤดู</dt>
            <s.icon size={17} className="shrink-0 text-cover-deep" aria-hidden="true" />
            <dd>{s.name}</dd>
          </div>
          <div className="flex items-center gap-2.5">
            <dt className="sr-only">เวลา</dt>
            <Clock3 size={17} className="shrink-0 text-cover-deep" aria-hidden="true" />
            <dd className="num">
              <span key={time} className="t-text-swap">
                {time}
              </span>{' '}
              น.
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

/** Weeks of the month, Sunday first; days outside the month are blank. */
function weeks(year, month) {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

function MonthCalendar({ now }) {
  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth(), dir: 0 });
  const isThisMonth = view.y === now.getFullYear() && view.m === now.getMonth();
  const step = (delta) =>
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth(), dir: delta };
    });
  const title = `${MONTH_FULL[view.m]} ${view.y + 543}`;
  const swap = view.dir > 0 ? 'cal-next' : view.dir < 0 ? 'cal-prev' : '';

  return (
    <section className="leaf p-4 sm:p-6 lg:p-7" aria-labelledby="cal-title">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id="cal-title" className="flex items-center gap-2 font-stamp text-[19px] font-bold text-cover-deep">
          <CalendarDays size={20} aria-hidden="true" />
          ปฏิทิน
        </h2>
        {!isThisMonth && (
          <button type="button" className="t-text-swap text-[14px] font-semibold text-cover-deep underline-offset-4 hover:underline" onClick={() => setView({ y: now.getFullYear(), m: now.getMonth(), dir: view.y * 12 + view.m > now.getFullYear() * 12 + now.getMonth() ? -1 : 1 })}>
            กลับไปเดือนนี้
          </button>
        )}
      </header>

      <div className="mb-3 flex items-center justify-between gap-2 rounded-[12px] bg-wash px-1.5 py-1.5">
        <button type="button" className="btn btn-ghost min-h-9 px-2 py-1" onClick={() => step(-1)} aria-label="เดือนก่อน">
          <ChevronLeft size={19} />
        </button>
        <p className="min-w-0 text-center font-stamp text-[17px] font-bold" aria-live="polite">
          <span key={title} className="t-text-swap">
            {title}
          </span>
        </p>
        <button type="button" className="btn btn-ghost min-h-9 px-2 py-1" onClick={() => step(1)} aria-label="เดือนถัดไป">
          <ChevronRight size={19} />
        </button>
      </div>

      <table className="w-full table-fixed border-separate border-spacing-y-1.5 text-center">
        <caption className="sr-only">ปฏิทินเดือน{title}</caption>
        <thead>
          <tr>
            {WEEKDAY_SHORT.map((d, i) => (
              <th key={d} scope="col" className={['pb-1.5 text-[13px] font-semibold sm:text-[14px]', i === 0 ? 'text-danger' : 'text-mute'].join(' ')}>
                <abbr title={WEEKDAY_FULL[i]} className="no-underline">
                  {d}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody key={`${view.y}-${view.m}`} className={swap}>
          {weeks(view.y, view.m).map((w, wi) => (
            <tr key={wi}>
              {w.map((day, di) => {
                const today = isThisMonth && day === now.getDate();
                return (
                  <td key={di} className="p-0">
                    {day && (
                      <span
                        aria-current={today ? 'date' : undefined}
                        className={[
                          'num mx-auto grid size-10 place-items-center rounded-full text-[16px] sm:size-12 sm:text-[17px] lg:size-14 lg:text-[18px]',
                          today ? 'bg-cover font-bold text-cover-ink shadow-[0_4px_10px_-4px_rgb(30_44_22/0.6)]' : di === 0 ? 'text-danger' : 'text-ink',
                        ].join(' ')}
                      >
                        {day}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function HomePage() {
  const now = useNow();
  return (
    <>
      <Hero now={now} />
      {/* the leaves sit up into the meadow, as on a desk by the window */}
      <div className="relative -mt-10 max-w-[924px] px-1 sm:px-2 lg:px-1">
        <MonthCalendar now={now} />
      </div>
    </>
  );
}
