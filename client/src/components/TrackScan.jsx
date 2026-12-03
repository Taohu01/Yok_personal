// Tracking numbers from a picture of the courier sheet: read (OCR on the server), check, save.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, ClipboardPaste, ImageUp, LoaderCircle, ScanText, Check, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { num, thaiShort } from '../lib/thai.js';

export const SCAN_ACCEPT = 'image/png,image/jpeg,image/webp,image/bmp,.xlsx,.xls,.csv';
export const isScanFile = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp|xlsx|xls|csv)$/i.test(f.name);

/** Image files on the clipboard of a paste event. */
export function pastedImages(e) {
  return [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type));
}

const CHIP = {
  sure: { label: 'ตรงสาขา', cls: 'bg-ok-soft text-ok' },
  guess: { label: 'เดา ตรวจอีกที', cls: 'bg-gold-soft text-warn' },
  unknown: { label: 'เลือกสาขาเอง', cls: 'bg-danger-soft text-danger' },
  exists: { label: 'มีแล้ว', cls: 'bg-wash-deep text-mute' },
  picked: { label: 'เลือกแล้ว', cls: 'bg-cover/10 text-cover-deep' },
  skip: { label: 'ข้าม', cls: 'bg-wash-deep text-mute' },
};

const stampDay = (t) => (t ? thaiShort(t.slice(0, 10)) : '');

export default function TrackScan({ files: firstFiles, onClose, onSaved }) {
  const { toast } = useStore();
  const [phase, setPhase] = useState(firstFiles?.length ? 'reading' : 'pick');
  const [result, setResult] = useState(null); // { pending, shipments }
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = useRef();
  const started = useRef(false);

  const read = useCallback(
    async (files) => {
      const list = [...files].filter(isScanFile);
      if (!list.length) return setError('ใช้ได้เฉพาะรูป (PNG, JPG) หรือไฟล์ Excel / CSV');
      setPhase('reading');
      setError('');
      try {
        const r = await api.scanTracking(list);
        setResult({ pending: r.pending, shipments: r.shipments });
        setRows(r.rows.map((x) => ({ ...x, picked: false })));
        if (r.errors?.length) toast(`อ่านไม่ได้: ${r.errors.map((e) => e.filename).join(', ')}`, 'error');
        setPhase('review');
      } catch (e) {
        setError(e.message);
        setPhase('pick');
      }
    },
    [toast],
  );

  useEffect(() => {
    if (started.current || !firstFiles?.length) return;
    started.current = true;
    read(firstFiles);
  }, [firstFiles, read]);

  // Ctrl+V a screenshot while the panel is open
  useEffect(() => {
    const onPaste = (e) => {
      if (phase === 'reading' || saving) return;
      const imgs = pastedImages(e);
      if (!imgs.length) return;
      e.preventDefault();
      read(imgs);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [phase, saving, read]);

  const setRow = (i, patch) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toSave = rows.filter((r) => r.target && r.status !== 'exists');
  const count = (s) => rows.filter((r) => r.status === s).length;

  async function save() {
    setSaving(true);
    setError('');
    try {
      const r = await api.applyScan(rows.filter((x) => x.status !== 'exists').map(({ tracking, name, target }) => ({ tracking, name, target })));
      onSaved(r.view);
      const made = r.done.filter((d) => d.kind === 'new').length;
      const added = r.done.filter((d) => d.kind === 'added').length;
      const parts = [`บันทึก ${num(r.done.reduce((n, d) => n + d.count, 0))} เลข`];
      if (made) parts.push(`รอบส่งใหม่ ${made} สาขา`);
      if (added) parts.push(`เพิ่มเข้ารอบเดิม ${added} สาขา`);
      if (r.errors.length) {
        setError(r.errors.join(' · '));
        toast(parts.join(' · '), 'ok');
        return;
      }
      toast(parts.join(' · '), 'ok');
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="leaf rise mb-5 overflow-hidden" aria-label="สแกนเลขพัสดุจากรูป">
      <header className="flex items-start gap-3 border-b border-seam-soft px-5 py-4">
        <ScanText size={22} className="mt-0.5 shrink-0 text-cover-deep" />
        <div className="min-w-0 flex-1">
          <h2 className="font-stamp text-[17px] font-bold text-cover-deep">สแกนเลขพัสดุจากรูป</h2>
          <p className="text-sm text-mute">รูปตาราง สาขา · จำนวน · เลขพัสดุ · ขนส่ง (ภาพหน้าจอหรือรูปถ่ายตรง ๆ) หรือไฟล์ Excel / CSV ระบบจับคู่สาขากับใบ Inv ที่รอเลขให้</p>
        </div>
        <button type="button" className="btn btn-ghost min-h-9 px-2 py-1" onClick={onClose} aria-label="ปิด" disabled={saving}>
          <X size={18} />
        </button>
      </header>

      {phase === 'pick' && (
        <div className="p-5">
          <button
            type="button"
            onClick={() => input.current.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              read(e.dataTransfer.files);
            }}
            className="flex w-full flex-col items-center gap-3 rounded-[10px] border-2 border-dashed border-seam bg-wash/50 px-6 py-10 text-center hover:border-cover-deep"
          >
            <ImageUp size={30} className="text-cover-deep" />
            <span className="font-semibold text-cover-deep">เลือกรูป หรือลากรูปมาวางที่นี่</span>
            <span className="flex items-center gap-1.5 text-sm text-mute">
              <ClipboardPaste size={15} /> แคปหน้าจอแล้วกด Ctrl+V ได้เลย
            </span>
          </button>
          {error && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-danger">
              <CircleAlert size={18} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <input ref={input} type="file" accept={SCAN_ACCEPT} multiple className="sr-only" tabIndex={-1} onChange={(e) => (read(e.target.files), (e.target.value = ''))} />
        </div>
      )}

      {phase === 'reading' && (
        <div className="flex items-center gap-3 px-5 py-10 text-mute" aria-busy="true">
          <LoaderCircle size={22} className="animate-spin text-cover-deep" />
          <span>
            <span className="block font-semibold text-ink">กำลังอ่านรูป…</span>
            <span className="text-sm">ครั้งแรกอาจนานกว่าปกติ เพราะต้องโหลดข้อมูลภาษาไทย (ครั้งเดียว)</span>
          </span>
        </div>
      )}

      {phase === 'review' && result && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
            <span className="font-semibold">อ่านได้ {num(rows.length)} เลข</span>
            {count('sure') > 0 && <span className="text-ok">ตรงสาขา {count('sure')}</span>}
            {count('guess') > 0 && <span className="text-warn">เดา {count('guess')}</span>}
            {count('unknown') > 0 && <span className="text-danger">ต้องเลือกสาขาเอง {count('unknown')}</span>}
            {count('exists') > 0 && <span className="text-mute">มีอยู่แล้ว {count('exists')}</span>}
            <span className="text-mute">ตรวจเลขพัสดุกับรูปอีกครั้งก่อนบันทึก</span>
          </div>
          <div className="overflow-x-auto border-t border-seam-soft">
            <table className="w-full min-w-[720px] text-[14px]">
              <thead className="bg-wash/60 text-left text-[13px] text-mute">
                <tr>
                  <th className="w-10 px-3 py-2 text-center font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">ชื่อในรูป</th>
                  <th className="px-3 py-2 font-semibold">เลขพัสดุ</th>
                  <th className="px-3 py-2 font-semibold">บันทึกให้สาขา</th>
                  <th className="px-3 py-2 font-semibold">ผล</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const chip = r.status === 'exists' ? CHIP.exists : !r.target ? (r.picked ? CHIP.skip : CHIP.unknown) : r.picked ? CHIP.picked : CHIP[r.status] || CHIP.sure;
                  return (
                    <tr key={i} className={['border-t border-seam-soft', r.status === 'exists' ? 'text-mute' : ''].join(' ')}>
                      <td className="num px-3 py-1.5 text-center text-mute">{i + 1}</td>
                      <td className="px-3 py-1.5">
                        {r.name || <span className="text-faint">—</span>}
                        {r.qty > 1 && <span className="num text-mute"> · {r.qty} กล่อง</span>}
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          value={r.tracking}
                          onChange={(e) => setRow(i, { tracking: e.target.value.toUpperCase().replace(/\s/g, '') })}
                          disabled={r.status === 'exists'}
                          aria-label={`เลขพัสดุแถว ${i + 1}`}
                          className="field num w-40 py-1 text-[14px]"
                          spellCheck={false}
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          value={r.target}
                          disabled={r.status === 'exists'}
                          onChange={(e) => setRow(i, { target: e.target.value, picked: true })}
                          aria-label={`สาขาของเลข ${r.tracking}`}
                          className="field max-w-[280px] py-1 text-[14px]"
                        >
                          <option value="">— ไม่บันทึก —</option>
                          {result.pending.length > 0 && (
                            <optgroup label="รอเลขพัสดุ (รอบส่งใหม่)">
                              {result.pending.map((p) => (
                                <option key={p.target} value={p.target}>
                                  {p.customer_name || 'ไม่ระบุสาขา'}
                                  {p.customer_no ? ` (${p.customer_no})` : ''} · {p.invoices} ใบ
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {result.shipments.length > 0 && (
                            <optgroup label="เพิ่มเข้ารอบส่งที่มีอยู่">
                              {result.shipments.map((s) => (
                                <option key={s.target} value={s.target}>
                                  {s.customer_name || 'ไม่ระบุสาขา'} · ส่ง {stampDay(s.created_at)}
                                  {s.parcels ? ` · ${s.parcels} กล่อง` : ''}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                      </td>
                      <td className="px-3 py-1.5">
                        <span className={['inline-block rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', chip.cls].join(' ')} title={r.why || ''}>
                          {chip.label}
                        </span>
                        {r.status === 'exists' && <span className="ml-2 text-[13px]">{r.why}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-2 px-5 pt-3 text-danger">
              <CircleAlert size={18} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <footer className="flex flex-wrap items-center gap-2 px-5 py-4">
            <button type="button" className="btn btn-primary" disabled={saving || !toSave.length} onClick={save}>
              {saving ? <LoaderCircle size={18} className="animate-spin" /> : <Check size={18} />}
              บันทึก {num(toSave.length)} เลข
            </button>
            <button type="button" className="btn btn-outline" disabled={saving} onClick={() => (setPhase('pick'), setRows([]), setError(''))}>
              สแกนรูปอื่น
            </button>
            <span className="text-sm text-mute">เลขของสาขาเดียวกันรวมเป็นรอบส่งเดียว · ชื่อที่เลือกเองจะจำไว้ใช้ครั้งหน้า</span>
          </footer>
        </>
      )}
    </section>
  );
}
