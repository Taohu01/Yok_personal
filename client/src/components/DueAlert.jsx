import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlarmClock, BellRing, X } from 'lucide-react';
import { useStore } from '../lib/store.jsx';
import { todayISO } from '../lib/thai.js';
import { dueCards, dueDays } from '../lib/due.js';

/** Today's date that rolls over at midnight, for a tab left open overnight. */
export function useToday() {
  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    const t = setInterval(() => setToday(todayISO()), 60000);
    return () => clearInterval(t);
  }, []);
  return today;
}

/** Cards due today or overdue (not done), refreshed when the date rolls over. */
export function useDueCards() {
  const { cards } = useStore();
  const today = useToday();
  return useMemo(() => ({ today, list: dueCards(cards, today) }), [cards, today]);
}

const canNotify = typeof window !== 'undefined' && 'Notification' in window;
const store = {
  get: (k) => {
    try {
      return JSON.parse(localStorage.getItem(k) || 'null');
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};
const keyOf = (list) => list.map((c) => `${c.id}:${c.due_date}`).join(',');
const label = (c, today) => {
  const d = dueDays(c, today);
  return d === 0 ? 'วันนี้' : `เลย ${-d} วัน`;
};

/** Pops a desktop notification once a day for each card that comes due (while the app is open). */
function useDesktopNotice(list, today) {
  const [permission, setPermission] = useState(canNotify ? Notification.permission : 'denied');
  useEffect(() => {
    if (!canNotify || permission !== 'granted' || !list.length) return;
    const seen = store.get('yok-due-notified');
    const done = new Set(seen?.date === today ? seen.ids : []);
    const fresh = list.filter((c) => !done.has(c.id));
    if (!fresh.length) return;
    const late = fresh.filter((c) => c.due_date < today).length;
    const n = new Notification(`สมุดงาน · งานถึงกำหนด ${fresh.length} งาน`, {
      body: fresh.slice(0, 4).map((c) => `• ${c.title} (${label(c, today)})`).join('\n') + (fresh.length > 4 ? `\nและอีก ${fresh.length - 4} งาน` : ''),
      tag: 'yok-due',
      requireInteraction: late > 0,
    });
    n.onclick = () => {
      window.focus();
      window.location.assign('/cards?due');
      n.close();
    };
    store.set('yok-due-notified', { date: today, ids: [...done, ...fresh.map((c) => c.id)] });
  }, [list, today, permission]);
  const ask = async () => setPermission(await Notification.requestPermission());
  return { permission, ask };
}

/** The tab title counts what is due, so it shows even from another tab. */
function useTitleCount(n) {
  useEffect(() => {
    const strip = (t) => t.replace(/^\(\d+\) /, '');
    document.title = n ? `(${n}) ${strip(document.title)}` : strip(document.title);
  }, [n]);
}

/** Banner on every page while a card is due today or overdue. Hiding it lasts until tomorrow or until another card comes due. */
export function DueBanner() {
  const { today, list } = useDueCards();
  const { pathname } = useLocation();
  const { permission, ask } = useDesktopNotice(list, today);
  useTitleCount(list.length);
  const key = keyOf(list);
  const [hidden, setHidden] = useState(() => store.get('yok-due-hidden'));
  if (!list.length) return null;
  if (hidden?.date === today && hidden?.key === key) return null;

  const late = list.filter((c) => c.due_date < today).length;
  const SHOWN = 3;
  return (
    <div
      role="alert"
      className={[
        'rise relative mb-5 flex flex-wrap items-start gap-x-4 gap-y-3 rounded-[14px] border-2 px-4 py-3.5 shadow-leaf',
        late ? 'border-danger bg-danger text-white' : 'border-danger/50 bg-danger-soft text-danger',
        pathname === '/' ? 'mt-5' : '',
      ].join(' ')}
    >
      <AlarmClock size={26} className="due-ring mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-stamp text-[17px] font-bold">
          {late ? `มีงานเลยกำหนด ${late} งาน` : ''}
          {late && list.length > late ? ` · ครบกำหนดวันนี้ ${list.length - late} งาน` : ''}
          {!late ? `งานครบกำหนดวันนี้ ${list.length} งาน` : ''}
        </p>
        <ul className="mt-1 grid gap-0.5 text-[15px]">
          {list.slice(0, SHOWN).map((c) => (
            <li key={c.id} className="truncate">
              • <span className="font-semibold">{c.title}</span> <span className="opacity-80">({label(c, today)})</span>
            </li>
          ))}
          {list.length > SHOWN && <li className="opacity-80">และอีก {list.length - SHOWN} งาน</li>}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-2 self-center">
        <Link to="/cards?due" className={['btn min-h-9 px-4 py-1', late ? 'bg-white text-danger hover:bg-white/90' : 'bg-danger text-white hover:bg-danger/90'].join(' ')}>
          ดูงาน
        </Link>
        {canNotify && permission === 'default' && (
          <button type="button" onClick={ask} className={['btn min-h-9 px-3 py-1', late ? 'text-white hover:bg-white/15' : 'hover:bg-danger/10'].join(' ')}>
            <BellRing size={16} />
            เด้งเตือนบนจอ
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            const h = { date: today, key };
            store.set('yok-due-hidden', h);
            setHidden(h);
          }}
          aria-label="ซ่อนการเตือนวันนี้"
          title="ซ่อนจนถึงพรุ่งนี้ (ขึ้นใหม่ถ้ามีงานอื่นถึงกำหนดเพิ่ม)"
          className={['grid size-9 place-items-center rounded-md', late ? 'hover:bg-white/15' : 'hover:bg-danger/10'].join(' ')}
        >
          <X size={20} />
        </button>
      </div>
    </div>
  );
}
