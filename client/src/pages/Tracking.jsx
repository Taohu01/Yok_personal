import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  FileDown,
  FileImage,
  FileText,
  FileUp,
  LoaderCircle,
  MousePointerClick,
  NotebookPen,
  ScanText,
  Pencil,
  ScanBarcode,
  Search,
  Trash2,
  Truck,
  Undo2,
  X,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { num, thaiShort, todayISO } from '../lib/thai.js';
import { Reveal, SkeletonLeaf } from '../components/motion.jsx';
import { PageHeader, SearchBox, Segmented, Strip } from '../components/ui.jsx';
import { ThaiDateInput } from '../components/ThaiDate.jsx';
import { shipmentsInView, withParcels } from '../lib/trackFilter.js';
import TrackScan, { isScanFile, pastedFiles } from '../components/TrackScan.jsx';

const STATE = {
  new: { label: 'ยังไม่ได้ดู', cls: 'bg-wash-deep text-mute' },
  none: { label: 'ยังไม่มีเลขพัสดุ', cls: 'bg-wash-deep text-mute' },
  moving: { label: 'กำลังส่ง', cls: 'bg-cover/10 text-cover-deep' },
  delivered: { label: 'ถึงแล้ว', cls: 'bg-ok-soft text-ok' },
  problem: { label: 'มีปัญหา', cls: 'bg-danger-soft text-danger' },
  returned: { label: 'ตีกลับ', cls: 'bg-danger-soft text-danger' },
};

const Badge = ({ state }) => {
  const s = STATE[state] || STATE.none;
  return <span className={['inline-block rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', s.cls].join(' ')}>{s.label}</span>;
};

/** "2026-11-29 14:30:00" -> "29 พ.ย. 69 · 14:30" */
const stamp = (t) => (t ? `${thaiShort(t.slice(0, 10))}${t.length > 10 ? ` · ${t.slice(11, 16)}` : ''}` : '');

// ------------------------------------------------------------------ J&T tracking page
// J&T's public page takes up to 10 numbers from ?waybillNo=a,b,c and searches them right away.
// It then shows a slide puzzle, which the person solves; the status seen there is set below by hand.
const JT_PAGE = 'https://www.jtexpress.co.th/service/track';
const JT_MAX = 10;
const jtUrl = (codes) => `${JT_PAGE}?waybillNo=${codes.slice(0, JT_MAX).map(encodeURIComponent).join(',')}`;
function chunk(list, n = JT_MAX) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

/** Opens J&T's page with the numbers filled in; more than 10 numbers become one link per 10. */
function JtLinks({ codes, label, primary }) {
  const groups = chunk([...new Set(codes)]);
  if (!groups.length) return null;
  const cls = primary ? 'btn btn-primary' : 'btn btn-outline min-h-9 py-1 text-[14px]';
  return groups.map((g, i) => (
    <a key={g[0]} href={jtUrl(g)} target="_blank" rel="noreferrer" className={cls} title={g.join(', ')}>
      <ExternalLink size={primary ? 18 : 16} />
      {label}
      {groups.length > 1 ? ` ชุด ${i + 1}` : ''} <span className="num">({g.length})</span>
    </a>
  ));
}

const PICK = ['new', 'moving', 'delivered', 'problem', 'returned'];
// a send-out with only a note: nothing to look up on J&T, so no "not looked at yet"
const NOTE_PICK = PICK.filter((k) => k !== 'new');

/** Status picker that looks like the badge. */
function StatePick({ value, onChange, label, options = PICK }) {
  const v = options.includes(value) ? value : options[0];
  const [busy, setBusy] = useState(false);
  return (
    <select
      value={v}
      aria-label={label}
      disabled={busy}
      onChange={async (e) => {
        setBusy(true);
        try {
          await onChange(e.target.value);
        } catch {
          /* toast already shown */
        } finally {
          setBusy(false);
        }
      }}
      className={['cursor-pointer rounded-full border-0 py-0.5 pr-7 pl-2.5 text-[13px] font-semibold', STATE[v].cls].join(' ')}
    >
      {options.map((k) => (
        <option key={k} value={k}>
          {STATE[k].label}
        </option>
      ))}
    </select>
  );
}

// ------------------------------------------------------------------ invoices
function Items({ items, hit }) {
  if (!items.length) return <p className="px-3 py-2 text-mute">ไม่มีรายการสินค้า</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] text-[14px]">
        <thead className="text-left text-[13px] text-mute">
          <tr>
            <th className="w-10 px-3 py-1.5 text-center font-semibold">#</th>
            <th className="px-3 py-1.5 font-semibold">รหัสสินค้า</th>
            <th className="px-3 py-1.5 font-semibold">รายการ</th>
            <th className="px-3 py-1.5 font-semibold">IMEI / Serial</th>
            <th className="w-20 px-3 py-1.5 text-right font-semibold">จำนวน</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className={['border-t border-seam-soft', hit && hit(i) ? 'bg-gold-soft' : ''].join(' ')}>
              <td className="num px-3 py-1.5 text-center text-mute">{i.line}</td>
              <td className="num px-3 py-1.5">{i.sku}</td>
              <td className="px-3 py-1.5">{i.description}</td>
              <td className="num px-3 py-1.5">{i.imei || <span className="text-faint">—</span>}</td>
              <td className="num px-3 py-1.5 text-right whitespace-nowrap">
                {num(i.qty)} <span className="text-mute">{i.unit}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InvoiceRow({ v, hit, actions, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => setOpen(defaultOpen), [defaultOpen]);
  return (
    <li className="border-t border-seam-soft first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="group flex min-w-0 items-center gap-2 text-left">
          <ChevronRight size={17} className={['shrink-0 text-mute transition-transform group-hover:text-ink', open ? 'rotate-90' : ''].join(' ')} />
          <span className="num font-semibold text-cover-deep">{v.inv_no}</span>
        </button>
        <span className="num text-sm text-mute">
          {v.inv_date ? thaiShort(v.inv_date) : 'ไม่มีวันที่'}
          {v.inv_time && ` · ${v.inv_time.slice(0, 5)}`}
        </span>
        <span className="text-sm">
          <span className="text-mute">พนักงานขาย</span> {v.salesman || '—'}
        </span>
        <span className="num text-sm">
          <span className="text-mute">อ้างอิง</span> {v.ref_no || '—'}
        </span>
        <span className="num text-sm text-mute">{num(v.qty)} ชิ้น</span>
        <span className="ml-auto flex items-center gap-1">{actions}</span>
      </div>
      {open && (
        <div className="mx-4 mb-3 rounded-lg border border-seam bg-paper">
          <Items items={v.items} hit={hit} />
        </div>
      )}
    </li>
  );
}

function ConfirmButton({ label, confirmLabel, icon: Icon, onConfirm, title }) {
  const [ask, setAsk] = useState(false);
  const t = useRef();
  useEffect(() => () => clearTimeout(t.current), []);
  return ask ? (
    <button type="button" autoFocus onBlur={() => setAsk(false)} onClick={onConfirm} className="btn min-h-8 bg-danger px-2.5 py-1 text-[13px] text-white">
      {confirmLabel}
    </button>
  ) : (
    <button
      type="button"
      title={title}
      onClick={() => {
        setAsk(true);
        clearTimeout(t.current);
        t.current = setTimeout(() => setAsk(false), 4000);
      }}
      className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]"
    >
      <Icon size={15} />
      {label}
    </button>
  );
}

// ------------------------------------------------------------------ tracking entry
function TrackingInput({ onSubmit, placeholder, compact, note, submitLabel, initial = '', onCancel }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      className={compact ? 'flex flex-wrap items-center gap-2' : 'flex w-full flex-wrap items-center gap-2 sm:w-auto'}
      onSubmit={async (e) => {
        e.preventDefault();
        if ((!value.trim() && !onCancel) || busy) return;
        setBusy(true);
        setError('');
        try {
          await onSubmit(value);
          setValue('');
        } catch (err) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
        {note ? (
          <NotebookPen size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
        ) : (
          <ScanBarcode size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
        )}
        <input
          value={value}
          onChange={(e) => (setValue(e.target.value), setError(''))}
          onKeyDown={(e) => e.key === 'Escape' && onCancel?.()}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={!!error}
          maxLength={note ? 300 : undefined}
          autoFocus={!!onCancel}
          className={['field py-1.5 pl-8 text-[14px] placeholder:font-normal', note ? '' : 'num'].join(' ')}
          disabled={busy}
        />
      </span>
      <button
        type="submit"
        className={compact ? 'btn btn-outline min-h-9 py-1 text-[14px]' : 'btn btn-primary min-h-9 py-1 text-[14px]'}
        disabled={busy || (!value.trim() && !onCancel)}
      >
        {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
        {submitLabel || (compact ? 'เพิ่ม' : 'บันทึกเลขพัสดุ')}
      </button>
      {onCancel && (
        <button type="button" className="btn btn-ghost min-h-9 px-2 py-1 text-[14px]" onClick={onCancel} disabled={busy}>
          ยกเลิก
        </button>
      )}
      {error && <p role="alert" className="basis-full text-[13px] text-danger">{error}</p>}
    </form>
  );
}

/** Next to a waiting customer: tracking numbers, or a note when the invoices went without one. */
function ShipEntry({ onShip }) {
  const [kind, setKind] = useState('tracking');
  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
      <Segmented
        label="บันทึกเป็น"
        size="sm"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'tracking', label: 'เลขพัสดุ', icon: ScanBarcode },
          { value: 'note', label: 'หมายเหตุ', icon: NotebookPen },
        ]}
      />
      {kind === 'tracking' ? (
        <TrackingInput key="tracking" placeholder="เลขพัสดุ J&T (ยิงหลายเลขได้)" onSubmit={(value) => onShip({ trackings: value })} />
      ) : (
        <TrackingInput key="note" note placeholder="เช่น ส่งเอง, สาขามารับเอง" submitLabel="บันทึกหมายเหตุ" onSubmit={(value) => onShip({ note: value })} />
      )}
    </div>
  );
}

/** A send-out's note: shown under its header, editable in place. */
function NoteLine({ note, onSave }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <TrackingInput
        compact
        note
        initial={note}
        placeholder="หมายเหตุ (เว้นว่างเพื่อลบ)"
        submitLabel="บันทึก"
        onCancel={() => setEditing(false)}
        onSubmit={async (value) => {
          await onSave(value);
          setEditing(false);
        }}
      />
    );
  return note ? (
    <p className="flex items-start gap-2 rounded-lg border border-gold/50 bg-gold-soft/40 px-3 py-2 text-[14px]">
      <NotebookPen size={16} className="mt-0.5 shrink-0 text-mute" />
      <span className="min-w-0 flex-1 wrap-break-word">
        <span className="text-mute">หมายเหตุ</span> {note}
      </span>
      <button type="button" className="rounded p-1 text-faint hover:bg-wash hover:text-ink" onClick={() => setEditing(true)} aria-label="แก้หมายเหตุ">
        <Pencil size={14} />
      </button>
    </p>
  ) : (
    <button type="button" className="btn btn-ghost min-h-8 justify-self-start px-2 py-1 text-[13px]" onClick={() => setEditing(true)}>
      <NotebookPen size={15} />
      เพิ่มหมายเหตุ
    </button>
  );
}

function ParcelLine({ p, onState, onDelete }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-seam bg-paper px-3 py-2">
      <a
        href={jtUrl([p.tracking])}
        target="_blank"
        rel="noreferrer"
        title="เปิดหน้าติดตามของ J&T (กรอกเลขไว้ให้แล้ว)"
        className="num inline-flex items-center gap-1 font-semibold tracking-wide text-cover-deep underline"
      >
        {p.tracking}
        <ExternalLink size={13} />
      </a>
      <StatePick value={p.state} onChange={onState} label={`สถานะของ ${p.tracking}`} />
      {p.checked_at && p.state !== 'new' && <span className="num text-[13px] text-mute">อัปเดต {stamp(p.checked_at)}</span>}
      <button type="button" className="ml-auto rounded p-1 text-faint hover:bg-danger-soft hover:text-danger" onClick={onDelete} aria-label={`ลบเลข ${p.tracking}`}>
        <X size={15} />
      </button>
    </li>
  );
}

// ------------------------------------------------------------------ page
export default function TrackingPage() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('active');
  // looking back: send-outs by the day they went out. `from` alone = that one day; `to` stretches it to a range
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const byDate = !!(from || to);
  const [dragging, setDragging] = useState(false);
  // scan panel: null = closed, [] = open and waiting for a picture, [files] = read these
  const [scan, setScan] = useState(null);
  const input = useRef();

  useEffect(() => {
    api.tracking().then(setData, (e) => toast(e.message, 'error'));
  }, [toast]);

  // a screenshot or cells copied from Excel, pasted anywhere on the page, open the scan
  // (the open panel handles its own pastes)
  useEffect(() => {
    if (scan) return undefined;
    const onPaste = (e) => {
      const got = pastedFiles(e);
      if (!got.length) return;
      e.preventDefault();
      setScan(got);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [scan]);

  async function importFiles(list) {
    const files = [...list].filter((f) => /\.pdf$/i.test(f.name));
    if (!files.length) return toast('ใบ Inv ต้องเป็นไฟล์ PDF', 'error');
    setBusy('upload');
    try {
      const r = await api.uploadTrackInvoices(files);
      setData(r.view);
      const parts = [];
      if (r.added.length) parts.push(`เพิ่มใบ Inv ${r.added.length} ใบ`);
      if (r.duplicates.length) parts.push(`ข้าม ${r.duplicates.length} ใบที่มีอยู่แล้ว`);
      if (r.errors.length) parts.push(`อ่านไม่ได้ ${r.errors.map((e) => e.filename).join(', ')}`);
      toast(parts.join(' · '), r.errors.length ? 'error' : 'ok');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  }

  const act = async (fn, ok) => {
    try {
      const r = await fn();
      setData(r.view || r);
      if (ok) toast(ok, 'ok');
    } catch (e) {
      toast(e.message, 'error');
      throw e;
    }
  };

  const needle = q.trim().toLowerCase();
  const itemHit = useCallback((i) => !!needle && `${i.sku} ${i.imei} ${i.description}`.toLowerCase().includes(needle), [needle]);
  const invoiceMatch = useCallback(
    (v) => !needle || `${v.inv_no} ${v.ref_no} ${v.customer_name} ${v.customer_no} ${v.salesman}`.toLowerCase().includes(needle) || v.items.some(itemHit),
    [needle, itemHit],
  );

  const pending = useMemo(() => (data?.pending || []).map((g) => ({ ...g, shown: g.invoices.filter(invoiceMatch) })).filter((g) => g.shown.length), [data, invoiceMatch]);
  const shipments = useMemo(
    () =>
      shipmentsInView(data?.shipments || [], { from, to, show }).filter(
        (s) => !needle || s.parcels.some((p) => p.tracking.toLowerCase().includes(needle)) || s.note.toLowerCase().includes(needle) || s.invoices.some(invoiceMatch),
      ),
    [data, show, needle, invoiceMatch, from, to],
  );
  // the PDF: branches with parcel numbers among the send-outs in view (the search box is not applied)
  const pdfCount = useMemo(() => withParcels(shipmentsInView(data?.shipments || [], { from, to, show }), { from, to }).length, [data, from, to, show]);
  // today's send-outs only, whatever is in view (the sheet sent to the branches each day)
  const todayCount = useMemo(() => withParcels(shipmentsInView(data?.shipments || [], { from: todayISO() }), { from: todayISO() }).length, [data]);
  async function exportSheet(fmt, day) {
    setBusy(day ? `${fmt}:today` : fmt);
    try {
      const range = day ? { from: day, to: '' } : { from, to };
      const dated = !!(range.from || range.to);
      const qs = new URLSearchParams(dated ? range : { show }).toString();
      const res = await fetch(`/api/tracking/report.${fmt}?${qs}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `ส่งออกไม่ได้ (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const name = `เลขพัสดุ-${dated ? (range.to && range.to !== range.from ? `${range.from}-ถึง-${range.to}` : range.from || `ถึง-${range.to}`) : todayISO()}.${fmt}`;
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  }
  const dateTotal = useMemo(
    () => ({
      invoices: shipments.reduce((n, s) => n + s.invoices.length, 0),
      qty: shipments.reduce((n, s) => n + s.qty, 0),
      customers: new Set(shipments.map((s) => s.customer_no || s.customer_name)).size,
    }),
    [shipments],
  );
  const dateLabel = from ? (to && to !== from ? `${thaiShort(from)} – ${thaiShort(to)}` : thaiShort(from)) : to ? `ถึง ${thaiShort(to)}` : '';
  // a new day replaces whatever was picked before, range included
  const pickDay = (iso) => (setFrom(iso), setTo(''));
  const yesterday = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return todayISO(d);
  };

  const counts = useMemo(() => {
    const s = data?.shipments || [];
    return {
      waitingInv: (data?.pending || []).reduce((n, g) => n + g.invoices.length, 0),
      waitingCust: (data?.pending || []).length,
      moving: s.filter((x) => x.state === 'moving' || x.state === 'none').length,
      delivered: s.filter((x) => x.state === 'delivered').length,
      problem: s.filter((x) => x.state === 'problem').length,
      notLooked: s.flatMap((x) => x.parcels).filter((p) => p.state === 'new' || p.state === 'none').length,
    };
  }, [data]);

  // numbers still on the way: what the J&T button opens
  const openCodes = useMemo(
    () => (data?.shipments || []).flatMap((s) => s.parcels).filter((p) => p.state !== 'delivered' && p.state !== 'returned').map((p) => p.tracking),
    [data],
  );
  const lastSet = useMemo(() => {
    const times = (data?.shipments || []).flatMap((s) => s.parcels.filter((p) => p.state !== 'new').map((p) => p.checked_at)).filter(Boolean).sort();
    return times.at(-1) || '';
  }, [data]);

  const pageDrop = {
    onDragEnter: (e) => e.dataTransfer.types.includes('Files') && setDragging(true),
    onDragOver: (e) => e.preventDefault(),
    onDrop: (e) => {
      e.preventDefault();
      setDragging(false);
      const dropped = [...e.dataTransfer.files];
      const pics = dropped.filter((f) => !/\.pdf$/i.test(f.name) && isScanFile(f));
      if (pics.length) setScan(pics);
      if (dropped.some((f) => /\.pdf$/i.test(f.name)) || !pics.length) importFiles(dropped);
    },
  };

  return (
    <div className="relative mx-auto max-w-[1400px]" {...pageDrop}>
      {dragging && (
        <div
          className="fixed inset-0 z-40 grid place-items-center bg-cover-deep/90 p-6 backdrop-blur-[2px]"
          onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
          onDragOver={(e) => e.preventDefault()}
          /* no onDrop here: the drop bubbles to the page, which handles it once */
        >
          <div className="pointer-events-none flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-gold px-12 py-10 text-center text-white">
            <FileUp size={40} className="text-gold" />
            <p className="font-stamp text-2xl font-bold">วางใบ Inv (PDF) หรือตารางเลขพัสดุ (Excel / รูป)</p>
            <p className="text-cover-mute">ใบ Inv นำเข้าเลย · ตารางเลขพัสดุจะอ่านให้ตรวจก่อนบันทึก</p>
          </div>
        </div>
      )}

      <PageHeader title="ติดตามสินค้า" stamp={thaiShort(todayISO())} sub="ใบโอนสินค้า → เลขพัสดุ J&T → สถานะการส่ง">
        <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => input.current.click()}>
          {busy === 'upload' ? <LoaderCircle size={18} className="animate-spin" /> : <FileText size={18} />}
          {busy === 'upload' ? 'กำลังอ่านใบ Inv…' : 'นำเข้าใบ Inv'}
        </button>
        <button type="button" className="btn btn-outline" disabled={!!scan} onClick={() => setScan([])} title="อ่านเลขพัสดุจากไฟล์ Excel / CSV หรือรูปตาราง (หรือกด Ctrl+V วางเซลล์ที่คัดลอกจาก Excel / ภาพหน้าจอ)">
          <ScanText size={18} />
          เพิ่มเลขพัสดุจาก Excel / รูป
        </button>
        <JtLinks codes={openCodes} label="เปิดเว็บ J&T" />
        {[
          { fmt: 'pdf', icon: FileDown, label: 'ส่งออก PDF เลขพัสดุ', what: 'PDF' },
          { fmt: 'png', icon: FileImage, label: 'ส่งออกรูปภาพ', what: 'รูปภาพ (PNG)' },
        ].map(({ fmt, icon: Icon, label, what }) => (
          <button
            key={fmt}
            type="button"
            className="btn btn-outline"
            disabled={!!busy || !pdfCount}
            onClick={() => exportSheet(fmt)}
            title={pdfCount ? `บันทึกชื่อสาขากับเลขพัสดุ ${pdfCount} รอบส่งที่กำลังดูอยู่เป็น${what}` : 'ในรายการที่ดูอยู่ยังไม่มีสาขาที่มีเลขพัสดุ'}
          >
            {busy === fmt ? <LoaderCircle size={18} className="animate-spin" /> : <Icon size={18} />}
            {label}
          </button>
        ))}
        {!(from === todayISO() && !to) && (
          <button
            type="button"
            className="btn btn-outline"
            disabled={!!busy || !todayCount}
            onClick={() => exportSheet('png', todayISO())}
            title={todayCount ? `บันทึกเฉพาะรอบส่งวันนี้ ${todayCount} สาขาเป็นรูปภาพ` : 'วันนี้ยังไม่มีรอบส่งที่มีเลขพัสดุ'}
          >
            {busy === 'png:today' ? <LoaderCircle size={18} className="animate-spin" /> : <FileImage size={18} />}
            รูปภาพเฉพาะวันนี้
          </button>
        )}
        <input ref={input} type="file" accept=".pdf" multiple className="sr-only" tabIndex={-1} onChange={(e) => (importFiles(e.target.files), (e.target.value = ''))} />
      </PageHeader>

      {scan && <TrackScan key={scan.length ? scan.map((f) => f.name + f.size).join('|') : 'empty'} files={scan} onClose={() => setScan(null)} onSaved={setData} />}

      {data && (
        <Strip
          cells={[
            { label: 'รอเลขพัสดุ', value: `${num(counts.waitingInv)} ใบ` },
            { label: 'กำลังส่ง', value: num(counts.moving), tone: 'cover' },
            { label: 'ถึงแล้ว', value: num(counts.delivered) },
            { label: 'มีปัญหา / ตีกลับ', value: num(counts.problem) },
          ]}
          verdict={
            counts.problem ? (
              <>
                <CircleAlert size={22} className="shrink-0 text-danger" />
                <span className="font-semibold text-danger">มีพัสดุมีปัญหา / ตีกลับ {counts.problem} รอบส่ง</span>
              </>
            ) : counts.notLooked ? (
              <>
                <MousePointerClick size={22} className="shrink-0 text-warn" />
                <span>
                  <span className="block font-semibold text-warn">ยังไม่ได้ดูสถานะ {num(counts.notLooked)} เลข</span>
                  <span className="text-sm text-mute">กด "เปิดเว็บ J&T" → เลื่อนจิ๊กซอว์ → กลับมาเลือกสถานะ</span>
                </span>
              </>
            ) : (
              <>
                <CircleCheck size={22} className="shrink-0 text-ok" />
                <span>
                  <span className="block font-semibold text-ok">อัปเดตสถานะครบทุกเลข</span>
                  <span className="num text-sm text-mute">{lastSet ? `ล่าสุด ${stamp(lastSet)}` : ''}</span>
                </span>
              </>
            )
          }
        />
      )}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        {!byDate && (
          <Segmented
            label="รอบส่ง"
            size="sm"
            value={show}
            onChange={setShow}
            options={[
              { value: 'active', label: 'ยังไม่ถึง', count: counts.moving + counts.problem },
              { value: 'done', label: 'ถึงแล้ว', count: counts.delivered },
              { value: 'all', label: 'ทั้งหมด' },
            ]}
          />
        )}
        <div role="group" aria-label="ค้นหาตามวันที่ส่ง" className="flex flex-wrap items-center gap-2 text-sm">
          <CalendarDays size={17} className="text-on-page-mute" />
          <span className="font-semibold text-on-page-mute">ส่งวันที่</span>
          <ThaiDateInput value={from} onChange={pickDay} label="วันที่ส่ง" />
          <span className="text-on-page-mute">ถึง</span>
          <ThaiDateInput value={to} min={from || undefined} onChange={setTo} label="วันที่สุดท้าย (ถ้าดูเป็นช่วง)" placeholder="ไม่ใส่ก็ได้" />
          <button type="button" className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]" onClick={() => pickDay(todayISO())}>
            วันนี้
          </button>
          <button type="button" className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]" onClick={() => pickDay(yesterday())}>
            เมื่อวาน
          </button>
          {byDate && (
            <button type="button" className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]" onClick={() => (setFrom(''), setTo(''))}>
              <X size={15} />
              ล้างวันที่
            </button>
          )}
        </div>
        <div className="w-full sm:ml-auto sm:w-auto">
          <SearchBox value={q} onChange={setQ} placeholder="ค้นหาสาขา Inv เลขพัสดุ IMEI" icon={Search} />
        </div>
      </div>

      <Reveal ready={!!data} skeleton={<SkeletonLeaf rows={6} />}>
        {!data ? null : !data.pending.length && !data.shipments.length ? (
        <button type="button" onClick={() => input.current.click()} className="flex w-full flex-col items-center gap-4 rounded-[10px] border-2 border-dashed border-seam bg-leaf px-6 py-14 text-center hover:border-cover-deep">
          <span className="grid size-14 place-items-center rounded-full bg-cover text-gold">
            <Truck size={26} />
          </span>
          <span>
            <span className="block font-stamp text-xl font-bold text-cover-deep">ลากใบ Inv (PDF) มาวางที่นี่</span>
            <span className="mt-1 block text-mute">ระบบอ่าน Customer No., Customer Name, พนักงานขาย, เลขอ้างอิง, Inv. No., วันที่และเวลา และสินค้าทุกชิ้นให้เอง แล้วรวมไว้ใต้ชื่อสาขา</span>
          </span>
        </button>
      ) : (
        <div className="grid gap-8">
          {/* waiting invoices have not gone out, so they stay off the "ถึงแล้ว" tab and the by-date view */}
          {!byDate && show !== 'done' && pending.length > 0 && (
            <section aria-label="รอเลขพัสดุ">
              <h2 className="mb-3 flex items-center gap-3 font-stamp text-[18px] font-bold text-cover-deep">
                รอเลขพัสดุ
                <span className="num text-sm font-normal text-on-page-mute">
                  {num(counts.waitingCust)} สาขา · {num(counts.waitingInv)} ใบ
                </span>
              </h2>
              <p className="-mt-1 mb-3 text-sm text-on-page-mute">ใบที่ไม่มีเลขพัสดุ เช่น ส่งเองหรือสาขามารับเอง ให้เลือก "หมายเหตุ" แล้วพิมพ์ข้อความแทน</p>
              <div className="grid gap-4">
                {pending.map((g) => (
                  <article key={g.key} className="leaf overflow-hidden">
                    <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-seam-soft bg-gold-soft/40 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[18px] leading-tight font-bold">{g.customer_name || 'ไม่ระบุสาขา'}</h3>
                        <span className="num text-sm text-mute">
                          {g.customer_no && <span className="mr-2 rounded bg-paper px-1.5 font-semibold text-cover-deep">{g.customer_no}</span>}
                          {num(g.invoices.length)} ใบ · {num(g.qty)} ชิ้น
                        </span>
                      </div>
                      <ShipEntry
                        onShip={(body) =>
                          act(
                            () => api.ship({ customer_no: g.customer_no, customer_name: g.customer_name, ...body }),
                            `บันทึก${body.note ? 'หมายเหตุ' : 'เลขพัสดุ'}ของ ${g.customer_name} แล้ว ${g.invoices.length} ใบ`,
                          )
                        }
                      />
                    </header>
                    {/* the same branch already has a send-out on the way (maybe under its other customer number): these may have gone in it */}
                    {(data.shipments || [])
                      .filter((s) => s.branch_key === g.key && s.state !== 'delivered')
                      .slice(0, 2)
                      .map((s) => (
                        <div key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-seam-soft bg-sage-soft/40 px-4 py-2 text-sm">
                          <span className="min-w-0 flex-1">
                            สาขานี้มีรอบส่งที่กำลังส่งอยู่
                            <span className="num text-mute">
                              {' '}
                              ({s.customer_no ? `${s.customer_no} · ` : ''}ส่งเมื่อ {stamp(s.created_at)} · {num(s.parcels.length)} กล่อง)
                            </span>{' '}
                            ถ้าใบเหล่านี้ไปกล่องเดียวกัน รวมเข้าไปได้เลย
                          </span>
                          <button
                            type="button"
                            className="btn btn-outline min-h-8 py-1"
                            onClick={() => act(() => api.addInvoicesToShipment(s.id, g.invoices.map((v) => v.id)), `รวม ${g.invoices.length} ใบเข้ารอบส่งของ ${s.customer_name} แล้ว`).catch(() => {})}
                          >
                            รวมเข้ารอบส่งนี้
                          </button>
                        </div>
                      ))}
                    <ul>
                      {g.shown.map((v) => (
                        <InvoiceRow
                          key={v.id}
                          v={v}
                          hit={itemHit}
                          defaultOpen={!!needle && v.items.some(itemHit)}
                          actions={<ConfirmButton label="ลบ" confirmLabel="ยืนยันลบใบนี้" icon={Trash2} title="ลบใบ Inv นี้" onConfirm={() => act(() => api.deleteTrackInvoice(v.id), `ลบ ${v.inv_no} แล้ว`)} />}
                        />
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section aria-label="รอบส่ง">
            <h2 className="mb-3 flex flex-wrap items-center gap-x-3 font-stamp text-[18px] font-bold text-cover-deep">
              {byDate ? `ส่งวันที่ ${dateLabel}` : show === 'done' ? 'รอบส่งที่ถึงแล้ว' : show === 'active' ? 'รอบส่งที่ยังไม่ถึง' : 'รอบส่ง'}
              {byDate && shipments.length > 0 && (
                <span className="num text-sm font-normal text-on-page-mute">
                  {num(shipments.length)} รอบส่ง · {num(dateTotal.customers)} สาขา · {num(dateTotal.invoices)} ใบ · {num(dateTotal.qty)} ชิ้น
                </span>
              )}
            </h2>
            {shipments.length === 0 ? (
              <p className="leaf px-5 py-6 text-mute">{byDate ? `ไม่มีรอบส่งวันที่ ${dateLabel}${needle ? ' ที่ตรงกับคำค้น' : ''}` : needle ? 'ไม่มีรอบส่งที่ตรงกับคำค้น' : show === 'done' ? 'ยังไม่มีรอบส่งที่ถึงแล้ว' : 'ไม่มีรอบส่งที่กำลังส่ง'}</p>
            ) : (
              <div className="grid gap-4">
                {shipments.map((s) => (
                  <article key={s.id} className="leaf overflow-hidden">
                    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-seam-soft px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="flex flex-wrap items-center gap-2 text-[18px] leading-tight font-bold">
                          {s.customer_name || 'ไม่ระบุสาขา'}
                          {!s.parcels.length && s.note ? (
                            <StatePick
                              value={s.state}
                              options={NOTE_PICK}
                              label={`สถานะรอบส่งของ ${s.customer_name}`}
                              onChange={(state) => act(() => api.setShipmentState(s.id, state))}
                            />
                          ) : (
                            <Badge state={s.state} />
                          )}
                        </h3>
                        <span className="num text-sm text-mute">
                          {s.customer_no && <span className="mr-2 rounded bg-wash px-1.5 font-semibold text-cover-deep">{s.customer_no}</span>}
                          ส่งเมื่อ {stamp(s.created_at)} · {num(s.invoices.length)} ใบ · {num(s.qty)} ชิ้น
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <JtLinks codes={s.parcels.map((p) => p.tracking)} label="ดูใน J&T" />
                        {(s.parcels.length > 0 || s.note) && s.state !== 'delivered' && (
                          <button
                            type="button"
                            className="btn btn-outline min-h-9 border-ok/40 py-1 text-[14px] text-ok"
                            onClick={() => act(() => api.setShipmentState(s.id, 'delivered'), `${s.customer_name} ถึงแล้ว`).catch(() => {})}
                          >
                            <CheckCheck size={16} />
                            {s.parcels.length ? 'ถึงครบแล้ว' : 'ถึงแล้ว'}
                          </button>
                        )}
                      </div>
                      <ConfirmButton
                        label="ยกเลิกรอบส่ง"
                        confirmLabel="ยืนยันยกเลิก"
                        icon={Undo2}
                        title="ใบ Inv ในรอบนี้จะกลับไปรอเลขพัสดุ"
                        onConfirm={() => act(() => api.unship(s.id), 'ยกเลิกรอบส่งแล้ว ใบ Inv กลับไปรอเลขพัสดุ')}
                      />
                    </header>
                    <div className="grid gap-2 border-b border-seam-soft px-4 py-3">
                      <NoteLine note={s.note} onSave={(note) => act(() => api.setShipmentNote(s.id, note), note.trim() ? 'บันทึกหมายเหตุแล้ว' : 'ลบหมายเหตุแล้ว')} />
                      {s.parcels.length > 0 && (
                        <ul className="grid gap-2">
                          {s.parcels.map((p) => (
                            <ParcelLine
                              key={p.id}
                              p={p}
                              onState={(state) => act(() => api.setParcelState(p.id, state))}
                              onDelete={() => act(() => api.deleteTrackParcel(p.id), `ลบเลข ${p.tracking} แล้ว`).catch(() => {})}
                            />
                          ))}
                        </ul>
                      )}
                      <TrackingInput compact placeholder={s.parcels.length ? 'เพิ่มเลขพัสดุ (กล่องถัดไป)' : 'เพิ่มเลขพัสดุ'} onSubmit={(value) => act(() => api.addTrackParcels(s.id, value), 'เพิ่มเลขพัสดุแล้ว')} />
                    </div>
                    <ul>
                      {s.invoices.filter(invoiceMatch).map((v) => (
                        <InvoiceRow
                          key={v.id}
                          v={v}
                          hit={itemHit}
                          defaultOpen={!!needle && v.items.some(itemHit)}
                          actions={
                            <ConfirmButton label="เอาออก" confirmLabel="ย้ายกลับไปรอเลข" icon={Undo2} title="ย้ายใบนี้กลับไปรอเลขพัสดุ" onConfirm={() => act(() => api.unshipInvoice(v.id), `${v.inv_no} กลับไปรอเลขพัสดุแล้ว`)} />
                          }
                        />
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      </Reveal>
    </div>
  );
}
