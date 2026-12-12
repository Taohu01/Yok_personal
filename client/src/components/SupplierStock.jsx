// สต๊อกซัพ: drop in suppliers' stock lists (Excel or pictures, several at once). The server works out
// whose each file is and saves it straight away, replacing that supplier's previous list.
// Also the product box of the order sheet, which offers those items while typing.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, FileSpreadsheet, FileText, FileUp, LoaderCircle, PackageSearch, Scale, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { num, thaiStamp } from '../lib/thai.js';
import { cheapestIds, compareStock, searchStock } from '../lib/stockSearch.js';
import { findPanels } from '../lib/panels.js';

/**
 * Pictures read far better big and dark-on-light: small screenshots are drawn up to twice the size
 * (3/32GB otherwise comes out as 3268) and a dark-mode screenshot is turned light. Others go as they are.
 */
async function prepare(file) {
  if (!/^image\//.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(2, 2400 / bmp.width);
    // is it light text on dark? sample a small copy
    const probe = Object.assign(document.createElement('canvas'), { width: 40, height: 40 });
    const pg = probe.getContext('2d');
    pg.drawImage(bmp, 0, 0, 40, 40);
    const px = pg.getImageData(0, 0, 40, 40).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += (px[i] + px[i + 1] + px[i + 2]) / 3;
    const dark = sum / (px.length / 4) < 110;
    const layout = !dark && panelsOf(bmp);
    if (k <= 1.2 && !dark && !layout) return file;
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * Math.max(k, 1)), height: Math.round(bmp.height * Math.max(k, 1)) });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    if (dark) g.filter = 'invert(1) grayscale(1)';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const out = layout ? stack(c, layout, c.width / bmp.width) : c;
    const blob = await new Promise((ok) => out.toBlob(ok, 'image/png'));
    // ".panels" tells the server to read it as a poster (rows of model · memory · colours · price)
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + (layout ? '.panels' : '') + '.png', { type: 'image/png' }) : file;
  } catch {
    return file;
  }
}

/** Side-by-side panels of a poster (see findPanels), from a copy of the picture at most 1200 wide. */
function panelsOf(bmp) {
  const s = Math.min(1, 1200 / bmp.width);
  const w = Math.round(bmp.width * s);
  const h = Math.round(bmp.height * s);
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
  const found = findPanels(gray, w, h);
  return found && { top: found.top / s, panels: found.panels.map(([a, b]) => [a / s, b / s]) };
}

/** The title above the panels across the top, then each panel under the one before. */
function stack(src, { top, panels }, k) {
  const t = Math.round(top * k);
  const parts = panels.map(([a, b]) => [Math.round(a * k), Math.round(b * k)]);
  const width = src.width;
  const c = Object.assign(document.createElement('canvas'), { width, height: t + parts.length * (src.height - t) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, width, t, 0, 0, width, t);
  parts.forEach(([a, b], i) => g.drawImage(src, a, t, b - a, src.height - t, 0, t + i * (src.height - t), b - a, src.height - t));
  return c;
}

const money = (n) => (n === null || n === undefined ? '' : Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 }));

// ---------------------------------------------------------------- the panel
export function StockPanel({ stock, onChange, onClose }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const [force, setForce] = useState('');
  const [unnamed, setUnnamed] = useState(stock.settings?.unnamed || '');
  const [open, setOpen] = useState('');
  const [withPrice, setWithPrice] = useState(true);
  const input = useRef();
  useEffect(() => setUnnamed(stock.settings?.unnamed || ''), [stock.settings?.unnamed]);

  const run = async (list) => {
    if (!list.length) return;
    setBusy(true);
    setReport(null);
    try {
      const files = await Promise.all(list.map(prepare));
      const r = await api.importSupplierStock(files, force.trim());
      setReport(r);
      const ok = r.saved.reduce((n, s) => n + s.saved, 0);
      if (ok) toast(`นำเข้าสต๊อกแล้ว ${num(ok)} รายการ จาก ${r.saved.length} ซัพ`, 'ok');
      await onChange();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const saveUnnamed = async () => {
    try {
      await api.saveStockSettings({ unnamed });
      toast(unnamed.trim() ? `รูปที่ไม่มีชื่อ จะเป็นของ ${unnamed.trim()}` : 'ล้างค่าแล้ว', 'ok');
      await onChange();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const remove = async (s) => {
    if (!window.confirm(`ลบสต๊อกของ ${s} ออก?`)) return;
    try {
      await api.deleteSupplierStock(s);
      await onChange();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const shown = open ? stock.items.filter((i) => i.supplier === open) : [];

  return (
    <section className="leaf mb-5 overflow-hidden" aria-label="สต๊อกซัพ">
      <header className="flex items-center gap-2 border-b border-seam-soft px-5 py-3">
        <PackageSearch size={19} className="text-cover-deep" />
        <h2 className="font-stamp text-[18px] font-bold text-cover-deep">สต๊อกซัพ</h2>
        <span className="text-sm text-mute">นำเข้าแล้ว ตอนพิมพ์สั่งจะมีรุ่นให้เลือก</span>
        <button type="button" onClick={onClose} className="btn btn-ghost ml-auto min-h-8 px-2 py-1" aria-label="ปิด">
          <X size={17} />
        </button>
      </header>

      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* drop zone */}
        <div className="grid content-start gap-3">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => (e.preventDefault(), run([...e.dataTransfer.files]))}
            className="grid cursor-pointer place-items-center gap-1 rounded-[12px] border-2 border-dashed border-seam bg-wash/50 px-4 py-6 text-center hover:bg-wash"
          >
            {busy ? <LoaderCircle size={26} className="animate-spin text-cover-deep" /> : <FileUp size={26} className="text-cover-deep" />}
            <span className="font-semibold">{busy ? 'กำลังอ่านและบันทึก… รูปอาจใช้เวลาสักครู่' : 'เลือกหรือลากไฟล์สต๊อกมาวาง (หลายไฟล์ได้)'}</span>
            <span className="text-[13px] text-mute">Excel ใช้ชื่อไฟล์เป็นชื่อซัพ · รูปใช้ชื่อร้านในรูป · ไฟล์ใหม่ของซัพเดิมจะแทนของเก่า</span>
            <input ref={input} type="file" multiple accept=".xlsx,.xls,.csv,.txt,image/*" disabled={busy} onChange={(e) => run([...e.target.files])} className="sr-only" aria-label="ไฟล์สต๊อก" />
          </label>
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <label className="grid gap-1">
              <span className="font-semibold">รูปที่ไม่มีชื่อร้าน เป็นของซัพ</span>
              <span className="flex gap-1.5">
                <input value={unnamed} onChange={(e) => setUnnamed(e.target.value)} list="po-suppliers" placeholder="ยังไม่ได้ตั้ง" className="field min-w-0 flex-1 py-1.5" />
                <button type="button" className="btn btn-outline min-h-9 py-1" disabled={unnamed === (stock.settings?.unnamed || '')} onClick={saveUnnamed}>
                  บันทึก
                </button>
              </span>
            </label>
            <label className="grid gap-1">
              <span className="font-semibold">ให้ทุกไฟล์รอบนี้เป็นของซัพ (ไม่ต้องใส่ก็ได้)</span>
              <input value={force} onChange={(e) => setForce(e.target.value)} list="po-suppliers" placeholder="ระบบหาให้เอง" className="field py-1.5" />
            </label>
          </div>
          {report && <ImportReport report={report} onClose={() => setReport(null)} />}
        </div>

        {/* what's in */}
        <div>
          {stock.suppliers.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-[12px] border border-seam-soft bg-paper px-3 py-2.5 text-[14px]">
              <span className="font-semibold">ส่งออกรวมทุกซัพ (ไม่มีชื่อซัพ)</span>
              <label className="flex items-center gap-1.5 text-mute">
                <input type="checkbox" checked={withPrice} onChange={(e) => setWithPrice(e.target.checked)} />
                ใส่ราคา
              </label>
              <span className="ml-auto flex gap-1.5">
                <a className="btn btn-outline min-h-8 gap-1.5 py-1" href={`/api/supplier-stock/export.xlsx?price=${withPrice ? 1 : 0}`} download>
                  <FileSpreadsheet size={15} /> Excel
                </a>
                <a className="btn btn-outline min-h-8 gap-1.5 py-1" href={`/api/supplier-stock/export.pdf?price=${withPrice ? 1 : 0}`} download>
                  <FileText size={15} /> PDF
                </a>
              </span>
            </div>
          )}
          <h3 className="mb-2 text-sm font-semibold text-mute">สต๊อกที่มีอยู่</h3>
          {stock.suppliers.length ? (
            <ul className="grid gap-1.5">
              {stock.suppliers.map((s) => (
                <li key={s.supplier} className="rounded-[10px] border border-seam-soft bg-paper">
                  <div className="flex items-center gap-2 px-3 py-2">
                    <button type="button" onClick={() => setOpen(open === s.supplier ? '' : s.supplier)} aria-expanded={open === s.supplier} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <ChevronDown size={16} className={['shrink-0 transition-transform', open === s.supplier ? '' : '-rotate-90'].join(' ')} />
                      <span className="min-w-0">
                        <span className="block font-semibold">{s.supplier}</span>
                        <span className="num block text-[12px] text-mute">
                          {num(s.items)} รายการ{s.qty !== null ? ` · ${num(s.qty)} ชิ้น` : ''}
                          {s.brands ? ` · ${s.brands.split(',').join(', ')}` : ''} · อัปเดต {thaiStamp(s.imported_at)}
                        </span>
                      </span>
                    </button>
                    <button type="button" onClick={() => remove(s.supplier)} className="btn btn-ghost min-h-8 px-2 py-1 text-mute hover:text-danger" aria-label={`ลบสต๊อก ${s.supplier}`}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {open === s.supplier && (
                    <div className="max-h-[40vh] overflow-auto border-t border-seam-soft">
                      <table className="w-full text-[13px]">
                        <tbody>
                          {shown.map((i) => (
                            <tr key={i.id} className="border-b border-seam-soft last:border-0">
                              <td className="py-1.5 pl-3">{i.product}</td>
                              <td className="px-2 text-mute">{i.color}</td>
                              <td className="num px-2 text-right">{i.qty !== null ? `เหลือ ${num(i.qty)}` : ''}</td>
                              <td className="num pr-3 text-right text-mute">{i.price !== null ? `ส่ง ${money(i.price)}` : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-mute">ยังไม่มี</p>
          )}
        </div>
      </div>
      {stock.suppliers.length > 1 && <PriceCompare items={stock.items} />}
    </section>
  );
}

// ---------------------------------------------------------------- the same model at each supplier
const offerPrice = (o) => o.price ?? o.retail ?? null;

/** Every model and colour with each supplier's price side by side, the cheapest one marked. */
function PriceCompare({ items }) {
  const [q, setQ] = useState('');
  const [many, setMany] = useState(true);
  const groups = useMemo(() => compareStock(items), [items]);
  const shared = groups.filter((g) => g.offers.length > 1).length;
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return groups
      .filter((g) => !many || g.offers.length > 1)
      .filter((g) => words.every((w) => `${g.product} ${g.color}`.toLowerCase().includes(w)));
  }, [groups, q, many]);
  const LIMIT = 300;

  return (
    <div className="border-t border-seam-soft p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-2 font-stamp text-[16px] font-bold text-cover-deep">
          <Scale size={17} /> เทียบราคาระหว่างซัพ
        </h3>
        <span className="text-[13px] text-mute">รุ่นและสีเดียวกันที่มีหลายซัพ {num(shared)} รายการ</span>
        <label className="ml-auto flex items-center gap-1.5 text-[14px] text-mute">
          <input type="checkbox" checked={many} onChange={(e) => setMany(e.target.checked)} />
          เฉพาะที่มีหลายซัพ
        </label>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นรุ่น / สี" className="field w-56 py-1.5" />
      </div>
      {shown.length === 0 ? (
        <p className="text-mute">{many && !shared ? 'ตอนนี้ยังไม่มีรุ่นที่ซ้ำกันหลายซัพ (ชื่อรุ่นกับสีต้องตรงกัน)' : 'ไม่พบรุ่นที่ค้น'}</p>
      ) : (
        <div className="max-h-[60vh] overflow-auto rounded-[10px] border border-seam-soft">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-wash text-left text-[12px] text-mute">
              <tr>
                <th className="py-2 pl-3 font-semibold">รุ่น</th>
                <th className="px-2 font-semibold">สี</th>
                <th className="px-2 font-semibold">ราคาส่งแต่ละซัพ (ถูกไปแพง)</th>
                <th className="pr-3 text-right font-semibold">ต่างกัน</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, LIMIT).map((g) => (
                <tr key={g.key} className="border-t border-seam-soft align-top">
                  <td className="py-2 pl-3 font-semibold">{g.product}</td>
                  <td className="px-2 py-2 text-mute">{g.color || '—'}</td>
                  <td className="px-2 py-1.5">
                    <span className="flex flex-wrap gap-1.5">
                      {g.offers.map((o) => {
                        const best = g.offers.length > 1 && o.supplier === g.best;
                        const p = offerPrice(o);
                        return (
                          <span
                            key={o.supplier}
                            className={[
                              'num inline-flex items-baseline gap-1.5 rounded-full border px-2.5 py-0.5',
                              best ? 'border-ok/50 bg-ok/10 font-semibold text-ok' : o.qty === 0 ? 'border-seam-soft text-mute line-through' : 'border-seam-soft',
                            ].join(' ')}
                          >
                            {o.supplier}
                            {o.color && o.color.toLowerCase() !== g.color.toLowerCase() && <span className="text-[11px] text-mute">({o.color})</span>}
                            <span>{p === null ? 'ไม่มีราคา' : money(p)}</span>
                            {o.price === null && o.retail !== null && <span className="text-[11px] text-mute">(ปลีก)</span>}
                            {o.qty === 0 ? <span className="text-[11px]">หมด</span> : o.qty > 0 ? <span className="text-[11px] text-mute">เหลือ {num(o.qty)}</span> : null}
                            {best && <span className="text-[11px]">ถูกสุด</span>}
                          </span>
                        );
                      })}
                    </span>
                  </td>
                  <td className="num py-2 pr-3 text-right">{g.spread ? money(g.spread) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > LIMIT && <p className="px-3 py-2 text-[12px] text-mute">แสดง {num(LIMIT)} จาก {num(shown.length)} รายการ พิมพ์ค้นเพื่อดูรุ่นอื่น</p>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the product box of the order sheet
/** A text box that lists matching stock items under it; ↑ ↓ to move, Enter or click to take one. */
export function ProductPicker({ value, onChange, onPick, items, inputRef, ...rest }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const hits = useMemo(() => (open ? searchStock(items, value, 12) : []), [items, value, open]);
  const cheap = useMemo(() => cheapestIds(items), [items]);
  useEffect(() => setAt(0), [value]);
  // the list floats over the page (the sheet's card clips anything that hangs out of it);
  // below the box when there's room, above it when not
  const own = useRef();
  const box = inputRef || own;
  const [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    if (!hits.length) return setPlace(null);
    const at = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const up = below < 260 && r.top > below;
      setPlace({
        left: r.left,
        width: Math.min(720, window.innerWidth - r.left - 16),
        ...(up ? { bottom: window.innerHeight - r.top + 4, maxHeight: r.top - 12 } : { top: r.bottom + 4, maxHeight: below }),
      });
    };
    at();
    window.addEventListener('scroll', at, true);
    window.addEventListener('resize', at);
    return () => (window.removeEventListener('scroll', at, true), window.removeEventListener('resize', at));
  }, [hits.length, box]);
  const take = (it) => {
    onPick(it);
    setOpen(false);
  };
  const key = (e) => {
    if (!hits.length) return;
    if (e.key === 'ArrowDown') (e.preventDefault(), setAt((i) => (i + 1) % hits.length));
    else if (e.key === 'ArrowUp') (e.preventDefault(), setAt((i) => (i - 1 + hits.length) % hits.length));
    else if (e.key === 'Enter') (e.preventDefault(), take(hits[at]));
    else if (e.key === 'Escape') setOpen(false);
  };
  return (
    <div className="relative">
      <input
        ref={box}
        value={value}
        onChange={(e) => (onChange(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={key}
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-autocomplete="list"
        autoComplete="off"
        className="field w-full py-1.5"
        {...rest}
      />
      {hits.length > 0 &&
        place &&
        createPortal(
        <ul role="listbox" style={{ position: 'fixed', ...place, maxHeight: Math.min(place.maxHeight, 460) }} className="z-50 overflow-y-auto rounded-[12px] border border-seam bg-paper p-1 font-sans text-[15px] text-ink shadow-lg">
          {hits.map((it, i) => (
            <li
              key={`${it.supplier}|${it.product}|${it.color}|${i}`}
              role="option"
              aria-selected={i === at}
              onMouseDown={(e) => (e.preventDefault(), take(it))}
              onMouseEnter={() => setAt(i)}
              className={['grid cursor-pointer grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-[8px] px-3 py-2', i === at ? 'bg-sage-soft' : ''].join(' ')}
            >
              <span className="min-w-0">
                <span className="font-semibold">{it.product}</span>
                {it.color && <span className="ml-2 rounded-full border border-seam px-2 text-[12px]">{it.color}</span>}
                <span className="block truncate text-[12px] text-mute">
                  {it.history ? `เคยสั่ง · ${it.supplier || 'ไม่ระบุซัพ'}` : it.supplier}
                  {cheap.has(it.id) && <span className="ml-1.5 rounded-full bg-ok/10 px-1.5 font-semibold text-ok">ถูกสุด</span>}
                </span>
              </span>
              <span className="num text-right text-[13px] text-mute">{it.price !== null && it.price !== undefined ? `ส่ง ${money(it.price)}` : ''}</span>
              <span className={['num min-w-[5.5rem] text-right text-[13px] font-semibold', it.qty === 0 ? 'text-danger' : 'text-cover-deep'].join(' ')}>
                {it.qty === 0 ? 'หมด' : it.qty > 0 ? `เหลือ ${num(it.qty)}` : ''}
              </span>
            </li>
          ))}
        </ul>,
          document.body,
        )}
    </div>
  );
}

// ---------------------------------------------------------------- what an import did
/** Folded to one card: what was saved per supplier; the per-file list opens on a click. Files that failed stay in view. */
function ImportReport({ report, onClose }) {
  const [open, setOpen] = useState(false);
  const failed = report.files.filter((f) => f.error);
  const ok = report.files.filter((f) => !f.error);
  return (
    <div className="rounded-[10px] border border-seam-soft bg-paper text-[14px]" aria-label="ผลการนำเข้า">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown size={16} className={['shrink-0 transition-transform', open ? '' : '-rotate-90'].join(' ')} />
          <span className="font-semibold">
            นำเข้า {num(report.files.length)} ไฟล์
            {failed.length > 0 && <span className="text-danger"> · อ่านไม่ได้ {num(failed.length)}</span>}
          </span>
          <span className="text-[12px] text-mute">{open ? 'ซ่อนรายไฟล์' : 'ดูรายไฟล์'}</span>
        </button>
        <button type="button" onClick={onClose} className="btn btn-ghost min-h-7 px-1.5 py-0.5 text-mute" aria-label="ปิดผลการนำเข้า">
          <X size={15} />
        </button>
      </div>
      <ul className="grid gap-0.5 border-t border-seam-soft px-3 py-2 text-[13px]">
        {report.saved.map((s) => (
          <li key={s.supplier}>
            <span className="font-semibold text-cover-deep">{s.supplier}</span>
            <span className="text-mute">
              {' '}
              บันทึก {num(s.saved)} รายการ{s.replaced ? ` แทนของเดิม ${num(s.replaced)}` : ''}
              {s.brands.length ? ` (เฉพาะ ${s.brands.join(', ')})` : ''}
            </span>
          </li>
        ))}
        {failed.map((f) => (
          <li key={f.filename} className="text-danger">
            <span className="font-semibold">{f.filename}</span> · {f.error}
          </li>
        ))}
      </ul>
      {open && ok.length > 0 && (
        <ul className="max-h-64 overflow-auto border-t border-seam-soft px-3 py-1.5 text-[13px]">
          {ok.map((f) => (
            <li key={f.filename} className="flex gap-2 border-b border-seam-soft py-1 last:border-0">
              <span className="min-w-0 flex-1 truncate">{f.filename}</span>
              <span className="shrink-0 text-mute">
                → <span className="font-semibold text-cover-deep">{f.supplier}</span> ({f.how}) · {num(f.items)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the supplier box of the order sheet
/** Where a list under a box goes: fixed on the page (a card would clip it), below or else above. */
function useFloat(box, show, width = 360) {
  const [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    if (!show) return setPlace(null);
    const at = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const up = below < 220 && r.top > below;
      setPlace({
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        width: Math.max(r.width, width),
        ...(up ? { bottom: window.innerHeight - r.top + 4, maxHeight: r.top - 12 } : { top: r.bottom + 4, maxHeight: below }),
      });
    };
    at();
    window.addEventListener('scroll', at, true);
    window.addEventListener('resize', at);
    return () => (window.removeEventListener('scroll', at, true), window.removeEventListener('resize', at));
  }, [show, box, width]);
  return place;
}

/**
 * Every supplier to choose from, not only the ones matching what's in the box. When the line's
 * product is in someone's stock, those suppliers come first with their price, the cheapest marked.
 * @param {{supplier, price, qty, best?}[]} offers  see offersFor
 */
export function SupplierPicker({ value, onChange, suppliers, offers = [], onBlur, onKeyDown, ...rest }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [at, setAt] = useState(-1);
  const box = useRef();
  const list = useMemo(() => {
    const has = new Set(offers.map((o) => o.supplier.toLowerCase()));
    const rows = [...offers, ...suppliers.filter((s) => s && !has.has(s.toLowerCase())).map((s) => ({ supplier: s }))];
    const q = String(value ?? '').trim().toLowerCase();
    // only what was typed narrows it; a name already in the box shows everyone
    return typed && q ? rows.filter((r) => r.supplier.toLowerCase().includes(q)) : rows;
  }, [offers, suppliers, value, typed]);
  const show = open && list.length > 0;
  const place = useFloat(box, show);
  useEffect(() => setAt(-1), [value, open]);
  const take = (s) => {
    onChange(s);
    setOpen(false);
    setTyped(false);
  };
  const key = (e) => {
    if (show && e.key === 'ArrowDown') return e.preventDefault(), setAt((i) => (i + 1) % list.length);
    if (show && e.key === 'ArrowUp') return e.preventDefault(), setAt((i) => (i - 1 + list.length) % list.length);
    if (show && e.key === 'Enter' && at >= 0) return e.preventDefault(), take(list[at].supplier);
    if (e.key === 'Escape') setOpen(false);
    onKeyDown?.(e);
  };
  return (
    <div className="relative">
      <input
        ref={box}
        value={value}
        onChange={(e) => (onChange(e.target.value), setTyped(true), setOpen(true))}
        onFocus={() => (setOpen(true), setTyped(false))}
        onClick={() => setOpen(true)}
        onBlur={(e) => (setTimeout(() => setOpen(false), 150), onBlur?.(e))}
        onKeyDown={key}
        role="combobox"
        aria-expanded={show}
        autoComplete="off"
        className="field w-full py-1.5 pr-7"
        {...rest}
      />
      <ChevronDown size={15} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-mute" />
      {show &&
        place &&
        createPortal(
          <ul role="listbox" style={{ position: 'fixed', ...place, maxHeight: Math.min(place.maxHeight, 360) }} className="z-50 overflow-y-auto rounded-[12px] border border-seam bg-paper p-1 font-sans text-[15px] text-ink shadow-lg">
            {list.map((o, i) => (
              <li
                key={o.supplier}
                role="option"
                aria-selected={i === at}
                onMouseDown={(e) => (e.preventDefault(), take(o.supplier))}
                onMouseEnter={() => setAt(i)}
                className={[
                  'flex cursor-pointer items-center gap-2 rounded-[8px] px-3 py-1.5',
                  i === at ? 'bg-sage-soft' : '',
                  o.price !== undefined && i === offers.length - 1 && list.length > offers.length && !typed ? 'mb-1 border-b border-seam-soft' : '',
                ].join(' ')}
              >
                <span className={['min-w-0 flex-1 truncate', o.supplier.toLowerCase() === String(value).toLowerCase() ? 'font-semibold' : ''].join(' ')}>{o.supplier}</span>
                {o.best && <span className="rounded-full bg-ok/10 px-1.5 text-[12px] font-semibold text-ok">ถูกสุด</span>}
                {o.price !== undefined && <span className="num text-[13px] text-mute">{o.price === null ? 'มีรุ่นนี้' : `ส่ง ${money(o.price)}`}</span>}
                {o.qty === 0 && <span className="text-[12px] text-danger">หมด</span>}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
