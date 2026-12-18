// ใบสั่งซื้อ: each branch's order sheet for a day, then the office's view of it all added up by supplier.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronLeft, ChevronRight, ClipboardCopy, FileDown, FileImage, LoaderCircle, PackageSearch, Plus, Settings2, Store, Trash2, Truck, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { fromISO, num, thaiShort, todayISO } from '../lib/thai.js';
import { PageHeader, Segmented } from '../components/ui.jsx';
import { ThaiDateInput } from '../components/ThaiDate.jsx';
import { NO_SUPPLIER, OFFICE, SHEETS, baht, bySupplier, supplierText } from '../lib/purchase.js';
import { offersFor, pickList } from '../lib/stockSearch.js';
import { ProductPicker, StockPanel, SupplierPicker } from '../components/SupplierStock.jsx';

const shift = (iso, n) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return todayISO(d);
};
const KIND = { office: 'ออฟฟิศ', branch: 'สาขา', franchise: 'Franchise' };
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** The ราคาส่ง this supplier's stock list gives for the product (null when it has none). */
function wholesale(stock, product, color, supplier) {
  if (!supplier || !String(product ?? '').trim()) return null;
  const priced = stock.filter((i) => i.price !== null && i.price !== undefined);
  return offersFor(priced, product, color).find((o) => same(o.supplier, supplier))?.price ?? null;
}

/** Downloads one supplier's sheet (or all, supplier = undefined) as a picture or PDF. */
async function download(fmt, date, supplier, sheet) {
  const p = new URLSearchParams({ date, sheet });
  if (supplier !== undefined) p.set('supplier', supplier);
  const res = await fetch(`/api/purchase/report.${fmt}?${p}`);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `ส่งออกไม่ได้ (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const name = `ใบสั่งซื้อ-${SHEETS[sheet]}-${supplier === undefined ? 'ทุกซัพ' : supplier || NO_SUPPLIER}-${date}.${fmt}`;
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** ราคาส่ง typed straight into a summary row: it goes to every line under the row. */
function PriceCell({ item, onSave }) {
  const shown = item.price !== null ? String(item.price) : '';
  const [v, setV] = useState(shown);
  useEffect(() => setV(shown), [shown]);
  const commit = () => {
    const t = v.trim();
    if (t === shown || (t === '' && !item.amount)) return;
    onSave(item.ids, t).catch(() => setV(shown));
  };
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      inputMode="decimal"
      placeholder={item.price === null && item.amount ? 'หลายราคา' : '—'}
      aria-label={`ราคาส่งต่อชิ้น ${item.product}`}
      className="field num w-full px-2 py-1.5 text-right"
    />
  );
}

// ---------------------------------------------------------------- one line of a branch's sheet
function LineRow({ line, index, suppliers, stock, onSave, onDelete }) {
  const [v, setV] = useState(line);
  useEffect(() => setV(line), [line]);
  const commit = () => {
    const patch = {};
    for (const k of ['product', 'color', 'qty', 'supplier', 'price', 'note']) if (String(v[k] ?? '') !== String(line[k] ?? '')) patch[k] = k === 'qty' ? Number(v.qty) : v[k];
    if (Object.keys(patch).length) onSave(line.id, patch).catch(() => setV(line));
  };
  const enter = (e) => e.key === 'Enter' && e.currentTarget.blur();
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const offers = useMemo(() => offersFor(stock, v.product, v.color), [stock, v.product, v.color]);
  return (
    <tr className="border-t border-seam-soft align-top">
      <td className="num py-2 pr-2 pl-4 text-right text-mute">{index + 1}</td>
      <td className="px-2 py-1.5">
        <input value={v.product} onChange={set('product')} onBlur={commit} onKeyDown={enter} list="po-products" aria-label={`สินค้าแถว ${index + 1}`} className="field w-full py-1.5" />
      </td>
      <td className="px-2 py-1.5">
        <input value={v.color} onChange={set('color')} onBlur={commit} onKeyDown={enter} list="po-colors" aria-label={`สีแถว ${index + 1}`} className="field w-full py-1.5" />
      </td>
      <td className="px-2 py-1.5">
        <input value={v.qty} onChange={set('qty')} onBlur={commit} onKeyDown={enter} inputMode="numeric" aria-label={`จำนวนแถว ${index + 1}`} className="field num w-20 py-1.5 text-right" />
      </td>
      <td className="px-2 py-1.5">
        <SupplierPicker
          value={v.supplier}
          onChange={(s) => setV((x) => ({ ...x, supplier: s }))}
          onBlur={commit}
          onKeyDown={enter}
          suppliers={suppliers}
          offers={offers}
          placeholder={NO_SUPPLIER}
          aria-label={`ซัพแถว ${index + 1}`}
        />
      </td>
      <td className="px-2 py-1.5">
        <input value={v.price ?? ''} onChange={set('price')} onBlur={commit} onKeyDown={enter} inputMode="decimal" placeholder="—" aria-label={`ราคาส่งแถว ${index + 1}`} className="field num w-full py-1.5 text-right" />
      </td>
      <td className="px-2 py-1.5">
        <input value={v.note} onChange={set('note')} onBlur={commit} onKeyDown={enter} aria-label={`หมายเหตุแถว ${index + 1}`} className="field w-full py-1.5" />
      </td>
      <td className="py-1.5 pr-3 pl-1 text-center">
        <button type="button" onClick={() => onDelete(line.id)} className="btn btn-ghost min-h-9 px-2 py-1 text-mute hover:text-danger" aria-label={`ลบแถว ${index + 1}`} title="ลบรายการนี้">
          <Trash2 size={17} />
        </button>
      </td>
    </tr>
  );
}

/** The empty row at the foot of the sheet: type, Enter, next. Picking a known product fills its supplier. */
function AddLine({ products, items, suppliers, stock, onAdd }) {
  const blank = { product: '', color: '', qty: '1', supplier: '', note: '', price: null };
  const [v, setV] = useState(blank);
  // price null = not typed: it follows the picked supplier's ราคาส่ง from สต๊อกซัพ
  const auto = useMemo(() => wholesale(stock, v.product, v.color, v.supplier), [stock, v.product, v.color, v.supplier]);
  const price = v.price ?? (auto === null ? '' : String(auto));
  const [busy, setBusy] = useState(false);
  const first = useRef();
  const qtyRef = useRef();
  // an item picked from the list fills product, colour and supplier, then on to the quantity
  const pick = (it) => {
    setV((x) => ({ ...x, product: it.product, color: it.color || x.color, supplier: it.supplier || x.supplier }));
    setTimeout(() => qtyRef.current?.select(), 0);
  };
  const set = (k) => (e) => {
    const value = typeof e === 'string' ? e : e.target.value;
    setV((x) => {
      const next = { ...x, [k]: value };
      if (k === 'product' && !x.supplier) {
        const known = products.find((p) => p.product === value);
        if (known?.supplier) next.supplier = known.supplier;
      }
      return next;
    });
  };
  const offers = useMemo(() => offersFor(stock, v.product, v.color), [stock, v.product, v.color]);
  const submit = async (e) => {
    e.preventDefault();
    if (!v.product.trim() || busy) return;
    setBusy(true);
    try {
      await onAdd({ ...v, price, qty: Number(v.qty) || 1 });
      // the supplier often repeats down the sheet: keep it for the next line
      setV({ ...blank, supplier: v.supplier });
      first.current?.focus();
    } catch {
      /* the toast says why; keep what was typed */
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_5.5rem_minmax(0,1.3fr)_6.5rem_minmax(0,1fr)_auto] items-center gap-2 border-t border-seam bg-wash/60 px-4 py-3">
      <ProductPicker inputRef={first} value={v.product} onChange={set('product')} onPick={pick} items={items} placeholder="พิมพ์รุ่น เช่น a57 256" aria-label="สินค้าที่จะเพิ่ม" />
      <input value={v.color} onChange={set('color')} list="po-colors" placeholder="สี" aria-label="สี" className="field py-1.5" />
      <input ref={qtyRef} value={v.qty} onChange={set('qty')} inputMode="numeric" aria-label="จำนวน" className="field num py-1.5 text-right" />
      <SupplierPicker value={v.supplier} onChange={set('supplier')} suppliers={suppliers} offers={offers} placeholder="ซัพ" aria-label="ซัพพลายเออร์" />
      <input
        value={price}
        onChange={(e) => setV((x) => ({ ...x, price: e.target.value }))}
        inputMode="decimal"
        placeholder="ราคาส่ง"
        aria-label="ราคาส่ง (ต่อชิ้น)"
        title={auto !== null && v.price === null ? 'ราคาจากสต๊อกซัพ แก้ได้' : undefined}
        className="field num py-1.5 text-right"
      />
      <input value={v.note} onChange={set('note')} placeholder="หมายเหตุ" aria-label="หมายเหตุ" className="field py-1.5" />
      <button type="submit" className="btn btn-primary min-h-9 py-1" disabled={!v.product.trim() || busy}>
        {busy ? <LoaderCircle size={17} className="animate-spin" /> : <Plus size={17} />}
        เพิ่ม
      </button>
    </form>
  );
}

// ---------------------------------------------------------------- branches: list and settings
function BranchManager({ branches, onChange, onClose }) {
  const { toast } = useStore();
  const [paste, setPaste] = useState('');
  const run = async (fn, ok) => {
    try {
      const r = await fn();
      await onChange();
      if (ok) toast(typeof ok === 'function' ? ok(r) : ok, 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <section className="leaf p-4" aria-label="จัดการสาขา">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="flex items-center gap-2 font-stamp text-[17px] font-bold text-cover-deep">
          <Settings2 size={18} /> จัดการสาขา
        </h2>
        <button type="button" onClick={onClose} className="btn btn-ghost ml-auto min-h-8 px-2 py-1" aria-label="ปิด">
          <X size={17} />
        </button>
      </div>
      {branches.length > 0 && (
        <ul className="mb-4 grid max-h-[42vh] gap-1.5 overflow-y-auto pr-1">
          {branches.map((b) => (
            <li key={b.id} className={['flex items-center gap-1.5', b.active ? '' : 'opacity-55'].join(' ')}>
              <input
                defaultValue={b.code}
                onBlur={(e) => e.target.value !== b.code && run(() => api.updateBranch(b.id, { code: e.target.value }))}
                aria-label={`ตัวย่อของ ${b.name}`}
                className="field w-14 px-2 py-1 text-center font-semibold"
              />
              <input
                defaultValue={b.name}
                onBlur={(e) => e.target.value.trim() && e.target.value !== b.name && run(() => api.updateBranch(b.id, { name: e.target.value }))}
                aria-label={`ชื่อสาขา ${b.name}`}
                className="field min-w-0 flex-1 px-2 py-1"
              />
              <select value={b.kind} onChange={(e) => run(() => api.updateBranch(b.id, { kind: e.target.value }))} aria-label={`ประเภทของ ${b.name}`} className="field w-[6.5rem] px-1.5 py-1 text-[13px]">
                {Object.entries(KIND).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => run(() => api.updateBranch(b.id, { active: !b.active }))}
                className="btn btn-ghost min-h-8 px-2 py-1 text-[13px]"
                title={b.active ? 'ซ่อนจากรายการ (สาขาปิด)' : 'แสดงในรายการอีกครั้ง'}
              >
                {b.active ? 'ซ่อน' : 'แสดง'}
              </button>
              <button
                type="button"
                onClick={() => run(() => api.deleteBranch(b.id), (r) => (r.deleted ? `ลบ ${b.name} แล้ว` : `${b.name} มีใบสั่งเก่าอยู่ เลยซ่อนไว้แทนการลบ`))}
                className="btn btn-ghost min-h-8 px-2 py-1 text-mute hover:text-danger"
                aria-label={`ลบ ${b.name}`}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor="po-branch-paste" className="mb-1 block text-sm font-semibold">
        เพิ่มสาขา (วางทีละหลายบรรทัดได้)
      </label>
      <textarea
        id="po-branch-paste"
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
        rows={4}
        placeholder={'บรรทัดละสาขา ตัวย่อนำหน้าได้ เช่น\nกข สาขาตัวอย่าง\nคง สาขาแฟรนไชส์ (Franchise)'}
        className="field w-full text-[14px]"
      />
      <button
        type="button"
        className="btn btn-outline mt-2"
        disabled={!paste.trim()}
        onClick={() =>
          run(
            () => api.addBranches(paste),
            (r) => (setPaste(''), `เพิ่ม ${r.added.length} สาขา${r.skipped.length ? ` · ข้าม ${r.skipped.length} ที่มีอยู่แล้ว` : ''}`),
          )
        }
      >
        <Plus size={17} /> เพิ่มสาขา
      </button>
    </section>
  );
}

/** The names on every summary: who buys (always the same) and who may approve. Stored in the database. */
function PoSetup({ settings, onSaved }) {
  const { toast } = useStore();
  const [buyer, setBuyer] = useState(settings.buyer);
  const [approvers, setApprovers] = useState(settings.approvers.join('\n'));
  const [suppliers, setSuppliers] = useState(settings.suppliers.join('\n'));
  const save = async (e) => {
    e.preventDefault();
    try {
      await api.savePoSettings({ buyer, approvers: approvers.split(/[\n,]/), suppliers: suppliers.split('\n') });
      toast('บันทึกชื่อแล้ว', 'ok');
      onSaved();
    } catch (er) {
      toast(er.message, 'error');
    }
  };
  return (
    <form onSubmit={save} className="leaf grid gap-3 p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end" aria-label="ผู้จัดซื้อ ผู้อนุมัติ และซัพพลายเออร์">
      <label className="grid gap-1 text-sm font-semibold">
        ผู้จัดซื้อ (ขึ้นทุกแถว)
        <input value={buyer} onChange={(e) => setBuyer(e.target.value)} className="field font-normal" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        ผู้อนุมัติที่เลือกได้ (บรรทัดละชื่อ)
        <textarea value={approvers} onChange={(e) => setApprovers(e.target.value)} rows={3} className="field font-normal" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        ซัพพลายเออร์ (บรรทัดละเจ้า)
        <textarea value={suppliers} onChange={(e) => setSuppliers(e.target.value)} rows={3} className="field font-normal" />
      </label>
      <button type="submit" className="btn btn-primary">
        <Check size={17} /> บันทึก
      </button>
    </form>
  );
}

// ---------------------------------------------------------------- the page
export default function PurchasePage() {
  const { toast } = useStore();
  const [today, setToday] = useState(todayISO);
  const [date, setDate] = useState(today);
  // the page can stay open for days: when the day turns over, a page still on
  // the old "today" moves to the new one, so new orders are not filed under it
  const todayRef = useRef(today);
  useEffect(() => {
    const roll = () => {
      const now = todayISO();
      const was = todayRef.current;
      if (now === was) return;
      todayRef.current = now;
      setToday(now);
      setDate((d) => (d === was ? now : d));
    };
    const id = setInterval(roll, 60_000);
    window.addEventListener('focus', roll);
    document.addEventListener('visibilitychange', roll);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', roll);
      document.removeEventListener('visibilitychange', roll);
    };
  }, []);
  const [data, setData] = useState(null);
  const [view, setView] = useState(() => (new URLSearchParams(window.location.search).get('view') === 'supplier' ? 'supplier' : 'branch'));
  const [picked, setPicked] = useState(null);
  const [manage, setManage] = useState(false);
  const [busy, setBusy] = useState('');
  const [setup, setSetup] = useState(false);
  const [stock, setStock] = useState({ suppliers: [], items: [] });
  const [stockOpen, setStockOpen] = useState(false);
  const loadStock = () => api.supplierStock().then(setStock, (e) => toast(e.message, 'error'));
  useEffect(() => {
    loadStock();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = async (d = date) => {
    try {
      const r = await api.purchase(d);
      setData(r);
      return r;
    } catch (e) {
      toast(e.message, 'error');
      return null;
    }
  };
  useEffect(() => {
    load(date);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const branches = useMemo(() => data?.branches || [], [data]);
  const active = branches.filter((b) => b.active);
  // a branch switched off still shows on a day it has orders
  const shown = branches.filter((b) => b.active || data?.lines.some((l) => l.branch_id === b.id));
  const counts = useMemo(() => {
    const m = new Map();
    for (const l of data?.lines || []) m.set(l.branch_id, (m.get(l.branch_id) || 0) + l.qty);
    return m;
  }, [data]);
  const branch = shown.find((b) => b.id === picked) || shown.find((b) => counts.has(b.id)) || shown[0] || null;
  const lines = (data?.lines || []).filter((l) => l.branch_id === branch?.id);
  // ขออนุมัติ: the branch that asked · ส่งซัพ: the office, a franchise its own name
  const [sheet, setSheet] = useState(() => localStorage.getItem('yok.po.sheet') === 'supplier' ? 'supplier' : 'approve');
  useEffect(() => localStorage.setItem('yok.po.sheet', sheet), [sheet]);
  const groups = useMemo(() => (data ? bySupplier(data.lines, branches, sheet) : []), [data, branches, sheet]);
  const total = (data?.lines || []).reduce((n, l) => n + l.qty, 0);
  const settings = data?.settings || { buyer: '', approvers: [], suppliers: [] };
  const pickItems = useMemo(() => pickList(stock.items, data?.products || []), [stock, data]);

  const act = async (fn, ok) => {
    try {
      await fn();
      await load();
      if (ok) toast(ok, 'ok');
    } catch (e) {
      toast(e.message, 'error');
      throw e;
    }
  };
  const save = (id, patch) => act(() => api.updatePurchaseLine(id, patch));
  const savePrice = (ids, price) => act(() => Promise.all(ids.map((id) => api.updatePurchaseLine(id, { price }))));
  const approve = (ids, approver) => act(() => api.approvePurchase(ids, approver === '*' ? '' : approver)).catch(() => {});
  const exportIt = async (fmt, supplier) => {
    const k = `${fmt}:${supplier ?? '*'}`;
    setBusy(k);
    try {
      await download(fmt, date, supplier, sheet);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };
  const copy = async (g) => {
    try {
      await navigator.clipboard.writeText(supplierText(g, date));
      toast(`คัดลอกใบสั่งของ ${g.supplier || NO_SUPPLIER} แล้ว วางใน LINE ได้เลย`, 'ok');
    } catch {
      toast('คัดลอกไม่ได้', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader title="ใบสั่งซื้อ" stamp={thaiShort(date)} stampKey={date} sub="แต่ละสาขาจดว่าสั่งอะไร แล้วออฟฟิศรวมเป็นใบสั่งต่อซัพ">
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn btn-ghost min-h-10 px-2" onClick={() => setDate(shift(date, -1))} aria-label="วันก่อนหน้า">
            <ChevronLeft size={20} />
          </button>
          <ThaiDateInput value={date} onChange={(d) => setDate(d || today)} label="วันที่ของใบสั่ง" />
          <button type="button" className="btn btn-ghost min-h-10 px-2" onClick={() => setDate(shift(date, 1))} aria-label="วันถัดไป">
            <ChevronRight size={20} />
          </button>
          {date !== today && (
            <button type="button" className="btn btn-outline min-h-10 py-1" onClick={() => setDate(today)}>
              วันนี้
            </button>
          )}
        </div>
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label="มุมมอง"
          value={view}
          onChange={setView}
          options={[
            { value: 'branch', label: 'ใบสั่งรายสาขา', count: data ? new Set(data.lines.map((l) => l.branch_id)).size : undefined },
            { value: 'supplier', label: 'รวมตามซัพ', count: data ? groups.length : undefined },
          ]}
        />
        {data && total > 0 && (
          <span className="num text-sm text-on-page-mute">
            วันนี้สั่งรวม {num(total)} ชิ้น · {num(new Set(data.lines.map((l) => l.branch_id)).size)} สาขา · {num(groups.length)} ซัพ
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button type="button" className="btn btn-outline min-h-9 py-1 text-[14px]" aria-expanded={stockOpen} onClick={() => setStockOpen((x) => !x)}>
            <PackageSearch size={16} /> สต๊อกซัพ
            {stock.suppliers.length > 0 && <span className="num rounded-full bg-sage-soft px-1.5 text-[12px] text-cover-deep">{stock.suppliers.length}</span>}
          </button>
          {view === 'branch' && (
            <button type="button" className="btn btn-ghost min-h-9 py-1 text-[14px]" aria-expanded={setup} onClick={() => setSetup((x) => !x)}>
              <Settings2 size={16} /> รายชื่อซัพ · ผู้อนุมัติ
            </button>
          )}
        </div>
      </div>
      {stockOpen && <StockPanel stock={stock} onChange={loadStock} onClose={() => setStockOpen(false)} />}

      <datalist id="po-products">
        {(data?.products || []).map((p) => (
          <option key={p.product} value={p.product} />
        ))}
      </datalist>
      <datalist id="po-colors">
        {(data?.colors || []).map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="po-suppliers">
        {(data?.suppliers || []).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      {data && view === 'branch' && setup && (
        <div className="mb-5">
          <PoSetup settings={settings} onSaved={() => (load(), setSetup(false))} />
        </div>
      )}
      {!data ? (
        <p className="leaf px-5 py-6 text-mute">กำลังโหลด…</p>
      ) : view === 'branch' ? (
        <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="grid gap-4 lg:sticky lg:top-6">
            {manage || !branches.length ? (
              <BranchManager branches={branches} onChange={() => load()} onClose={() => setManage(false)} />
            ) : (
              <section className="leaf overflow-hidden" aria-label="สาขา">
                <div className="flex items-center gap-2 border-b border-seam-soft px-4 py-3">
                  <h2 className="flex items-center gap-2 font-stamp text-[17px] font-bold text-cover-deep">
                    <Store size={18} /> สาขา
                  </h2>
                  <span className="num text-sm text-mute">{num(active.length)}</span>
                  <button type="button" onClick={() => setManage(true)} className="btn btn-ghost ml-auto min-h-8 px-2 py-1 text-[13px]">
                    <Settings2 size={15} /> จัดการ
                  </button>
                </div>
                <ul className="max-h-[68vh] overflow-y-auto p-2">
                  {shown.map((b) => {
                    const on = b.id === branch?.id;
                    const n = counts.get(b.id);
                    return (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => setPicked(b.id)}
                          aria-current={on ? 'true' : undefined}
                          className={['flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left', on ? 'bg-cover text-cover-ink' : 'hover:bg-wash'].join(' ')}
                        >
                          <span className={['grid size-9 shrink-0 place-items-center rounded-[8px] text-[13px] font-bold', on ? 'bg-cover-ink text-cover-deep' : 'bg-wash-deep text-mute'].join(' ')}>
                            {b.code || b.name.slice(0, 2)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{b.name}</span>
                            {b.kind !== 'branch' && b.name !== KIND[b.kind] && <span className={['text-[12px]', on ? 'text-cover-mute' : 'text-mute'].join(' ')}>{KIND[b.kind]}</span>}
                          </span>
                          {n ? <span className={['num rounded-full px-2 text-[13px] font-semibold', on ? 'bg-gold text-ink' : 'bg-sage-soft text-cover-deep'].join(' ')}>{num(n)}</span> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </aside>

          {branch ? (
            <section className="leaf overflow-hidden" aria-label={`ใบสั่งของ ${branch.name}`}>
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-seam-soft px-5 py-4">
                <Building2 size={20} className="text-cover-deep" />
                <h2 className="font-stamp text-[19px] font-bold text-cover-deep">{branch.name}</h2>
                {branch.kind !== 'branch' && <span className="stamp text-[13px]">{KIND[branch.kind]}</span>}
                <span className="num ml-auto text-sm text-mute">
                  {lines.length ? `${num(lines.length)} รายการ · ${num(lines.reduce((n, l) => n + l.qty, 0))} ชิ้น` : 'ยังไม่มีรายการ'}
                </span>
              </header>
              <table className="w-full table-fixed text-[15px]">
                <colgroup>
                  <col className="w-12" />
                  <col />
                  <col className="w-[10%]" />
                  <col className="w-[5.5rem]" />
                  <col className="w-[17%]" />
                  <col className="w-[6.5rem]" />
                  <col className="w-[12%]" />
                  <col className="w-14" />
                </colgroup>
                <thead className="bg-wash/60 text-left text-[13px] text-mute">
                  <tr>
                    <th className="py-2 pr-2 pl-4 text-right font-semibold">#</th>
                    <th className="px-2 py-2 font-semibold">สินค้า</th>
                    <th className="px-2 py-2 font-semibold">สี</th>
                    <th className="px-2 py-2 text-right font-semibold">จำนวน</th>
                    <th className="px-2 py-2 font-semibold">ซัพพลายเออร์</th>
                    <th className="px-2 py-2 text-right font-semibold">ราคาส่ง/ชิ้น</th>
                    <th className="px-2 py-2 font-semibold">หมายเหตุ</th>
                    <th>
                      <span className="sr-only">ลบ</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <LineRow key={l.id} line={l} index={i} suppliers={data.suppliers} stock={stock.items} onSave={save} onDelete={(id) => act(() => api.deletePurchaseLine(id)).catch(() => {})} />
                  ))}
                </tbody>
              </table>
              {!lines.length && <p className="px-5 py-4 text-mute">พิมพ์สินค้าที่ {branch.name} สั่งในแถวล่าง แล้วกด Enter</p>}
              {date !== today && (
                <p className="mx-5 mt-3 rounded-lg bg-gold-soft px-3 py-2 text-[14px] text-ink" role="status">
                  กำลังจดลงใบสั่งวันที่ {thaiShort(date)} ไม่ใช่วันนี้ —{' '}
                  <button type="button" className="font-semibold underline" onClick={() => setDate(today)}>
                    ไปวันนี้
                  </button>
                </p>
              )}
              <AddLine key={branch.id} products={data.products} items={pickItems} suppliers={data.suppliers} stock={stock.items} onAdd={(v) => act(() => api.addPurchaseLine({ date, branch_id: branch.id, ...v }))} />
            </section>
          ) : (
            <p className="leaf px-5 py-6 text-mute">เพิ่มรายชื่อสาขาทางซ้ายก่อน แล้วค่อยจดใบสั่งของแต่ละสาขา</p>
          )}
        </div>
      ) : groups.length === 0 ? (
        <p className="leaf px-5 py-6 text-mute">วันที่ {thaiShort(date)} ยังไม่มีสาขาไหนสั่ง สลับไปที่ "ใบสั่งรายสาขา" เพื่อจดรายการ</p>
      ) : (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="แบบใบ"
              value={sheet}
              onChange={setSheet}
              options={[
                { value: 'approve', label: 'ขออนุมัติ' },
                { value: 'supplier', label: 'ส่งซัพสั่งเครื่อง' },
              ]}
            />
            <span className="text-sm text-on-page-mute">{sheet === 'approve' ? 'สาขาที่จัดซื้อ = สาขาที่สั่ง' : 'สาขาที่จัดซื้อ = ออฟฟิศ (Franchise ใส่ชื่อสาขา)'}</span>
            <button type="button" className="btn btn-outline" disabled={!!busy} onClick={() => exportIt('pdf')}>
              {busy === 'pdf:*' ? <LoaderCircle size={17} className="animate-spin" /> : <FileDown size={17} />}
              ส่งออก PDF ทุกซัพ
            </button>
            <button type="button" className="btn btn-ghost" aria-expanded={setup} onClick={() => setSetup((x) => !x)}>
              <Settings2 size={17} /> ผู้จัดซื้อ · ผู้อนุมัติ · ซัพ
            </button>
          </div>
          {(setup || !settings.buyer || !settings.approvers.length) && <PoSetup settings={settings} onSaved={() => (load(), setSetup(false))} />}
          {groups.map((g) => (
            <article key={g.supplier || '-'} className="leaf overflow-hidden">
              <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-seam-soft px-5 py-3.5">
                <Truck size={20} className="text-cover-deep" />
                <h2 className={['font-stamp text-[19px] font-bold', g.supplier ? 'text-cover-deep' : 'text-warn'].join(' ')}>{g.supplier || NO_SUPPLIER}</h2>
                <span className="num text-sm text-mute">
                  {num(g.items.length)} รายการ · {num(g.qty)} ชิ้น
                  {g.amount > 0 && <> · <b className="text-ink">{baht(g.amount)} บาท</b></>}
                  {g.amount > 0 && g.unpriced > 0 && <span className="text-warn"> (ยังไม่ใส่ราคา {num(g.unpriced)} รายการ)</span>}
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-1.5">
                  {settings.approvers.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => e.target.value && approve(g.items.flatMap((it) => it.ids), e.target.value)}
                      aria-label={`อนุมัติทั้งใบของ ${g.supplier || NO_SUPPLIER}`}
                      className="field min-h-9 w-44 px-2 py-1 text-[14px]"
                    >
                      <option value="">อนุมัติทั้งใบ…</option>
                      {settings.approvers.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  )}
                  <button type="button" className="btn btn-ghost min-h-9 py-1 text-[14px]" onClick={() => copy(g)}>
                    <ClipboardCopy size={16} /> คัดลอกข้อความ
                  </button>
                  {[
                    ['png', FileImage, 'รูปภาพ'],
                    ['pdf', FileDown, 'PDF'],
                  ].map(([fmt, Icon, label]) => (
                    <button key={fmt} type="button" className="btn btn-outline min-h-9 py-1 text-[14px]" disabled={!!busy} onClick={() => exportIt(fmt, g.supplier)}>
                      {busy === `${fmt}:${g.supplier}` ? <LoaderCircle size={16} className="animate-spin" /> : <Icon size={16} />}
                      {label}
                    </button>
                  ))}
                </div>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px] table-fixed text-[15px]">
                  <thead className="bg-wash/60 text-left text-[13px] text-mute">
                    <tr>
                      <th className="w-14 py-2 pr-2 pl-5 text-right font-semibold">ลำดับ</th>
                      <th className="px-3 py-2 font-semibold">รายการสั่งซื้อ</th>
                      <th className="w-[110px] px-3 py-2 font-semibold">สี</th>
                      <th className="w-20 px-3 py-2 text-right font-semibold">จำนวน</th>
                      <th className="w-[100px] px-3 py-2 text-right font-semibold">ราคาส่ง/ชิ้น</th>
                      <th className="w-[110px] px-3 py-2 text-right font-semibold">รวมเงิน</th>
                      <th className="w-[150px] px-3 py-2 font-semibold">สาขาที่จัดซื้อ</th>
                      <th className="w-[130px] px-3 py-2 font-semibold">ผู้จัดซื้อ</th>
                      <th className="w-[140px] px-3 py-2 font-semibold">ผู้จำหน่าย</th>
                      <th className="w-[170px] py-2 pr-5 pl-3 font-semibold">อนุมัติ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((it, i) => (
                      <tr key={it.ids[0]} className="border-t border-seam-soft align-top">
                        <td className="num py-2.5 pr-2 pl-5 text-right text-mute">{i + 1}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold">{it.product}</div>
                          <div className="mt-0.5 flex flex-wrap gap-1" title="สาขาที่ขอมา">
                            {it.branches.map((b) => (
                              <span key={b.id} className="num rounded-full border border-seam bg-paper px-2 text-[12px] text-mute" title={b.name}>
                                <span className="font-semibold text-ink">{b.code || b.name}</span> {num(b.qty)}
                              </span>
                            ))}
                          </div>
                          {it.notes.map((n) => (
                            <div key={n} className="text-[13px] text-mute">
                              หมายเหตุ {n}
                            </div>
                          ))}
                        </td>
                        <td className="px-3 py-2.5">{it.color || <span className="text-mute">—</span>}</td>
                        <td className="num px-3 py-2.5 text-right text-[17px] font-bold">{num(it.qty)}</td>
                        <td className="px-2 py-1.5">
                          <PriceCell item={it} onSave={savePrice} />
                        </td>
                        <td className="num px-3 py-2.5 text-right font-semibold">{it.amount ? baht(it.amount) : <span className="font-normal text-mute">—</span>}</td>
                        <td className={['px-3 py-2.5', it.buyer === OFFICE ? '' : 'font-semibold text-cover-deep'].join(' ')}>{it.buyer}</td>
                        <td className="px-3 py-2.5">{settings.buyer || <span className="text-warn">ยังไม่ตั้ง</span>}</td>
                        <td className="px-3 py-2.5">{g.supplier || <span className="text-warn">{NO_SUPPLIER}</span>}</td>
                        <td className="py-1.5 pr-5 pl-3">
                          <select
                            value={it.mixed ? '*' : it.approver}
                            onChange={(e) => approve(it.ids, e.target.value)}
                            aria-label={`ผู้อนุมัติ ${it.product}`}
                            className={['field w-full px-2 py-1.5', it.approver ? 'font-semibold text-cover-deep' : 'text-mute'].join(' ')}
                          >
                            <option value="">— เลือก —</option>
                            {it.mixed && <option value="*">หลายคน</option>}
                            {[...new Set([...settings.approvers, ...(it.approver ? [it.approver] : [])])].map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </div>
      )}
      {data && view === 'branch' && data.days.length > 0 && (
        <p className="mt-5 flex flex-wrap items-center gap-1.5 text-sm text-on-page-mute">
          <Check size={15} /> วันที่มีใบสั่ง:
          {data.days.slice(0, 10).map((d) => (
            <button key={d.date} type="button" className="chip min-h-7 py-0 text-[13px]" aria-pressed={d.date === date} onClick={() => setDate(d.date)}>
              {thaiShort(d.date)} <span className="num opacity-70">· {d.branches} สาขา</span>
            </button>
          ))}
        </p>
      )}
    </div>
  );
}
