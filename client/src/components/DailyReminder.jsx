import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { NotebookPen, X } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { todayISO } from '../lib/thai.js';

/** From this hour on, a day without a summary shows a banner and a red badge; earlier it stays quiet. */
export const REMIND_HOUR = 16;
/** A desktop notification once a day from this hour, if notifications are allowed. */
const NOTIFY_HOUR = 17;
const HIDE_FOR = 60 * 60000;

/** The clock, a minute at a time. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** 'none' (written, or not known yet) · 'quiet' (not written, early) · 'due' (not written, time to). */
export function useDailyReminder() {
  const { dailyStatus } = useStore();
  const now = useNow();
  const stale = dailyStatus && dailyStatus.today !== todayISO(now); // the date rolled over; the store checks again soon
  if (!dailyStatus || stale || dailyStatus.written || dailyStatus.dayOff) return { level: 'none', now };
  return { level: now.getHours() >= REMIND_HOUR ? 'due' : 'quiet', now };
}

export function DailyBanner() {
  const { level, now } = useDailyReminder();
  const { pathname } = useLocation();
  const { reloadDailyStatus } = useStore();
  const [hiddenUntil, setHiddenUntil] = useState(() => Number(localStorage.getItem('yok-daily-hidden') || 0));

  // the date may have rolled over while the tab sat open
  const today = todayISO(now);
  useEffect(() => {
    reloadDailyStatus();
  }, [today, reloadDailyStatus]);

  // desktop notification, once a day
  useEffect(() => {
    if (level !== 'due' || now.getHours() < NOTIFY_HOUR) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (localStorage.getItem('yok-daily-notified') === today) return;
    const n = new Notification('สมุดงาน · วันนี้ยังไม่ได้เขียนสรุปงาน', { body: 'เขียนสั้นๆ ว่าวันนี้ทำอะไรไปบ้าง ก่อนเลิกงาน', tag: 'yok-daily' });
    n.onclick = () => {
      window.focus();
      window.location.assign('/daily');
      n.close();
    };
    localStorage.setItem('yok-daily-notified', today);
  }, [level, now, today]);

  if (level !== 'due' || pathname === '/daily' || now.getTime() < hiddenUntil) return null;
  return (
    <div role="status" className={['rise mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[14px] border-2 border-gold-deep/50 bg-gold px-4 py-3 text-ink shadow-leaf', pathname === '/' ? 'mt-5' : ''].join(' ')}>
      <NotebookPen size={24} className="due-ring shrink-0" />
      <p className="min-w-0 flex-1">
        <span className="font-stamp text-[17px] font-bold">วันนี้ยังไม่ได้เขียนสรุปงาน</span>
        <span className="block text-[15px]">เขียนสั้นๆ ว่าวันนี้ทำอะไรไปบ้าง ก่อนเลิกงาน</span>
      </p>
      <Link to="/daily" className="btn min-h-9 bg-cover px-4 py-1 text-cover-ink hover:bg-cover-2">
        เขียนเลย
      </Link>
      <button
        type="button"
        onClick={() => {
          const until = Date.now() + HIDE_FOR;
          localStorage.setItem('yok-daily-hidden', String(until));
          setHiddenUntil(until);
        }}
        aria-label="เตือนอีกครั้งใน 1 ชั่วโมง"
        title="เตือนอีกครั้งใน 1 ชั่วโมง"
        className="grid size-9 place-items-center rounded-md hover:bg-ink/10"
      >
        <X size={20} />
      </button>
    </div>
  );
}
