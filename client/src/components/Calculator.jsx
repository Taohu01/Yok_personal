// เครื่องคิดเลข in a window of its own that stays above every tab and program
// (Document Picture-in-Picture, Edge/Chrome 116+). Where that is missing it opens a plain popup.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Calculator as CalcIcon, Check, Copy, Delete, History, Percent, X } from 'lucide-react';
import { evaluate, formatNumber, press, prettyExpr } from '../lib/calc.js';

const SAVE = 'yok.calc';
const MAX_TAPE = 30;

const load = () => {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE) || 'null');
    return { expr: String(v?.expr || ''), fresh: Boolean(v?.fresh), tape: Array.isArray(v?.tape) ? v.tape.slice(0, MAX_TAPE) : [] };
  } catch {
    return { expr: '', fresh: false, tape: [] };
  }
};

// typing on the keyboard: what each key means on the pad
const KEYMAP = { '+': '+', '-': '−', '*': '×', x: '×', X: '×', '/': '÷', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'C', '%': '%', '.': '.', ',': '.' };

const PAD = [
  ['C', '⌫', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['00', '0', '.', '='],
];

function Key({ k, onPress, lit }) {
  const kind = k === '=' ? 'eq' : ['+', '−', '×', '÷', '%'].includes(k) ? 'op' : k === 'C' || k === '⌫' ? 'fn' : 'num';
  return (
    <button
      type="button"
      onClick={() => onPress(k)}
      aria-label={{ '⌫': 'ลบตัวสุดท้าย', C: 'ล้าง', '÷': 'หาร', '×': 'คูณ', '−': 'ลบ', '+': 'บวก', '=': 'เท่ากับ' }[k] || k}
      className={[
        'calc-key num grid place-items-center rounded-[10px] border text-[22px] font-semibold select-none',
        kind === 'num' && 'border-seam bg-paper text-ink hover:bg-wash',
        kind === 'op' && 'border-sage/40 bg-sage-soft text-cover-deep hover:bg-[#d3dcbc]',
        kind === 'fn' && (k === 'C' ? 'border-seam bg-leaf text-danger hover:bg-danger-soft' : 'border-seam bg-leaf text-mute hover:bg-wash'),
        kind === 'eq' && 'border-cover-3 bg-cover text-cover-ink hover:bg-cover-2',
        lit && 'calc-key-lit',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {k === '⌫' ? <Delete size={22} aria-hidden="true" /> : k}
    </button>
  );
}

const toNum = (t) => {
  const v = Number(String(t).replace(/[,\s]/g, ''));
  return String(t).trim() && Number.isFinite(v) ? v : null;
};
const tidy = (v) => Number(v.toPrecision(15)) + 0;

/** หา %: what a percent of an amount is, and the amount with it added or taken off. */
function PercentPanel({ start, onUse, win }) {
  const [pct, setPct] = useState('');
  const [amount, setAmount] = useState(start ? formatNumber(start) : '');
  const [copied, setCopied] = useState('');
  const first = useRef(null);
  useEffect(() => first.current?.focus(), []);

  const p = toNum(pct);
  const a = toNum(amount);
  const part = p !== null && a !== null ? tidy((a * p) / 100) : null;
  const lines = part === null ? [] : [
    { key: 'part', label: `${formatNumber(p)}% ของ ${formatNumber(a)}`, value: part, main: true },
    { key: 'plus', label: `บวกเพิ่ม ${formatNumber(p)}%`, value: tidy(a + part) },
    { key: 'minus', label: `หักออก ${formatNumber(p)}%`, value: tidy(a - part) },
  ];

  const copy = async (l) => {
    try {
      await win.navigator.clipboard.writeText(String(l.value));
      setCopied(l.key);
      setTimeout(() => setCopied(''), 1200);
    } catch {
      /* the window lost focus */
    }
  };
  const field = 'num w-full rounded-md border border-seam bg-paper px-2.5 py-1.5 text-right text-[20px] font-semibold text-ink outline-none focus:border-cover-deep focus:ring-3 focus:ring-cover-deep/20';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 rounded-[12px] border border-seam bg-leaf p-3">
      <div className="grid grid-cols-[1fr_auto_1.6fr] items-center gap-2">
        <label className="sr-only" htmlFor="calc-pct">เปอร์เซ็นต์</label>
        <div className="relative">
          <input id="calc-pct" ref={first} inputMode="decimal" autoComplete="off" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="30" className={`${field} pr-6`} />
          <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[15px] font-semibold text-mute">%</span>
        </div>
        <span className="text-[15px] font-semibold text-mute">ของ</span>
        <label className="sr-only" htmlFor="calc-amount">จำนวน</label>
        <input id="calc-amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="15,000" className={field} />
      </div>

      {lines.length === 0 ? (
        <p className="m-auto px-2 text-center text-[14px] text-mute">ใส่เปอร์เซ็นต์และจำนวน เช่น 30 % ของ 15,000</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {lines.map((l) => (
            <li key={l.key} className={['flex items-center gap-2 rounded-[10px] border px-3 py-2', l.main ? 'border-cover/30 bg-sage-soft' : 'border-seam bg-paper'].join(' ')}>
              <button type="button" onClick={() => onUse(l)} className="min-w-0 flex-1 text-left" title="ใช้ผลนี้ต่อในเครื่องคิดเลข">
                <div className="truncate text-[13px] text-mute">{l.label}</div>
                <div className={['num truncate font-bold', l.main ? 'text-[26px] text-cover-deep' : 'text-[19px]'].join(' ')}>{formatNumber(l.value)}</div>
              </button>
              <button type="button" onClick={() => copy(l)} aria-label={`คัดลอก ${l.label}`} className="grid size-8 shrink-0 place-items-center rounded-md text-mute hover:bg-wash hover:text-cover-deep">
                {copied === l.key ? <Check size={16} className="text-ok" /> : <Copy size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-auto text-center text-[12px] text-faint">กดที่ตัวเลขเพื่อเอาไปคิดต่อ</p>
    </div>
  );
}

/** The pad itself; rendered inside the floating window's document. */
function CalcPad({ win }) {
  const [state, setState] = useState(load);
  const [lit, setLit] = useState('');
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState('pad'); // pad · tape · pct
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    localStorage.setItem(SAVE, JSON.stringify({ expr: state.expr, fresh: state.fresh, tape: state.tape }));
  }, [state]);

  const live = evaluate(state.expr);
  const value = 'value' in live ? live.value : null;

  const copy = async (v = value) => {
    if (v === null) return;
    try {
      await win.navigator.clipboard.writeText(String(v));
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* the window lost focus; nothing to do */
    }
  };

  const onPress = (k) => {
    setState((s) => {
      const n = press(s, k);
      const tape = n.done ? [{ expr: n.done.expr, value: n.done.value }, ...s.tape].slice(0, MAX_TAPE) : s.tape;
      return { expr: n.expr, fresh: n.fresh, error: n.error || '', tape };
    });
    setLit(k);
    setTimeout(() => setLit((x) => (x === k ? '' : x)), 120);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey || e.metaKey || e.target?.tagName === 'INPUT') return;
      if (e.ctrlKey) {
        if ((e.key === 'c' || e.key === 'C') && !win.getSelection()?.toString()) {
          e.preventDefault();
          const v = evaluate(stateRef.current.expr);
          if ('value' in v) copy(v.value);
        }
        return;
      }
      const k = /^\d$/.test(e.key) ? e.key : KEYMAP[e.key];
      if (!k) return;
      e.preventDefault();
      onPress(k);
    };
    win.addEventListener('keydown', onKey);
    return () => win.removeEventListener('keydown', onKey);
  }, [win]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (t) => {
    setState((s) => ({ ...s, expr: String(t.value).replace('-', '−'), fresh: true, error: '' }));
    setView('pad');
  };
  const toggle = (v) => setView((x) => (x === v ? 'pad' : v));
  const tab = (on) => ['flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-semibold', on ? 'bg-cover text-cover-ink' : 'text-mute hover:bg-wash'].join(' ');

  return (
    <div className="flex h-dvh flex-col gap-2.5 bg-page p-3 font-sans text-ink">
      <div className="relative rounded-[12px] border border-seam bg-paper px-3.5 pt-2 pb-2.5 shadow-leaf">
        <div className="flex items-center justify-between gap-2">
          <div className="flex shrink-0 gap-1">
            <button type="button" onClick={() => toggle('tape')} aria-pressed={view === 'tape'} className={tab(view === 'tape')}>
              <History size={14} aria-hidden="true" />
              ประวัติ{state.tape.length ? <span className="num">({state.tape.length})</span> : null}
            </button>
            <button type="button" onClick={() => toggle('pct')} aria-pressed={view === 'pct'} className={tab(view === 'pct')} title="หาเปอร์เซ็นต์ของจำนวน เช่น 30% ของ 15,000">
              <Percent size={14} aria-hidden="true" />
              หา %
            </button>
          </div>
          <div className="num min-h-5 truncate text-right text-[15px] text-mute" title={prettyExpr(state.expr)}>
            {state.fresh && state.tape[0] ? `${prettyExpr(state.tape[0].expr)} =` : state.expr && !state.fresh ? prettyExpr(state.expr) : ' '}
          </div>
        </div>
        <div className="mt-1 flex items-end justify-between gap-2">
          <button
            type="button"
            onClick={() => copy()}
            disabled={value === null}
            aria-label="คัดลอกผลลัพธ์"
            title="คัดลอกผลลัพธ์ (Ctrl+C)"
            className="grid size-8 shrink-0 place-items-center rounded-md text-mute hover:bg-wash hover:text-cover-deep disabled:opacity-40"
          >
            {copied ? <Check size={17} className="text-ok" /> : <Copy size={17} />}
          </button>
          <output aria-live="polite" className={['num min-w-0 truncate text-right leading-tight font-bold', state.error ? 'text-[18px] text-danger' : 'text-[34px]'].join(' ')}>
            {state.error || (value === null ? live.error : formatNumber(value))}
          </output>
        </div>
      </div>

      {view === 'pct' ? (
        <PercentPanel start={value} onUse={pick} win={win} />
      ) : view === 'tape' ? (
        <div className="flex min-h-0 flex-1 flex-col rounded-[12px] border border-seam bg-leaf">
          {state.tape.length === 0 ? (
            <p className="m-auto px-4 text-center text-[14px] text-mute">ยังไม่มีประวัติ กด = แล้วจะเก็บไว้ที่นี่</p>
          ) : (
            <>
              <ul className="min-h-0 flex-1 divide-y divide-seam-soft overflow-y-auto">
                {state.tape.map((t, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => pick(t)} className="w-full px-3 py-2 text-right hover:bg-wash" title="ใช้ผลนี้ต่อ">
                      <div className="num truncate text-[13px] text-mute">{prettyExpr(t.expr)} =</div>
                      <div className="num text-[18px] font-semibold">{formatNumber(t.value)}</div>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setState((s) => ({ ...s, tape: [] }))} className="flex items-center justify-center gap-1.5 border-t border-seam-soft py-2 text-[13px] font-semibold text-danger hover:bg-danger-soft">
                <X size={14} aria-hidden="true" />
                ล้างประวัติ
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-2">
          {PAD.flat().map((k) => (
            <Key key={k} k={k} onPress={onPress} lit={lit === k} />
          ))}
        </div>
      )}
    </div>
  );
}

// the open window, shared so the rail button knows whether it is showing
let current = null;
const listeners = new Set();
const announce = () => listeners.forEach((f) => f(Boolean(current)));

/** The page's styles (Tailwind, fonts) copied into the new window, so the pad looks the same. */
function copyStyles(doc) {
  for (const sheet of document.styleSheets) {
    try {
      if (sheet.href) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        doc.head.append(link);
      } else {
        const style = doc.createElement('style');
        style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n');
        doc.head.append(style);
      }
    } catch {
      /* a sheet we may not read */
    }
  }
}

async function openCalculator() {
  if (current) {
    current.close();
    return;
  }
  const W = 300;
  const H = 470;
  let win;
  if ('documentPictureInPicture' in window) {
    win = await window.documentPictureInPicture.requestWindow({ width: W, height: H });
  } else {
    win = window.open('', 'yok-calc', `popup,width=${W},height=${H}`);
    if (!win) return;
    win.document.body.innerHTML = '';
  }
  win.document.title = 'เครื่องคิดเลข';
  win.document.documentElement.lang = 'th';
  copyStyles(win.document);
  const host = win.document.createElement('div');
  win.document.body.style.margin = '0';
  win.document.body.append(host);
  const root = createRoot(host);
  root.render(<CalcPad win={win} />);
  current = win;
  announce();
  win.addEventListener('pagehide', () => {
    root.unmount();
    if (current === win) current = null;
    announce();
  });
}

/** The rail button above สำรองข้อมูล. */
export function CalculatorButton() {
  const [open, setOpen] = useState(Boolean(current));
  useEffect(() => {
    listeners.add(setOpen);
    return () => listeners.delete(setOpen);
  }, []);
  return (
    <button
      type="button"
      onClick={() => openCalculator().catch(() => {})}
      aria-pressed={open}
      title={open ? 'ปิดเครื่องคิดเลข' : 'เปิดเครื่องคิดเลขในหน้าต่างลอย อยู่บนสุดเสมอ'}
      className={[
        'nav-pill group flex w-full items-center gap-3 rounded-[14px] border py-2.5 pr-4 pl-4 text-left font-semibold',
        open ? 'border-transparent bg-cover-ink/15 text-cover-ink' : 'border-cover-ink/20 text-cover-ink/90 hover:bg-cover-ink/10 hover:text-cover-ink',
      ].join(' ')}
    >
      <CalcIcon size={20} strokeWidth={2} className={open ? 'text-cover-ink' : 'text-cover-mute group-hover:text-cover-ink'} />
      <span className="flex-1">เครื่องคิดเลข</span>
      {open && <span className="rounded-full bg-cover-3 px-2 text-[12px] font-semibold text-cover-mute">เปิดอยู่</span>}
    </button>
  );
}
