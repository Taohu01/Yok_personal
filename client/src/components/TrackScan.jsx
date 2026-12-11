// Tracking numbers from the courier sheet: a picture (OCR on the server), an Excel / CSV file,
// or cells copied from Excel and pasted. Read, check, drop unwanted rows, save.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, ClipboardPaste, ImageUp, LoaderCircle, ScanText, Check, Trash2, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useOpened } from './motion.jsx';
import { num, thaiShort, todayISO } from '../lib/thai.js';
import { firstDay } from '../lib/trackFilter.js';

export const SCAN_ACCEPT = 'image/png,image/jpeg,image/webp,image/bmp,.xlsx,.xls,.csv';
export const isScanFile = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp|xlsx|xlsm|xls|csv|txt)$/i.test(f.name);
const isPicture = (f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|bmp)$/i.test(f.name);
const PASTED = 'วางจากตาราง.txt';

/**
 * What a paste event brings to scan. Cells copied from Excel come as text (Excel also puts a picture
 * of them on the clipboard; the text is exact, so it wins); otherwise a screenshot.
 * Text pasted into a box on the page is left alone.
 */
export function pastedFiles(e) {
  const text = e.clipboardData?.getData('text/plain') || '';
  const typing = e.target?.closest?.('input, textarea, select, [contenteditable="true"]');
  if (text && !typing && /\d{10,16}/.test(text)) return [new File([text], PASTED, { type: 'text/plain' })];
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
  const opened = useOpened();
  const [phase, setPhase] = useState(firstFiles?.length ? 'reading' : 'pick');
  const [result, setResult] = useState(null); // { pending, shipments }
  const [rows, setRows] = useState([]);
  const [day, setDay] = useState('all'); // which day of the sheet to save: 'all', '' (no date) or YYYY-MM-DD
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ocr, setOcr] = useState(false); // a picture is being read (slower than a spreadsheet)
  const [preview, setPreview] = useState(''); // object URL of the picture being read
  const scanned = useRef();
  const input = useRef();
  const started = useRef(false);

  const read = useCallback(
    async (files) => {
      const list = [...files].filter(isScanFile);
      if (!list.length) return setError('ใช้ได้เฉพาะรูป (PNG, JPG) หรือไฟล์ Excel / CSV');
      setOcr(list.some(isPicture));
      const pic = list.find(isPicture);
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return pic ? URL.createObjectURL(pic) : '';
      });
      setPhase('reading');
      setError('');
      try {
        const r = await api.scanTracking(list);
        setResult({ pending: r.pending, shipments: r.shipments });
        setRows(r.rows.map((x, i) => ({ ...x, picked: false, uid: `${Date.now()}-${i}` })));
        setDay(firstDay(r.rows, todayISO()));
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

  // while OCR reads the picture, a scan band sweeps over it (transitions-ui-generation `scan`);
  // the runtime is loaded only the first time a picture is read
  useEffect(() => {
    if (phase !== 'reading' || !preview) return undefined;
    let run;
    let gone = false;
    (async () => {
      const img = scanned.current?.querySelector('img');
      try {
        await img?.decode();
        await document.fonts.ready;
        const { scan } = await import('../lib/vendor/ui-generation.js');
        if (!gone && scanned.current) run = scan(scanned.current);
      } catch {
        /* the picture still shows; only the effect is skipped */
      }
    })();
    return () => {
      gone = true;
      run?.cancel();
    };
  }, [phase, preview]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  // Ctrl+V a screenshot, or cells copied from Excel, while the panel is open
  useEffect(() => {
    const onPaste = (e) => {
      if (phase === 'reading' || saving) return;
      const got = pastedFiles(e);
      if (!got.length) return;
      e.preventDefault();
      read(got);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [phase, saving, read]);

  const setRow = (uid, patch) => setRows((list) => list.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  const dropRow = (uid) => setRows((list) => list.filter((r) => r.uid !== uid));
  // the days in the sheet, newest first, with how many numbers each has
  const days = useMemo(() => {
    const n = new Map();
    for (const r of rows) n.set(r.day || '', (n.get(r.day || '') || 0) + 1);
    return [...n].sort(([a], [b]) => (!a ? 1 : !b ? -1 : b.localeCompare(a)));
  }, [rows]);
  const shown = day === 'all' ? rows : rows.filter((r) => (r.day || '') === day);
  const toSave = shown.filter((r) => r.target && r.status !== 'exists');
  const count = (s) => shown.filter((r) => r.status === s).length;
  const today = todayISO();

  async function save() {
    setSaving(true);
    setError('');
    try {
      const r = await api.applyScan(shown.filter((x) => x.status !== 'exists').map(({ tracking, name, target }) => ({ tracking, name, target })));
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
    <section className="leaf t-panel-slide mb-5 overflow-hidden" data-open={opened} aria-label="เพิ่มเลขพัสดุจากรูปหรือ Excel">
      <header className="flex items-start gap-3 border-b border-seam-soft px-5 py-4">
        <ScanText size={22} className="mt-0.5 shrink-0 text-cover-deep" />
        <div className="min-w-0 flex-1">
          <h2 className="font-stamp text-[17px] font-bold text-cover-deep">เพิ่มเลขพัสดุจากรูปหรือ Excel</h2>
          <p className="text-sm text-mute">ตาราง สาขา · จำนวน · เลขพัสดุ · ขนส่ง จากไฟล์ Excel / CSV, เซลล์ที่คัดลอกจาก Excel หรือรูป (ภาพหน้าจอหรือรูปถ่ายตรง ๆ) ระบบจับคู่สาขากับใบ Inv ที่รอเลขให้</p>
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
            <span className="font-semibold text-cover-deep">เลือกไฟล์ Excel / CSV หรือรูป หรือลากมาวางที่นี่</span>
            <span className="flex items-center gap-1.5 text-sm text-mute">
              <ClipboardPaste size={15} /> คัดลอกเซลล์จาก Excel หรือแคปหน้าจอ แล้วกด Ctrl+V ได้เลย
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

      {phase === 'reading' && preview && (
        <div className="px-5 pt-5">
          <div ref={scanned} className="mx-auto w-fit overflow-hidden rounded-[12px] border border-seam bg-paper">
            <img src={preview} alt="รูปที่กำลังอ่าน" className="block max-h-[300px] w-auto max-w-full object-contain" />
          </div>
        </div>
      )}
      {phase === 'reading' && (
        <div className="flex items-center gap-3 px-5 py-10 text-mute" aria-busy="true">
          <LoaderCircle size={22} className="animate-spin text-cover-deep" />
          <span>
            <span className="block font-semibold text-ink">{ocr ? 'กำลังอ่านรูป…' : 'กำลังอ่านไฟล์…'}</span>
            {ocr && <span className="text-sm">ครั้งแรกอาจนานกว่าปกติ เพราะต้องโหลดข้อมูลภาษาไทย (ครั้งเดียว)</span>}
          </span>
        </div>
      )}

      {phase === 'review' && result && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
            <span className="font-semibold">
              อ่านได้ {num(rows.length)} เลข{day !== 'all' && <> · แสดง {num(shown.length)} เลขของ{day ? ` ${day === today ? 'วันนี้' : thaiShort(day)}` : 'แถวที่ไม่มีวันที่'}</>}
            </span>
            {count('sure') > 0 && <span className="text-ok">ตรงสาขา {count('sure')}</span>}
            {count('guess') > 0 && <span className="text-warn">เดา {count('guess')}</span>}
            {count('unknown') > 0 && <span className="text-danger">ต้องเลือกสาขาเอง {count('unknown')}</span>}
            {count('exists') > 0 && <span className="text-mute">มีอยู่แล้ว {count('exists')}</span>}
            <span className="text-mute">{ocr ? 'ตรวจเลขพัสดุกับรูปอีกครั้งก่อนบันทึก · ' : ''}แถวที่ไม่ต้องการกดถังขยะลบออกได้</span>
          </div>
          {days.length > 1 && (
            <div role="group" aria-label="เลือกวันที่ส่งในไฟล์" className="flex flex-wrap items-center gap-1.5 px-5 pb-3">
              <span className="mr-1 text-sm font-semibold text-mute">ในไฟล์มีหลายวัน บันทึกเฉพาะ</span>
              {days.map(([d, n]) => (
                <button key={d || 'none'} type="button" className="chip" aria-pressed={day === d} onClick={() => setDay(d)}>
                  {d === today ? `วันนี้ ${thaiShort(d)}` : d ? thaiShort(d) : 'ไม่มีวันที่'} <span className="num opacity-75">· {n}</span>
                </button>
              ))}
              <button type="button" className="chip" aria-pressed={day === 'all'} onClick={() => setDay('all')}>
                ทุกวัน <span className="num opacity-75">· {rows.length}</span>
              </button>
            </div>
          )}
          {!result.pending.length && !result.shipments.length && (
            <p role="status" className="mx-5 mb-3 flex items-start gap-2 rounded-[10px] bg-gold-soft px-4 py-2.5 text-sm text-ink">
              <CircleAlert size={18} className="mt-0.5 shrink-0 text-warn" />
              <span>
                ยังไม่มีใบ Inv ที่รอเลขพัสดุ (และไม่มีรอบส่งใน 14 วันนี้) เลยยังไม่มีสาขาให้บันทึก
                — กด <b>นำเข้าใบ Inv</b> ของรอบนี้ก่อน แล้วเพิ่มไฟล์นี้อีกครั้ง
              </span>
            </p>
          )}
          <div className="overflow-x-auto border-t border-seam-soft">
            <table className="w-full min-w-[720px] text-[14px]">
              <thead className="bg-wash/60 text-left text-[13px] text-mute">
                <tr>
                  <th className="w-10 px-3 py-2 text-center font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">ชื่อในไฟล์</th>
                  <th className="px-3 py-2 font-semibold">เลขพัสดุ</th>
                  <th className="px-3 py-2 font-semibold">บันทึกให้สาขา</th>
                  <th className="px-3 py-2 font-semibold">ผล</th>
                  <th className="w-12 px-2 py-2">
                    <span className="sr-only">ลบแถว</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => {
                  const chip = r.status === 'exists' ? CHIP.exists : !r.target ? (r.picked ? CHIP.skip : CHIP.unknown) : r.picked ? CHIP.picked : CHIP[r.status] || CHIP.sure;
                  return (
                    <tr key={r.uid} className={['border-t border-seam-soft', r.status === 'exists' ? 'text-mute' : ''].join(' ')}>
                      <td className="num px-3 py-1.5 text-center text-mute">{i + 1}</td>
                      <td className="px-3 py-1.5">
                        {r.name || <span className="text-faint">—</span>}
                        {r.qty > 1 && <span className="num text-mute"> · {r.qty} กล่อง</span>}
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          value={r.tracking}
                          onChange={(e) => setRow(r.uid, { tracking: e.target.value.toUpperCase().replace(/\s/g, '') })}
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
                          onChange={(e) => setRow(r.uid, { target: e.target.value, picked: true })}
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
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          className="btn btn-ghost min-h-9 px-2 py-1 text-mute hover:text-danger"
                          onClick={() => dropRow(r.uid)}
                          disabled={saving}
                          aria-label={`ลบแถว ${i + 1} (${r.tracking}) ออกจากรายการ`}
                          title="ลบแถวนี้ออก (ไม่บันทึก)"
                        >
                          <Trash2 size={17} />
                        </button>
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
            {!shown.length && <span className="text-mute">{rows.length ? 'วันที่เลือกไม่มีเลขเหลือให้บันทึก' : 'ลบออกหมดแล้ว ไม่มีอะไรให้บันทึก'}</span>}
            <button type="button" className="btn btn-primary" disabled={saving || !toSave.length} onClick={save}>
              {saving ? <LoaderCircle size={18} className="animate-spin" /> : <Check size={18} />}
              บันทึก {num(toSave.length)} เลข
            </button>
            <button type="button" className="btn btn-outline" disabled={saving} onClick={() => (setPhase('pick'), setRows([]), setError(''))}>
              อ่านไฟล์อื่น
            </button>
            <span className="text-sm text-mute">เลขของสาขาเดียวกันรวมเป็นรอบส่งเดียว · ชื่อที่เลือกเองจะจำไว้ใช้ครั้งหน้า</span>
          </footer>
        </>
      )}
    </section>
  );
}
