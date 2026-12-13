// ปิดเคส: screenshots of the POS contract page are read into the customer's name and the branch that
// made the contract; the user checks them, writes why the case was closed, and saves.
// The pictures stay in this browser only (shown while checking), they are not uploaded for keeps.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, FileSpreadsheet, ImageUp, LoaderCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { num, thaiShort, todayISO } from '../lib/thai.js';
import { Reveal, SkeletonLeaf } from '../components/motion.jsx';
import { PageHeader, SearchBox, Segmented, Strip } from '../components/ui.jsx';
import { ThaiDateInput } from '../components/ThaiDate.jsx';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/bmp';
const REASONS = ['ติดต่อไม่ได้', 'ลูกค้าผ่อนกับที่อื่นแล้ว', 'ลูกค้าขอยกเลิก'];
const isPic = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp)$/i.test(f.name);
let seq = 0;

/**
 * A screenshot made ready for OCR: about 4000 px wide (small bold Thai names read badly at screen
 * size), grey, a little more contrast. Only the copy sent to be read; the preview keeps the original.
 */
async function forOcr(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(3, 4000 / bmp.width);
    if (k <= 1.1) return file;
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.filter = 'grayscale(1) contrast(1.3)';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    return blob ? new File([blob], `${(file.name || 'shot').replace(/\.\w+$/, '')}.png`, { type: 'image/png' }) : file;
  } catch {
    return file;
  }
}

/** Quick reasons: a tap puts the phrase in (or takes it out again). */
function ReasonChips({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {REASONS.map((r) => {
        const on = value.split(/\s*·\s*|\n/).includes(r);
        return (
          <button
            key={r}
            type="button"
            aria-pressed={on}
            onClick={() =>
              onChange(
                on
                  ? value
                      .split(/\s*·\s*/)
                      .filter((x) => x !== r)
                      .join(' · ')
                  : value.trim()
                    ? `${value.trim()} · ${r}`
                    : r,
              )
            }
            className={['rounded-full border px-2.5 py-0.5 text-[13px]', on ? 'border-cover bg-cover text-cover-ink' : 'border-seam bg-paper text-mute hover:bg-wash'].join(' ')}
          >
            {r}
          </button>
        );
      })}
    </div>
  );
}

/** One screenshot being checked: everyone read from it, one row each (name + branch). */
function ShotGroup({ g, onChange, onRemove }) {
  const setRow = (key, patch) => onChange({ ...g, rows: g.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });
  return (
    <li className="leaf grid gap-3 p-3 sm:grid-cols-[150px_1fr]">
      <a href={g.url} target="_blank" rel="noreferrer" className="block self-start overflow-hidden rounded-lg border border-seam-soft bg-wash" title="เปิดรูปเต็ม">
        <img src={g.url} alt={`รูปที่แคป ${g.file}`} className="max-h-[150px] w-full object-cover object-top" />
      </a>
      <div className="grid min-w-0 content-start gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] text-faint">
            {g.file}
            {!g.reading && <span className="num"> · {g.rows.length} คน</span>}
          </span>
          <button type="button" className="btn btn-ghost min-h-8 px-1.5 py-1" onClick={onRemove} aria-label={`ไม่เอารูป ${g.file}`} title="ไม่เอารูปนี้">
            <X size={17} />
          </button>
        </div>
        {g.reading ? (
          <p className="flex items-center gap-2 text-mute">
            <LoaderCircle size={17} className="animate-spin" /> กำลังอ่านรูป…
          </p>
        ) : (
          <>
            {g.error && <p className="rounded-lg bg-danger-soft px-3 py-1.5 text-[13px] text-danger">{g.error}</p>}
            {!g.error && !g.rows.length && <p className="rounded-lg bg-gold-soft px-3 py-1.5 text-[13px]">หาชื่อลูกค้าในรูปนี้ไม่เจอ กด "เพิ่มคน" แล้วพิมพ์เองได้</p>}
            {g.rows.map((r, i) => (
              <div key={r.key} className="grid grid-cols-[24px_1fr_1fr_auto] items-center gap-2">
                <span className="num text-right text-[13px] text-faint">{i + 1}</span>
                <input
                  className={['field py-1.5', r.name.trim() ? '' : 'ring-2 ring-gold'].join(' ')}
                  value={r.name}
                  onChange={(e) => setRow(r.key, { name: e.target.value })}
                  placeholder="ชื่อ นามสกุล"
                  aria-label={`ชื่อลูกค้า คนที่ ${i + 1}`}
                />
                <input
                  className={['field py-1.5', r.branch.trim() ? '' : 'ring-2 ring-gold'].join(' ')}
                  list="closed-branches"
                  value={r.branch}
                  onChange={(e) => setRow(r.key, { branch: e.target.value })}
                  placeholder="สาขาที่ออกสัญญา"
                  aria-label={`สาขาที่ออกสัญญา คนที่ ${i + 1}`}
                />
                <button type="button" className="btn btn-ghost min-h-8 px-1.5 py-1" onClick={() => onChange({ ...g, rows: g.rows.filter((x) => x.key !== r.key) })} aria-label={`เอา ${r.name || `คนที่ ${i + 1}`} ออก`}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost min-h-8 w-fit px-2 py-1 text-[13px]" onClick={() => onChange({ ...g, rows: [...g.rows, { key: ++seq, name: '', branch: '' }] })}>
              <Plus size={15} /> เพิ่มคน
            </button>
          </>
        )}
      </div>
    </li>
  );
}

const caseText = (c) => [`ปิดเคส ${c.name}`, c.branch && `สาขา ${c.branch}`, `วันที่ ${thaiShort(c.closed_date)}`, c.reason && `หมายเหตุ: ${c.reason}`].filter(Boolean).join('\n');

/** A saved case: the reason can be edited in place. */
function ClosedCard({ c, branches, onSaved, onDelete }) {
  const { toast } = useStore();
  const [edit, setEdit] = useState(null);
  const save = async () => {
    try {
      onSaved(await api.updateClosedCase(c.id, edit));
      setEdit(null);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const quick = async (reason) => {
    try {
      onSaved(await api.updateClosedCase(c.id, { reason }));
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(caseText(c));
      toast('คัดลอกแล้ว', 'ok');
    } catch {
      toast('คัดลอกไม่ได้', 'error');
    }
  };
  if (edit)
    return (
      <li className="leaf grid gap-2.5 p-4 ring-3 ring-gold">
        <input className="field font-semibold" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label="ชื่อลูกค้า" />
        <input className="field" list="closed-branches" value={edit.branch} onChange={(e) => setEdit({ ...edit, branch: e.target.value })} aria-label="สาขาที่ออกสัญญา" placeholder="สาขาที่ออกสัญญา" />
        <ReasonChips value={edit.reason} onChange={(reason) => setEdit({ ...edit, reason })} />
        <textarea className="field min-h-[72px]" value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} aria-label="หมายเหตุ" autoFocus />
        <div className="flex flex-wrap items-center gap-2">
          <ThaiDateInput value={edit.closed_date} onChange={(v) => v && setEdit({ ...edit, closed_date: v })} label="วันที่ปิดเคส" max={todayISO()} />
          <span className="ml-auto flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setEdit(null)}>
              ยกเลิก
            </button>
            <button type="button" className="btn btn-primary" onClick={save}>
              <Check size={17} /> บันทึก
            </button>
          </span>
        </div>
        <datalist id="closed-branches">
          {branches.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
      </li>
    );
  return (
    <li className="leaf flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-bold">{c.name}</p>
          <p className="text-[14px] text-mute">
            {c.branch || 'ไม่ระบุสาขา'} · <span className="num">ปิด {thaiShort(c.closed_date)}</span>
          </p>
        </div>
        <span className="flex shrink-0 gap-0.5">
          <button type="button" className="btn btn-ghost min-h-8 px-1.5 py-1" onClick={copy} aria-label={`คัดลอกเคส ${c.name}`} title="คัดลอกไปส่ง LINE">
            <Copy size={16} />
          </button>
          <button
            type="button"
            className="btn btn-ghost min-h-8 px-1.5 py-1"
            onClick={() => setEdit({ name: c.name, branch: c.branch, reason: c.reason, closed_date: c.closed_date })}
            aria-label={`แก้ไขเคส ${c.name}`}
            title="แก้ไข"
          >
            <Pencil size={16} />
          </button>
          <button type="button" className="btn btn-ghost min-h-8 px-1.5 py-1 text-danger" onClick={onDelete} aria-label={`ลบเคส ${c.name}`} title="ลบ">
            <Trash2 size={16} />
          </button>
        </span>
      </div>
      {c.reason ? (
        <p className="rounded-lg bg-wash px-3 py-2 text-[14px] whitespace-pre-wrap">{c.reason}</p>
      ) : (
        <div className="grid gap-1.5 rounded-lg bg-gold-soft px-3 py-2">
          <span className="text-[13px] font-semibold">ยังไม่ใส่เหตุผล · กดเลือก หรือกดดินสอเพื่อพิมพ์เอง</span>
          <ReasonChips value="" onChange={(reason) => quick(reason)} />
        </div>
      )}
    </li>
  );
}

export default function ClosedCasesPage() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState(false);
  const [branch, setBranch] = useState('all');
  const [noReason, setNoReason] = useState(false);
  const [q, setQ] = useState('');
  const [closedOn, setClosedOn] = useState(todayISO());
  const input = useRef();

  const load = useCallback(async () => {
    try {
      setData(await api.closedCases());
    } catch (e) {
      toast(e.message, 'error');
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const read = useCallback(
    async (files) => {
      const list = [...files].filter(isPic);
      if (!list.length) return toast('เลือกรูปที่แคปจากหน้าจอ POS (PNG / JPG)', 'error');
      const fresh = list.map((f) => ({ key: ++seq, file: f.name || 'รูปที่วาง', url: URL.createObjectURL(f), rows: [], reading: true }));
      setDrafts((d) => [...d, ...fresh]);
      // one picture per request, two at a time: each shows as soon as it is read, and one bad
      // picture does not hold up (or fail) the rest
      const done = (key, patch) => setDrafts((d) => d.map((x) => (x.key === key ? { ...x, ...patch, reading: false } : x)));
      let next = 0;
      const worker = async () => {
        while (next < list.length) {
          const i = next++;
          try {
            const { results } = await api.readClosedCases([await forOcr(list[i])]);
            const r = results[0] || {};
            done(fresh[i].key, { error: r.error, rows: (r.cases || []).map((c) => ({ key: ++seq, name: c.name || '', branch: c.branch || '' })) });
          } catch (e) {
            done(fresh[i].key, { error: e.message });
          }
        }
      };
      await Promise.all([worker(), worker()]);
    },
    [toast],
  );

  // Ctrl+V a screenshot anywhere on the page
  useEffect(() => {
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files || [])].filter(isPic);
      if (!files.length) return;
      e.preventDefault();
      read(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [read]);

  const dropDraft = (key) =>
    setDrafts((d) => {
      const x = d.find((y) => y.key === key);
      if (x) URL.revokeObjectURL(x.url);
      return d.filter((y) => y.key !== key);
    });

  const saveAll = async () => {
    const ready = drafts.filter((d) => !d.reading);
    const rows = ready.flatMap((d) => d.rows);
    if (!rows.length) return toast('ยังไม่มีรายชื่อให้บันทึก', 'error');
    if (rows.some((r) => !r.name.trim())) return toast('ยังมีแถวที่ไม่มีชื่อลูกค้า ใส่ชื่อหรือลบแถวนั้นออก', 'error');
    setSaving(true);
    try {
      const { cases } = await api.addClosedCases(rows.map((r) => ({ name: r.name, branch: r.branch, reason: '', closed_date: closedOn })));
      ready.forEach((d) => URL.revokeObjectURL(d.url));
      setDrafts((d) => d.filter((x) => x.reading));
      setData((x) => ({ ...x, cases: [...cases, ...x.cases].sort((a, b) => b.closed_date.localeCompare(a.closed_date) || a.id - b.id) }));
      toast(`บันทึกปิดเคสแล้ว ${cases.length} ราย · ใส่เหตุผลได้ที่การ์ดด้านล่าง`, 'ok');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (c) => {
    if (!window.confirm(`ลบเคสของ ${c.name}?`)) return;
    try {
      await api.deleteClosedCase(c.id);
      setData((x) => ({ ...x, cases: x.cases.filter((y) => y.id !== c.id) }));
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const cases = data?.cases || [];
  const branches = data?.branches || [];
  const usedBranches = useMemo(() => [...new Set(cases.map((c) => c.branch).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), [cases]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return cases.filter(
      (c) => (branch === 'all' || c.branch === branch) && (!noReason || !c.reason.trim()) && (!needle || [c.name, c.branch, c.reason].join(' ').toLowerCase().includes(needle)),
    );
  }, [cases, branch, noReason, q]);
  const waiting = cases.filter((c) => !c.reason.trim()).length;
  const people = drafts.reduce((n, d) => n + d.rows.length, 0);
  const today = data?.today || todayISO();
  const month = today.slice(0, 7);

  return (
    <div
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes('Files')) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget) || setDrag(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDrag(false);
        read(e.dataTransfer.files);
      }}
      className={drag ? 'rounded-[16px] outline-2 outline-offset-4 outline-cover outline-dashed' : ''}
    >
      <PageHeader title="ปิดเคส" sub="แคปหน้าจอ POS แล้ววาง (Ctrl+V) ลากมาวาง หรือเลือกรูป (ทีละหลายรูปได้) · รูปเดียวมีหลายคนได้ ระบบอ่านชื่อลูกค้ากับสาขาให้ บันทึกก่อนแล้วค่อยใส่เหตุผลทีหลัง">
        <button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>
          <ImageUp size={18} />
          นำเข้ารูปภาพ
        </button>
        <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} onChange={(e) => (read(e.target.files), (e.target.value = ''))} />
      </PageHeader>

      {drafts.length > 0 && (
        <section aria-label="รอตรวจก่อนบันทึก" className="mb-6">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-stamp text-[17px] font-bold text-cover-deep">
              รอตรวจก่อนบันทึก{' '}
              <span className="num text-[14px] font-normal text-mute">
                {drafts.length} รูป · {people} คน
              </span>
            </h2>
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] text-mute">วันที่ปิดเคส</span>
              <ThaiDateInput value={closedOn} onChange={(v) => v && setClosedOn(v)} label="วันที่ปิดเคส" max={todayISO()} />
              <button type="button" className="btn btn-primary" onClick={saveAll} disabled={saving || !people || drafts.some((d) => d.reading)}>
                {saving ? <LoaderCircle size={18} className="animate-spin" /> : <Check size={18} />}
                บันทึกปิดเคส {people} ราย
              </button>
            </span>
          </div>
          <p className="mb-2.5 text-[13px] text-faint">ตรวจชื่อกับสาขาให้ตรงกับรูป ช่องที่มีกรอบเหลืองคืออ่านไม่ออก · เหตุผลค่อยใส่ทีหลังที่การ์ดด้านล่าง</p>
          <ul className="grid gap-3">
            {drafts.map((d) => (
              <ShotGroup key={d.key} g={d} onChange={(x) => setDrafts((all) => all.map((y) => (y.key === x.key ? x : y)))} onRemove={() => dropDraft(d.key)} />
            ))}
          </ul>
          <datalist id="closed-branches">
            {branches.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </section>
      )}

      <Reveal ready={data !== null} skeleton={<SkeletonLeaf rows={4} />}>
        {cases.length === 0 ? (
          drafts.length === 0 && (
            <button type="button" onClick={() => input.current?.click()} className="leaf flex w-full flex-col items-center gap-2 border-dashed p-10 text-center text-mute hover:bg-wash">
              <ImageUp size={34} className="text-cover" />
              <span className="text-[17px] font-semibold text-ink">ยังไม่มีเคสที่ปิด · วางรูปที่แคป (Ctrl+V) ลากมาวาง หรือกดเพื่อเลือกรูป (เลือกหลายรูปพร้อมกันได้)</span>
              <span>แคปหน้ารายละเอียดสัญญาใน POS ให้เห็นชื่อลูกค้าและสาขา</span>
            </button>
          )
        ) : (
          <>
            <Strip
              cells={[
                { label: 'ปิดเคสทั้งหมด', value: `${num(cases.length)} ราย`, tone: 'cover' },
                { label: 'เดือนนี้', value: `${num(cases.filter((c) => c.closed_date.startsWith(month)).length)} ราย` },
                { label: 'วันนี้', value: `${num(cases.filter((c) => c.closed_date === today).length)} ราย` },
                { label: 'ยังไม่ใส่เหตุผล', value: `${num(waiting)} ราย` },
              ]}
            />
            <div className="mb-4 flex flex-wrap items-center gap-2.5">
              <Segmented
                label="แสดง"
                size="sm"
                value={noReason ? 'wait' : 'all'}
                onChange={(v) => setNoReason(v === 'wait')}
                options={[
                  { value: 'all', label: 'ทั้งหมด', count: cases.length },
                  { value: 'wait', label: 'ยังไม่ใส่เหตุผล', count: waiting },
                ]}
              />
              {usedBranches.length > 1 && (
                <select value={branch} onChange={(e) => setBranch(e.target.value)} className="field w-auto py-1.5" aria-label="สาขา">
                  <option value="all">ทุกสาขา</option>
                  {usedBranches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <SearchBox value={q} onChange={setQ} placeholder="ค้นชื่อ สาขา หมายเหตุ" icon={Search} />
                {shown.length > 0 && (
                  <a
                    className="btn btn-outline min-h-9 py-1"
                    href={`/api/closed-cases/export.xlsx?${new URLSearchParams({ ...(branch !== 'all' && { branch }), ...(noReason && { wait: '1' }), ...(q.trim() && { q: q.trim() }) })}`}
                    download
                    title="ส่งออกรายการที่แสดงอยู่ตอนนี้ (ตามตัวกรอง)"
                  >
                    <FileSpreadsheet size={17} />
                    ส่งออก Excel{shown.length < cases.length ? ` (${shown.length} ราย)` : ''}
                  </a>
                )}
              </div>
            </div>
            {shown.length === 0 ? (
              <p className="leaf p-6 text-center text-mute">ไม่พบรายการตามที่ค้น/กรอง</p>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {shown.map((c) => (
                  <ClosedCard key={c.id} c={c} branches={branches} onSaved={(x) => setData((d) => ({ ...d, cases: d.cases.map((y) => (y.id === x.id ? x : y)) }))} onDelete={() => remove(c)} />
                ))}
              </ul>
            )}
            <p className="mt-3 text-[13px] text-faint">
              แสดง <span className="num">{shown.length}</span> จาก <span className="num">{cases.length}</span> ราย · รูปที่แคปไม่ถูกเก็บไว้ เก็บแค่ชื่อ สาขา วันที่ และหมายเหตุ
            </p>
          </>
        )}
      </Reveal>
    </div>
  );
}
