import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { createElement, useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, NotebookPen, Boxes, ReceiptText, RefreshCw, Truck, House, HardDrive, PawPrint, NotebookText, HandCoins, ClipboardList, FolderCheck } from 'lucide-react';
import { StoreProvider, useStore } from './lib/store.jsx';
import { thaiShort, todayISO } from './lib/thai.js';
import CardsPage from './pages/Cards.jsx';
import StockPage from './pages/Stock.jsx';
import SalesPage from './pages/Sales.jsx';
import TrackingPage from './pages/Tracking.jsx';
import DailyPage from './pages/Daily.jsx';
import DebtsPage from './pages/Debts.jsx';
import ClosedCasesPage from './pages/ClosedCases.jsx';
import DebtReportPage from './pages/DebtReport.jsx';
import TrackReportPage from './pages/TrackReport.jsx';
import HomePage from './pages/Home.jsx';
import PurchasePage from './pages/Purchase.jsx';
import PurchaseReportPage from './pages/PurchaseReport.jsx';
import StockReportPage from './pages/StockReport.jsx';
import { SubtleNumber, useOpened } from './components/motion.jsx';
import DeskCat from './components/cat/DeskCat.jsx';
import { CalculatorButton } from './components/Calculator.jsx';
import { setCat, useCat } from './components/cat/settings.js';
import { DueBanner, useDueCards } from './components/DueAlert.jsx';
import { DailyBanner, useDailyReminder } from './components/DailyReminder.jsx';

/** The logo: a wooden plank sign hung on the rail. */
function WoodSign({ compact = false }) {
  return (
    <div className={['wood-sign', compact ? 'wood-sign-sm' : ''].join(' ')}>
      {/* flat planks: a wide board with a narrow one below it, a knot and two nails */}
      <svg className="wood-sign-art" aria-hidden="true" focusable="false">
        <rect width="100%" height="100%" fill="#9a6a3c" />
        {!compact && (
          <>
            {/* the seam sits below the lettering, never through it */}
            <rect y="84%" width="100%" height="16%" fill="#8e5d2f" />
            <rect y="84%" width="100%" height="1.5" fill="#6f4724" />
            <ellipse cx="17%" cy="92%" rx="5" ry="1.6" fill="#7f5129" />
            <circle cx="10" cy="10" r="2.6" fill="#5c3a1c" />
            <svg x="100%" overflow="visible">
              <circle cx="-10" cy="10" r="2.6" fill="#5c3a1c" />
            </svg>
          </>
        )}
      </svg>
      <span className="wood-sign-text">สมุดงาน</span>
    </div>
  );
}

/** `short`: the label on phones, where four full names do not fit across the screen. */
function NavItem({ to, end, icon: Icon, label, short = label, count, alert }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        [
          'nav-pill group relative flex items-center gap-3 rounded-[14px] py-2.5 pr-4 pl-4 font-semibold',
          'max-lg:shrink-0 max-lg:px-4 max-sm:gap-2 max-sm:px-3 whitespace-nowrap',
          isActive
            ? 'bg-leaf text-cover-deep shadow-[0_6px_14px_-8px_rgb(10_20_5/0.7)]'
            : 'text-cover-ink/90 hover:bg-cover-ink/10 hover:text-cover-ink',
        ].join(' ')
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={20} strokeWidth={2} className={isActive ? 'text-cover-deep' : 'text-cover-mute group-hover:text-cover-ink'} />
          <span className="flex-1">
            <span className="sm:hidden">{short}</span>
            <span className="max-sm:hidden">{label}</span>
          </span>
          {alert ? (
            <span className="nav-due num min-w-7 rounded-full bg-danger px-2 text-center text-sm font-semibold text-white" title={alert.title}>
              {alert.count}
            </span>
          ) : (
            count !== undefined &&
            count !== null && (
              <span
                className={[
                  'num min-w-7 rounded-full px-2 text-center text-sm font-semibold',
                  isActive ? 'bg-gold text-ink' : 'bg-cover-3 text-cover-mute',
                ].join(' ')}
              >
                <SubtleNumber value={count} />
              </span>
            )
          )}
        </>
      )}
    </NavLink>
  );
}

function Toast({ t }) {
  const open = useOpened();
  const Icon = t.tone === 'error' ? CircleAlert : t.tone === 'ok' ? CircleCheck : Info;
  return (
    <div
      role={t.tone === 'error' ? 'alert' : 'status'}
      className={[
        't-toast pointer-events-auto flex items-start gap-3 rounded-[14px] bg-cover px-4 py-3 text-cover-ink shadow-[0_14px_30px_-12px_rgb(20_30_12/0.6)]',
        open && !t.closing ? 'is-open' : '',
      ].join(' ')}
    >
      <Icon size={19} className={t.tone === 'error' ? 'mt-0.5 shrink-0 text-[#f5b9a8]' : 'mt-0.5 shrink-0 text-gold'} />
      <span className="text-[15px] leading-snug">{t.message}</span>
    </div>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
      {toasts.map((t) => (
        <Toast key={t.id} t={t} />
      ))}
    </div>
  );
}

/**
 * A tab left open across an update keeps running the old page. Compare the build the
 * server has with the one this tab loaded (on focus and every minute) and offer a refresh.
 */
function UpdateBanner() {
  const [stale, setStale] = useState(false);
  const loaded = useRef(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const { build } = await (await fetch('/api/version', { cache: 'no-store' })).json();
        if (!alive || !build) return;
        if (loaded.current === null) loaded.current = build;
        else if (build !== loaded.current) setStale(true);
      } catch {
        /* server restarting; try again later */
      }
    };
    check();
    const t = setInterval(check, 60000);
    const onFocus = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  if (!stale) return null;
  return (
    <div role="status" className="rise sticky top-0 z-40 mb-5 flex flex-wrap items-center gap-3 rounded-[14px] bg-gold px-4 py-2.5 text-ink shadow-leaf">
      <RefreshCw size={18} className="shrink-0" />
      <span className="flex-1 font-semibold">สมุดงานมีเวอร์ชันใหม่ หน้านี้ยังเป็นของเก่า</span>
      <button type="button" className="btn min-h-9 bg-cover px-4 py-1 text-cover-ink hover:bg-cover-2" onClick={() => window.location.reload()}>
        รีเฟรชเลย
      </button>
    </div>
  );
}

function Shell() {
  const { pathname } = useLocation();
  // on a phone the menu scrolls sideways; keep the current page's tab in view
  useEffect(() => {
    const show = () => document.querySelector('nav[aria-label="หน้าหลัก"] a[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show();
    document.fonts?.ready.then(show); // Thai web fonts widen the tabs once they load
  }, [pathname]);
  const { cards, imports, salesToday, loadError } = useStore();
  const cat = useCat();
  const doing = cards ? cards.filter((c) => c.status === 'doing').length : null;
  const latestQty = imports?.[0] ? imports[0].qty.toLocaleString('th-TH') : null;
  const due = useDueCards().list.length;
  const daily = useDailyReminder().level;

  return (
    <div className="app-shell min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="rail on-cover sticky top-0 z-30 bg-cover text-cover-ink lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="flex items-center gap-3 px-4 pt-3 pb-3 lg:flex-col lg:items-stretch lg:gap-2 lg:px-5 lg:pt-6 lg:pb-6">
          <div className="lg:hidden">
            <WoodSign compact />
          </div>
          <div className="max-lg:hidden">
            <WoodSign />
          </div>
          <div className="flex items-center gap-1.5 text-[13px] leading-tight text-cover-mute lg:justify-center">
            <span>
              {thaiShort(todayISO())} <span className="num">· v{__APP_VERSION__}</span>
            </span>
            <button
              type="button"
              onClick={() => setCat({ on: !cat.on })}
              aria-pressed={cat.on}
              aria-label="แมวบนจอ"
              title={cat.on ? 'ซ่อนแมว' : 'เรียกแมวออกมา'}
              className={['grid size-8 place-items-center rounded-full transition-colors', cat.on ? 'bg-cover-ink/15 text-cover-ink' : 'text-cover-mute hover:bg-cover-ink/10 hover:text-cover-ink'].join(' ')}
            >
              <PawPrint size={16} />
            </button>
          </div>
        </div>
        <nav aria-label="หน้าหลัก" className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] max-lg:pr-14 max-lg:[mask-image:linear-gradient(to_right,#000_72%,transparent)] lg:flex-col lg:gap-1.5 lg:overflow-visible lg:px-4 lg:pb-0">
          <NavItem to="/" end icon={House} label="หน้าแรก" short="หน้าแรก" />
          <NavItem to="/cards" icon={NotebookPen} label="การ์ดงาน" short="การ์ด" count={doing} alert={due ? { count: due, title: `งานถึงกำหนด ${due} งาน` } : null} />
          <NavItem to="/stock" icon={Boxes} label="สต๊อกสินค้า" short="สต๊อก" count={latestQty} />
          <NavItem to="/purchase" icon={ClipboardList} label="ใบสั่งซื้อ" short="สั่งซื้อ" />
          <NavItem to="/sales" icon={ReceiptText} label="สรุปยอดรายวัน" short="ยอดขาย" count={salesToday?.bills || null} />
          <NavItem to="/tracking" icon={Truck} label="ติดตามสินค้า" short="ติดตาม" />
          <NavItem to="/debts" icon={HandCoins} label="ติดตามทวงหนี้" short="ทวงหนี้" />
          <NavItem to="/closed" icon={FolderCheck} label="ปิดเคส" short="ปิดเคส" />
          <NavItem to="/daily" icon={NotebookText} label="สรุปงานรายวัน" short="สรุปงาน" alert={daily === 'due' ? { count: '!', title: 'วันนี้ยังไม่ได้เขียนสรุปงาน' } : null} />
        </nav>
        <div className="mx-4 mt-auto mb-3 hidden lg:block">
          <CalculatorButton />
        </div>
        <aside aria-label="สำรองข้อมูล" className="tip-box mx-4 mb-5 hidden lg:block">
          <div className="mb-1 flex items-center gap-2 font-stamp text-[15px] font-bold">
            <HardDrive size={16} className="text-cover-mute" />
            สำรองข้อมูล
          </div>
          <p className="text-[13px] leading-relaxed">
            ทุกอย่างบันทึกลงเครื่องนี้ในไฟล์ <span className="font-semibold">data/yok.db</span> คัดลอกไฟล์นี้เก็บไว้ก็สำรองได้
          </p>
        </aside>
      </aside>

      <main className={['min-w-0 px-4 sm:px-6 lg:px-9', cat.on ? 'pb-32' : 'pb-16', pathname === '/' ? 'pt-0' : 'pt-6 lg:pt-8'].join(' ')}>
        <UpdateBanner />
        <DueBanner />
        <DailyBanner />
        {loadError && (
          <div role="alert" className="mb-5 flex items-center gap-3 rounded-[10px] border border-danger/30 bg-danger-soft px-4 py-3 text-danger">
            <CircleAlert size={19} className="shrink-0" />
            <span>{loadError}</span>
          </div>
        )}
        {/* a new page settles in instead of snapping: masks the swap and the first data paint */}
        <div key={pathname} className="page-enter">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/cards" element={<CardsPage />} />
          <Route path="/stock" element={<StockPage />} />
          <Route path="/purchase" element={<PurchasePage />} />
          <Route path="/sales" element={<SalesPage />} />
          <Route path="/tracking" element={<TrackingPage />} />
          <Route path="/daily" element={<DailyPage />} />
          <Route path="/debts" element={<DebtsPage />} />
          <Route path="/closed" element={<ClosedCasesPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </div>
      </main>
      <DeskCat />
      <Toasts />
    </div>
  );
}

export default function App() {
  // the reports are bare sheets: no menu, so they save as a picture / PDF on their own
  const { pathname } = useLocation();
  const bare = { '/debts/report': DebtReportPage, '/tracking/report': TrackReportPage, '/purchase/report': PurchaseReportPage, '/purchase/stock-report': StockReportPage }[pathname];
  return <StoreProvider>{bare ? createElement(bare) : <Shell />}</StoreProvider>;
}
