// ติดตามทวงหนี้: the POS overdue register brought in from its Excel / CSV export,
// small cards to scan the list, the full record when a card is opened, and notes of every call.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  Check,
  CircleCheck,
  ChevronDown,
  Copy,
  FileChartColumn,
  FileUp,
  LoaderCircle,
  Lock,
  PackageCheck,
  Banknote,
  MessageSquareText,
  Pencil,
  Phone,
  X,
  Search,
  Trash2,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { num, thaiShort, thaiStamp, todayISO } from '../lib/thai.js';
import { Reveal, SkeletonLeaf } from '../components/motion.jsx';
import { PageHeader, SearchBox, Segmented, Strip } from '../components/ui.jsx';
import { ThaiDateInput } from '../components/ThaiDate.jsx';
import { CHOICES } from '../lib/debtNotes.js';
import DebtUpcoming from '../components/DebtUpcoming.jsx';

const ACCEPT = '.xlsx,.xls,.csv,.pdf';
const GONE = '__gone';
const RETURNED = 'รับเครื่องคืนแล้ว';
const FLAG_LABEL = { settled: 'ชำระแล้ว', must_lock: 'ต้องล็อกเครื่อง', returned: RETURNED };

const baht = (n) => (n === null || n === undefined ? '—' : num(Math.round(n * 100) / 100));
const date = (iso) => (iso ? thaiShort(iso) : '—');

/** red the longer it runs */
function lateTone(days) {
  if (days === null || days === undefined) return 'bg-wash-deep text-mute';
  if (days >= 14) return 'bg-danger text-white';
  if (days >= 7) return 'bg-danger-soft text-danger';
  if (days >= 3) return 'bg-gold-soft text-gold-deep';
  return 'bg-wash-deep text-ink';
}

function LateBadge({ days }) {
  return (
    <span className={['num inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', lateTone(days)].join(' ')}>
      <CalendarClock size={13} />
      ผิดนัด {days ?? '—'} วัน
    </span>
  );
}

function CopyButton({ text, what }) {
  const { toast } = useStore();
  const [done, setDone] = useState(false);
  if (!text) return null;
  return (
    <button
      type="button"
      className="grid size-7 shrink-0 place-items-center rounded-md text-mute hover:bg-wash-deep hover:text-ink"
      title={`คัดลอก${what}`}
      aria-label={`คัดลอก${what} ${text}`}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C', 'error');
        }
      }}
    >
      {done ? <Check size={15} className="text-ok" /> : <Copy size={15} />}
    </button>
  );
}

function Field({ label, children, copy }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-mute">{label}</dt>
      <dd className="flex items-center gap-1 break-words">
        <span className="min-w-0">{children || <span className="text-faint">—</span>}</span>
        {copy && children ? <CopyButton text={String(copy)} what={label} /> : null}
      </dd>
    </div>
  );
}

// ------------------------------------------------------------------ notes
/** One note: read, or edited in place (text and date). */
function NoteItem({ n, onRemove, onSaved }) {
  const { toast } = useStore();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(n.body);
  const [day, setDay] = useState(n.note_date);
  const [busy, setBusy] = useState(false);

  const start = () => {
    setText(n.body);
    setDay(n.note_date);
    setEditing(true);
  };
  const save = async () => {
    if (!text.trim()) return;
    if (text.trim() === n.body && day === n.note_date) return setEditing(false);
    setBusy(true);
    try {
      onSaved(await api.updateDebtNote(n.id, { body: text, date: day }));
      setEditing(false);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <li className="rounded-[10px] bg-paper px-3 py-2.5 ring-2 ring-gold">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') save();
            if (e.key === 'Escape') setEditing(false);
          }}
          rows={Math.min(8, Math.max(2, text.split('\n').length + 1))}
          autoFocus
          className="field resize-y"
          aria-label="แก้ไขโน้ต"
        />
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="w-44">
            <ThaiDateInput value={day} onChange={(v) => setDay(v || n.note_date)} label="วันที่คุย" max={todayISO()} />
          </div>
          <button type="button" className="btn btn-primary min-h-10 py-1" onClick={save} disabled={busy || !text.trim()} title="Ctrl+Enter">
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
            บันทึก
          </button>
          <button type="button" className="btn btn-ghost min-h-10 py-1" onClick={() => setEditing(false)} disabled={busy}>
            <X size={16} />
            ยกเลิก
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="group rounded-[10px] bg-paper px-3 py-2">
      <div className="flex items-center gap-1 text-[13px] text-mute">
        <span className="font-semibold text-ink">{thaiShort(n.note_date)}</span>
        <span className="ml-1 text-faint">· จดเมื่อ {thaiStamp(n.created_at)}</span>
        <button
          type="button"
          onClick={start}
          className="ml-auto grid size-7 place-items-center rounded-md text-faint opacity-70 group-hover:opacity-100 hover:bg-wash-deep hover:text-ink"
          aria-label="แก้ไขโน้ตนี้"
          title="แก้ไขโน้ตนี้"
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="grid size-7 place-items-center rounded-md text-faint opacity-70 group-hover:opacity-100 hover:bg-danger-soft hover:text-danger"
          aria-label="ลบโน้ตนี้"
          title="ลบโน้ตนี้"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <p className="whitespace-pre-wrap" onDoubleClick={start} title="ดับเบิลคลิกเพื่อแก้ไข">
        {n.body}
      </p>
    </li>
  );
}


/** Adds a phrase on its own line, once (tapping it again does nothing). */
function addChoice(text, phrase) {
  if (text.split('\n').some((l) => l.trim() === phrase)) return text;
  const t = text.replace(/\s+$/, '');
  return t ? `${t}\n${phrase}` : phrase;
}

function QuickChoices({ onPick, area }) {
  return (
    <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="เลือกด่วน">
      {CHOICES.map((c) => (
        <button
          key={c}
          type="button"
          onMouseDown={(e) => e.preventDefault()} // keep the caret in the note box
          onClick={() => {
            onPick(c);
            // back to the box, caret at the end, ready to add a date or more words
            requestAnimationFrame(() => {
              const el = area?.current;
              if (!el) return;
              el.focus();
              el.setSelectionRange(el.value.length, el.value.length);
            });
          }}
          className="rounded-full border border-seam bg-paper px-3 py-1 text-[13px] font-semibold text-ink hover:border-cover hover:bg-sage-soft"
        >
          {c}
        </button>
      ))}
    </div>
  );
}

function Notes({ debt, onChange }) {
  const { toast } = useStore();
  const [text, setText] = useState('');
  const area = useRef();
  const [day, setDay] = useState(todayISO());
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const note = await api.addDebtNote(debt.id, { body: text, date: day });
      onChange({ ...debt, notes: [note, ...debt.notes].sort((a, b) => b.note_date.localeCompare(a.note_date) || b.id - a.id) });
      setText('');
      setDay(todayISO());
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (n) => {
    if (!window.confirm(`ลบโน้ตวันที่ ${thaiShort(n.note_date)} ?`)) return;
    try {
      await api.deleteDebtNote(n.id);
      onChange({ ...debt, notes: debt.notes.filter((x) => x.id !== n.id) });
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const edited = (note) =>
    onChange({ ...debt, notes: debt.notes.map((x) => (x.id === note.id ? note : x)).sort((a, b) => b.note_date.localeCompare(a.note_date) || b.id - a.id) });

  return (
    <section aria-label="โน้ตการติดตาม" className="rounded-[12px] border border-gold/60 bg-gold-soft/50 p-4">
      <h3 className="mb-2 flex items-center gap-2 font-semibold text-ink">
        <MessageSquareText size={17} />
        โน้ต · คุยอะไรไปบ้าง
        <span className="num text-[13px] font-normal text-mute">{debt.notes.length ? `${debt.notes.length} รายการ` : ''}</span>
      </h3>
      <QuickChoices area={area} onPick={(t) => setText((s) => addChoice(s, t))} />
      <textarea
        ref={area}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') save();
        }}
        rows={3}
        placeholder="เช่น โทรแล้ว ลูกค้านัดโอน 9/12 พร้อมค่าปรับ · ไม่รับสาย ส่ง LINE ไว้แล้ว"
        className="field resize-y bg-paper"
        aria-label={`โน้ตของ ${debt.name}`}
      />
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div className="w-44">
          <ThaiDateInput value={day} onChange={(v) => setDay(v || todayISO())} label="วันที่คุย" max={todayISO()} />
        </div>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !text.trim()} title="Ctrl+Enter">
          {busy ? <LoaderCircle size={17} className="animate-spin" /> : <Check size={17} />}
          บันทึกโน้ต
        </button>
      </div>
      {debt.notes.length > 0 && (
        <ol className="mt-4 space-y-2">
          {debt.notes.map((n) => (
            <NoteItem key={n.id} n={n} onRemove={() => remove(n)} onSaved={edited} />
          ))}
        </ol>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ one case
function DebtCard({ d, open, onToggle, onChange, onDelete, onMenu, menuOpen, onFlag }) {
  const pct = d.price ? Math.min(100, Math.round(((d.paid || 0) / d.price) * 100)) : null;
  const fines = (d.fine_manual || 0) + (d.fine_late || 0);
  const lastNote = d.notes[0];

  return (
    <article
      onContextMenu={(e) => {
        // typing boxes and Shift+right-click keep the browser's own menu
        if (e.shiftKey || e.target.closest('input, textarea, select')) return;
        e.preventDefault();
        onMenu(e.clientX, e.clientY, String(window.getSelection() || '').trim());
      }}
      className={[
        'leaf overflow-hidden transition-shadow',
        open ? 'col-span-full' : '',
        d.in_latest ? '' : 'opacity-75',
        d.late >= 14 && d.in_latest ? 'border-danger/50' : '',
        menuOpen ? 'ring-2 ring-gold' : '',
      ].join(' ')}
    >
      {/* the small card: name, contract, what is owed, how late */}
      <div className="flex items-start gap-2 p-3.5">
        <button type="button" onClick={onToggle} aria-expanded={open} className="min-w-0 flex-1 text-left" title={open ? 'ย่อ' : 'ดูทั้งหมด'}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate text-[17px] font-semibold text-ink">{d.name || 'ไม่มีชื่อ'}</h3>
            {d.notes.length > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[12px] font-semibold text-cover-deep"
                title={`จดโน้ตแล้ว ${d.notes.length} ครั้ง · ล่าสุด ${thaiShort(d.notes[0].note_date)}`}
              >
                <CircleCheck size={12} /> ติดต่อแล้ว
              </span>
            )}
            {d.settled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-cover px-2 py-0.5 text-[12px] font-semibold text-cover-ink">
                <Banknote size={12} /> ชำระแล้ว
              </span>
            )}
            {d.returned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-ok px-2 py-0.5 text-[12px] font-semibold text-paper">
                <PackageCheck size={12} /> รับเครื่องคืนแล้ว
              </span>
            )}
            {d.must_lock && (
              <span className="inline-flex items-center gap-1 rounded-full bg-danger px-2 py-0.5 text-[12px] font-semibold text-paper">
                <Lock size={12} /> ต้องล็อกเครื่อง
              </span>
            )}
            {!d.in_latest && <span className="rounded-full bg-ok-soft px-2 py-0.5 text-[12px] font-semibold text-ok">ไม่อยู่ในไฟล์ล่าสุด</span>}
            {d.status && d.status !== 'ค้างชำระ' && !(d.returned && d.status === RETURNED) && <span className="rounded-full bg-wash-deep px-2 py-0.5 text-[12px] font-semibold text-mute">{d.status}</span>}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onFlag('settled')}
          aria-pressed={d.settled}
          aria-label="ชำระแล้ว"
          title={d.settled ? 'ชำระแล้ว · กดเพื่อยกเลิก' : 'กดเมื่อลูกค้าชำระแล้ว'}
          className={['grid size-8 shrink-0 place-items-center rounded-md', d.settled ? 'bg-cover text-cover-ink' : 'text-faint hover:bg-wash-deep hover:text-ink'].join(' ')}
        >
          <Banknote size={16} />
        </button>
        <button
          type="button"
          onClick={() => onFlag('returned')}
          aria-pressed={d.returned}
          aria-label="รับเครื่องคืนแล้ว"
          title={d.returned ? 'รับเครื่องคืนแล้ว · กดเพื่อยกเลิก' : 'กดเมื่อรับเครื่องคืนแล้ว'}
          className={['grid size-8 shrink-0 place-items-center rounded-md', d.returned ? 'bg-ok text-paper' : 'text-faint hover:bg-wash-deep hover:text-ink'].join(' ')}
        >
          <PackageCheck size={16} />
        </button>
        <button
          type="button"
          onClick={() => onFlag('must_lock')}
          aria-pressed={d.must_lock}
          aria-label="ต้องล็อกเครื่อง"
          title={d.must_lock ? 'ต้องล็อกเครื่อง · กดเพื่อยกเลิก' : 'กดถ้ารายนี้ต้องล็อกเครื่อง'}
          className={['grid size-8 shrink-0 place-items-center rounded-md', d.must_lock ? 'bg-danger text-paper' : 'text-faint hover:bg-wash-deep hover:text-ink'].join(' ')}
        >
          <Lock size={16} />
        </button>
        <button
          type="button"
          onClick={onToggle}
          aria-label={open ? 'ย่อการ์ด' : 'ขยายการ์ด'}
          className="grid size-8 shrink-0 place-items-center rounded-md text-mute hover:bg-wash-deep hover:text-ink"
        >
          <ChevronDown size={18} className={['transition-transform', open ? 'rotate-180' : ''].join(' ')} />
        </button>
      </div>
      <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 pb-3.5">
        <span className="flex items-center text-[15px]">
          <span className="text-mute">สัญญา&nbsp;</span>
          <span className="num font-semibold">{d.contract_no}</span>
          <CopyButton text={d.contract_no} what="เลขสัญญา" />
        </span>
        <span className="text-[14px] font-semibold text-danger">
          ค้างชำระ {d.overdue_count ?? '—'} งวด
          {d.installment ? <span className="num font-normal text-mute"> · งวดละ {baht(d.installment)}</span> : null}
        </span>
        <LateBadge days={d.late} />
        {d.notes.length > 0 && !open && (
          <span className="flex items-center gap-1 text-[13px] text-mute" title={lastNote.body}>
            <MessageSquareText size={13} />
            <span className="num">{d.notes.length}</span> · ล่าสุด {thaiShort(lastNote.note_date)}
          </span>
        )}
      </div>

      {open && (
        <div className="space-y-4 border-t border-seam-soft bg-wash/40 p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-[10px] bg-paper p-3">
              <div className="text-[13px] text-mute">คงเหลือ</div>
              <div className="num text-[22px] font-semibold text-ink">{baht(d.remaining)}</div>
            </div>
            <div className="rounded-[10px] bg-paper p-3">
              <div className="text-[13px] text-mute">ค่าปรับ</div>
              <div className="num text-[22px] font-semibold text-ink">{fines ? baht(fines) : '—'}</div>
              {(d.fine_manual || d.fine_late || d.unlock_fee) && (
                <div className="num text-[12px] text-mute">
                  {d.fine_late ? `ระบบผ่อน ${baht(d.fine_late)}` : ''}
                  {d.fine_manual ? ` · กรอกเอง ${baht(d.fine_manual)}` : ''}
                  {d.unlock_fee ? ` · ปลดล็อก ${baht(d.unlock_fee)}` : ''}
                </div>
              )}
            </div>
            <div className="rounded-[10px] bg-paper p-3">
              <div className="text-[13px] text-mute">งวดที่ค้าง</div>
              <div className="num text-[22px] font-semibold text-ink">{d.overdue_count ?? '—'} งวด</div>
              <div className="text-[12px] text-mute">ตั้งแต่ {date(d.overdue_since)}</div>
            </div>
            <div className="rounded-[10px] bg-paper p-3">
              <div className="text-[13px] text-mute">ชำระแล้ว</div>
              <div className="num text-[15px] font-semibold text-ink">
                {baht(d.paid)} / {baht(d.price)}
              </div>
              {pct !== null && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-wash-deep">
                    <div className="h-full rounded-full bg-cover" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="num text-[12px] text-mute">{pct}%</span>
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="space-y-4">
              <section aria-label="ข้อมูลลูกค้า">
                <h3 className="mb-2 font-semibold text-ink">ข้อมูลลูกค้า</h3>
                <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  <Field label="เบอร์โทร" copy={d.phone}>
                    {d.phone && (
                      <a href={`tel:${d.phone.replace(/[^\d+]/g, '')}`} className="num inline-flex items-center gap-1 text-cover-deep underline-offset-2 hover:underline">
                        <Phone size={13} />
                        {d.phone}
                      </a>
                    )}
                  </Field>
                  <Field label="เลขบัตรประชาชน" copy={d.id_card}>
                    <span className="num">{d.id_card}</span>
                  </Field>
                  <Field label="ที่ทำงาน / อาชีพ">{d.occupation}</Field>
                  <Field label="ที่อยู่">{d.address}</Field>
                  <Field label="บุคคลอ้างอิง">{d.ref_name}</Field>
                  <Field label="เบอร์ผู้อ้างอิง" copy={d.ref_phone}>
                    <span className="num">{d.ref_phone}</span>
                  </Field>
                </dl>
              </section>
              <section aria-label="เครื่องและสัญญา">
                <h3 className="mb-2 font-semibold text-ink">เครื่องและสัญญา</h3>
                <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  <Field label="รุ่นมือถือ">{d.model}</Field>
                  <Field label="IMEI" copy={d.imei}>
                    <span className="num">{d.imei}</span>
                  </Field>
                  <Field label="ราคา">{d.price ? <span className="num">{baht(d.price)} บาท</span> : null}</Field>
                  <Field label="ยอดงวด">{d.installment ? <span className="num">{baht(d.installment)} บาท</span> : null}</Field>
                  <Field label="วันที่ทำสัญญา">{d.contract_date ? date(d.contract_date) : null}</Field>
                  <Field label="สาขาที่ผ่อน">{d.branch}</Field>
                  <Field label="ติดต่อล่าสุด (POS)">{d.last_contact ? date(d.last_contact) : null}</Field>
                  <Field label="สถานะใน POS">{d.status}</Field>
                </dl>
              </section>
              {d.pos_remark && (
                <section aria-label="หมายเหตุจาก POS" className="rounded-[10px] bg-paper p-3">
                  <h3 className="mb-1 text-[13px] text-mute">หมายเหตุจาก POS</h3>
                  <p className="whitespace-pre-wrap text-[14px]">{d.pos_remark}</p>
                </section>
              )}
              <p className="flex flex-wrap items-center gap-2 text-[12px] text-faint">
                อัปเดตจากไฟล์ล่าสุด {thaiStamp(d.updated_at)}
                <button type="button" onClick={onDelete} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-faint hover:bg-danger-soft hover:text-danger">
                  <Trash2 size={13} />
                  ลบรายนี้
                </button>
              </p>
            </div>
            <Notes debt={d} onChange={onChange} />
          </div>
        </div>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ right-click menu
/** Text to paste into LINE or a chat: who, which contract, what is owed. */
function caseText(d) {
  return [
    `${d.name} · สัญญา ${d.contract_no}`,
    d.phone && `โทร ${d.phone}`,
    d.model && `เครื่อง ${d.model}${d.imei ? ` (IMEI ${d.imei})` : ''}`,
    `ค้างชำระ ${d.overdue_count ?? '—'} งวด${d.installment ? ` · งวดละ ${baht(d.installment)} บาท` : ''}`,
    `ผิดนัด ${d.late ?? '—'} วัน${d.overdue_since ? ` (ตั้งแต่ ${thaiShort(d.overdue_since)})` : ''}`,
    d.remaining !== null && d.remaining !== undefined && `คงเหลือ ${baht(d.remaining)} บาท`,
    (d.fine_late || d.fine_manual) && `ค่าปรับ ${baht((d.fine_late || 0) + (d.fine_manual || 0))} บาท`,
    d.branch && `สาขา ${d.branch}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function MenuItem({ icon: Icon, label, hint, onClick, danger, disabled }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={[
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[14px] outline-none disabled:opacity-40',
        danger ? 'text-danger hover:bg-danger-soft focus-visible:bg-danger-soft' : 'text-ink hover:bg-wash-deep focus-visible:bg-wash-deep',
      ].join(' ')}
    >
      <Icon size={15} className={danger ? '' : 'text-mute'} />
      <span className="flex-1">{label}</span>
      {hint && <span className="num max-w-36 truncate text-[12px] text-faint">{hint}</span>}
    </button>
  );
}

const Sep = () => <div role="separator" className="my-1 border-t border-seam-soft" />;

function CardMenu({ menu, open, onClose, onToggle, onDelete, onNoteAdded, onFlag }) {
  const { toast } = useStore();
  const d = menu.debt;
  const box = useRef();
  const [mode, setMode] = useState(menu.mode || 'menu');
  const [text, setText] = useState('');
  const area = useRef();
  const [day, setDay] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState({ left: menu.x, top: menu.y, ready: false });

  // keep the whole menu on screen: flip left / up near the edges
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 8;
    let left = menu.x;
    let top = menu.y;
    if (left + r.width > window.innerWidth - pad) left = Math.max(pad, menu.x - r.width);
    if (top + r.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - r.height - pad);
    setPos({ left, top, ready: true });
  }, [menu.x, menu.y, mode]);

  useEffect(() => {
    // wait until it is placed: a hidden element cannot take focus
    if (pos.ready && mode === 'menu') box.current?.querySelector('[role=menuitem]:not(:disabled)')?.focus();
  }, [mode, pos.ready]);

  useEffect(() => {
    const down = (e) => box.current && !box.current.contains(e.target) && onClose();
    const key = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        mode === 'note' && text.trim() ? setMode('menu') : onClose();
      }
      if (mode === 'menu' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const items = [...box.current.querySelectorAll('[role=menuitem]:not(:disabled)')];
        const i = items.indexOf(document.activeElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const away = () => mode === 'menu' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', away, true);
    };
  }, [mode, text, onClose]);

  const copy = async (value, what) => {
    onClose();
    try {
      await navigator.clipboard.writeText(String(value));
      toast(`คัดลอก${what}แล้ว`, 'ok');
    } catch {
      toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C', 'error');
    }
  };

  const saveNote = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const note = await api.addDebtNote(d.id, { body: text, date: day });
      onNoteAdded(note);
      toast(`จดโน้ตของ ${d.name} แล้ว`, 'ok');
      onClose();
    } catch (e) {
      toast(e.message, 'error');
      setBusy(false);
    }
  };

  const tel = d.phone ? d.phone.replace(/[^\d+]/g, '') : '';

  // a portal: the page wrapper animates with a transform, which would make `fixed` relative to it
  return createPortal(
    <div
      ref={box}
      role={mode === 'menu' ? 'menu' : 'dialog'}
      aria-label={mode === 'menu' ? `เมนูของ ${d.name}` : `จดโน้ตของ ${d.name}`}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }}
      className={[
        'fixed z-50 rounded-[12px] border border-seam bg-leaf p-1.5 shadow-[0_18px_40px_-14px_rgb(20_30_12/0.55)]',
        mode === 'note' ? 'w-[min(380px,calc(100vw-1rem))]' : 'w-[min(300px,calc(100vw-1rem))]',
      ].join(' ')}
    >
      <div className="truncate px-2.5 pt-1 pb-1.5 text-[13px] text-mute">
        <span className="font-semibold text-ink">{d.name}</span> · <span className="num">{d.contract_no}</span>
      </div>

      {mode === 'note' ? (
        <div className="px-1.5 pb-1.5">
          <QuickChoices area={area} onPick={(t) => setText((s) => addChoice(s, t))} />
          <textarea
            ref={area}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') saveNote();
            }}
            rows={4}
            autoFocus
            placeholder="คุยอะไรไปบ้าง เช่น โทรแล้ว นัดโอน 9/12 พร้อมค่าปรับ"
            className="field resize-y bg-paper"
            aria-label="โน้ต"
          />
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="w-40">
              <ThaiDateInput value={day} onChange={(v) => setDay(v || todayISO())} label="วันที่คุย" max={todayISO()} />
            </div>
            <button type="button" className="btn btn-primary min-h-10 py-1" onClick={saveNote} disabled={busy || !text.trim()} title="Ctrl+Enter">
              {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
              บันทึก
            </button>
            <button type="button" className="btn btn-ghost min-h-10 px-2 py-1" onClick={onClose} disabled={busy}>
              ยกเลิก
            </button>
          </div>
          {d.notes[0] && (
            <p className="mt-2 line-clamp-2 text-[12px] text-faint" title={d.notes[0].body}>
              ล่าสุด {thaiShort(d.notes[0].note_date)}: {d.notes[0].body}
            </p>
          )}
        </div>
      ) : (
        <>
          <MenuItem icon={MessageSquareText} label="จดโน้ต" hint={d.notes.length ? `มีแล้ว ${d.notes.length}` : ''} onClick={() => setMode('note')} />
          <MenuItem icon={Banknote} label={d.settled ? 'ยกเลิก ชำระแล้ว' : 'ชำระแล้ว'} onClick={() => (onClose(), onFlag('settled'))} />
          <MenuItem icon={Lock} label={d.must_lock ? 'ยกเลิก ต้องล็อกเครื่อง' : 'ต้องล็อกเครื่อง'} onClick={() => (onClose(), onFlag('must_lock'))} />
          <MenuItem icon={PackageCheck} label={d.returned ? 'ยกเลิก รับเครื่องคืนแล้ว' : 'รับเครื่องคืนแล้ว'} onClick={() => (onClose(), onFlag('returned'))} />
          <MenuItem icon={open ? ChevronsDownUp : ChevronsUpDown} label={open ? 'ย่อการ์ด' : 'ขยายดูทั้งหมด'} onClick={() => (onToggle(), onClose())} />
          {menu.selection && <MenuItem icon={Copy} label="คัดลอกข้อความที่เลือก" hint={menu.selection} onClick={() => copy(menu.selection, 'ข้อความ')} />}
          <Sep />
          <MenuItem icon={Copy} label="คัดลอกเลขสัญญา" hint={d.contract_no} onClick={() => copy(d.contract_no, 'เลขสัญญา')} />
          <MenuItem icon={Copy} label="คัดลอกชื่อ" hint={d.name} onClick={() => copy(d.name, 'ชื่อ')} disabled={!d.name} />
          <MenuItem icon={Copy} label="คัดลอกเบอร์โทร" hint={d.phone} onClick={() => copy(d.phone, 'เบอร์โทร')} disabled={!d.phone} />
          <MenuItem icon={Copy} label="คัดลอกเลขบัตร" hint={d.id_card} onClick={() => copy(d.id_card, 'เลขบัตร')} disabled={!d.id_card} />
          <MenuItem icon={Copy} label="คัดลอก IMEI" hint={d.imei} onClick={() => copy(d.imei, 'IMEI')} disabled={!d.imei} />
          <MenuItem icon={ClipboardList} label="คัดลอกสรุปยอดค้าง" hint="ส่ง LINE" onClick={() => copy(caseText(d), 'สรุปยอดค้าง')} />
          <Sep />
          <MenuItem
            icon={Phone}
            label="โทรหาลูกค้า"
            hint={d.phone}
            disabled={!tel}
            onClick={() => {
              onClose();
              window.location.href = `tel:${tel}`;
            }}
          />
          <Sep />
          <MenuItem icon={Trash2} label="ลบรายนี้" danger onClick={() => (onClose(), onDelete())} />
          <p className="px-2.5 pt-1 text-[11px] text-faint">Shift + คลิกขวา = เมนูเดิมของเบราว์เซอร์</p>
        </>
      )}
    </div>,
    document.body,
  );
}

// ------------------------------------------------------------------ page
const SORTS = [
  { value: 'late', label: 'ผิดนัดนานสุด' },
  { value: 'amount', label: 'ยอดค้างมากสุด' },
  { value: 'name', label: 'ชื่อ' },
];

export default function DebtsPage() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  // ผิดนัด (the overdue register) · ใกล้ครบกำหนด (the POS PDF of installments due soon)
  const [view, setView] = useState(() => (new URLSearchParams(window.location.search).get('view') === 'upcoming' ? 'upcoming' : 'overdue'));
  const [due, setDue] = useState(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [status, setStatus] = useState('all');
  const [branch, setBranch] = useState('all');
  const [flagOnly, setFlagOnly] = useState(''); // '' | 'settled' | 'must_lock' | 'returned'
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('late');
  const [open, setOpen] = useState(() => new Set());
  const input = useRef();
  const [menu, setMenu] = useState(null); // { debt, x, y, selection }
  const closeMenu = useCallback(() => setMenu(null), []);

  const load = useCallback(async () => {
    try {
      setData(await api.debts());
    } catch (e) {
      toast(e.message, 'error');
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const loadDue = useCallback(async () => {
    try {
      setDue(await api.upcoming());
    } catch (e) {
      toast(e.message, 'error');
    }
  }, [toast]);
  useEffect(() => {
    loadDue();
  }, [loadDue]);

  const upload = async (files) => {
    const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name));
    const list = [...files].filter((f) => /\.(xlsx|xls|csv)$/i.test(f.name));
    if (!list.length && !pdfs.length) return toast('เลือกไฟล์ Excel / CSV จากหน้า "ประวัติลูกค้าผิดนัด" หรือ PDF "รายชื่อที่ต้องทวงค่างวด"', 'error');
    setBusy(true);
    try {
      if (pdfs.length) {
        const r = await api.importUpcoming(pdfs);
        toast(`นำเข้ารายชื่อใกล้ครบกำหนด ${r.rows} ราย${r.skipped ? ` · ข้าม ${r.skipped} รายที่เลยกำหนดแล้ว` : ''}`, 'ok');
        await loadDue();
        setView('upcoming');
      }
      if (!list.length) return;
      const { results } = await api.importDebts(list);
      const sum = (k) => results.reduce((n, r) => n + r[k], 0);
      toast(`นำเข้าแล้ว ${sum('rows')} ราย · ใหม่ ${sum('added')} · อัปเดต ${sum('updated')}${sum('gone') ? ` · หลุดจากรายการ ${sum('gone')}` : ''}`, 'ok');
      await load();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const cases = data?.cases || [];
  const active = cases.filter((d) => d.in_latest);
  const gone = cases.length - active.length;

  const statuses = useMemo(() => {
    const m = new Map();
    for (const d of active) m.set(d.status || 'ไม่ระบุ', (m.get(d.status || 'ไม่ระบุ') || 0) + 1);
    return [...m];
  }, [active]);
  const branches = useMemo(() => [...new Set(cases.map((d) => d.branch).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), [cases]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/[\s-]/g, '');
    let list = cases.filter((d) => {
      if (status === GONE) {
        if (d.in_latest) return false;
      } else if (!d.in_latest) return false;
      else if (status !== 'all' && (d.status || 'ไม่ระบุ') !== status) return false;
      if (branch !== 'all' && d.branch !== branch) return false;
      if (flagOnly && !d[flagOnly]) return false;
      if (!needle) return true;
      const hay = [d.name, d.contract_no, d.model, d.branch, d.imei, d.pos_remark, ...d.notes.map((n) => n.body)].join(' ').toLowerCase();
      if (hay.includes(needle)) return true;
      return digits.length >= 3 && [d.phone, d.id_card, d.imei].some((s) => String(s).replace(/[\s-]/g, '').includes(digits));
    });
    const by = {
      late: (a, b) => (b.late ?? -1) - (a.late ?? -1) || (b.remaining || 0) - (a.remaining || 0),
      amount: (a, b) => (b.remaining || 0) - (a.remaining || 0),
      name: (a, b) => a.name.localeCompare(b.name, 'th'),
    }[sort];
    return [...list].sort(by);
  }, [cases, status, branch, q, sort, flagOnly]);
  const flagCount = (f) => active.filter((d) => d[f]).length;
  const setFlag = async (d, flag) => {
    const on = !d[flag];
    replace({ ...d, [flag]: on });
    try {
      await api.setDebtFlag(d.id, flag, on);
      toast(`${d.name}: ${on ? '' : 'ยกเลิก '}${FLAG_LABEL[flag]}`, 'ok');
    } catch (e) {
      replace(d);
      toast(e.message, 'error');
    }
  };

  const toggle = (id) =>
    setOpen((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const replace = (d) => setData((x) => ({ ...x, cases: x.cases.map((c) => (c.id === d.id ? d : c)) }));
  const remove = async (d) => {
    if (!window.confirm(`ลบ ${d.name} (สัญญา ${d.contract_no}) และโน้ตทั้งหมดของรายนี้?\nถ้านำเข้าไฟล์ที่มีรายนี้อีกครั้งจะกลับมาใหม่ แต่ไม่มีโน้ต`)) return;
    try {
      await api.deleteDebt(d.id);
      setData((x) => ({ ...x, cases: x.cases.filter((c) => c.id !== d.id) }));
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const total = active.reduce((n, d) => n + (d.remaining || 0), 0);
  const fines = active.reduce((n, d) => n + (d.fine_late || 0) + (d.fine_manual || 0), 0);
  const longLate = active.filter((d) => (d.late ?? 0) >= 7).length;
  const allOpen = shown.length > 0 && shown.every((d) => open.has(d.id));
  const last = data?.lastImport;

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
        upload(e.dataTransfer.files);
      }}
      className={drag ? 'rounded-[16px] outline-2 outline-offset-4 outline-cover outline-dashed' : ''}
    >
      <PageHeader title="ติดตามทวงหนี้" sub="นำเข้าไฟล์ Excel / CSV จากหน้า &quot;ประวัติลูกค้าผิดนัด&quot; หรือ PDF &quot;รายชื่อที่ต้องทวงค่างวด&quot; จาก POS แล้วจดทุกครั้งที่คุยกับลูกค้า">
        <Link to="/debts/report" className="btn btn-outline" title="สรุปเฉพาะรายที่จดโน้ตแล้ว บันทึกเป็นรูปภาพหรือ PDF ได้">
          <FileChartColumn size={18} />
          รายงานสรุปการติดตาม
        </Link>
        <button type="button" className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <LoaderCircle size={18} className="animate-spin" /> : <FileUp size={18} />}
          นำเข้าไฟล์ Excel / CSV / PDF
        </button>
        <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} onChange={(e) => (upload(e.target.files), (e.target.value = ''))} />
      </PageHeader>

      <div className="mb-4">
        <Segmented
          label="รายการ"
          value={view}
          onChange={setView}
          options={[
            { value: 'overdue', label: 'ผิดนัดชำระ', count: data ? data.cases.filter((d) => d.in_latest).length : undefined },
            { value: 'upcoming', label: 'ใกล้ครบกำหนด', count: due ? due.rows.filter((r) => !r.notified_at).length || undefined : undefined },
          ]}
        />
      </div>
      {view === 'upcoming' ? (
        <Reveal ready={due !== null} skeleton={<SkeletonLeaf rows={5} />}>
          {due && <DebtUpcoming data={due} setData={setDue} onPick={() => input.current?.click()} />}
        </Reveal>
      ) : (
      <Reveal ready={data !== null} skeleton={<SkeletonLeaf rows={5} />}>
        {cases.length === 0 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="leaf flex w-full flex-col items-center gap-2 border-dashed p-10 text-center text-mute hover:bg-wash"
          >
            <FileUp size={34} className="text-cover" />
            <span className="text-[17px] font-semibold text-ink">ยังไม่มีข้อมูล · ลากไฟล์มาวางหรือกดเพื่อเลือกไฟล์</span>
            <span>ใน POS: ระบบสินเชื่อ → ประวัติลูกค้าผิดนัด → ส่งออก Excel</span>
          </button>
        ) : (
          <>
            <Strip
              cells={[
                { label: 'ยังค้างอยู่', value: `${num(active.length)} ราย`, tone: 'cover' },
                { label: 'ยอดคงเหลือรวม', value: `${baht(total)} ฿` },
                { label: 'ค่าปรับรวม', value: `${baht(fines)} ฿` },
                { label: 'ผิดนัด 7 วันขึ้นไป', value: `${num(longLate)} ราย` },
              ]}
              verdict={
                last && (
                  <span className="text-[14px] text-mute">
                    ไฟล์ล่าสุด <span className="font-semibold text-ink">{last.filename}</span>
                    {last.printed && <span className="block">พิมพ์จาก POS {last.printed}</span>}
                    <span className="block">นำเข้าเมื่อ {thaiStamp(last.created_at)}</span>
                  </span>
                )
              }
            />

            <div className="mb-4 flex flex-wrap items-center gap-2.5">
              <Segmented
                label="สถานะ"
                size="sm"
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'all', label: 'ยังค้างทั้งหมด', count: active.length },
                  ...statuses.map(([s, n]) => ({ value: s, label: s, count: n })),
                  ...(gone ? [{ value: GONE, label: 'หลุดจากรายการ', count: gone }] : []),
                ]}
              />
              {branches.length > 1 && (
                <select value={branch} onChange={(e) => setBranch(e.target.value)} className="field w-auto py-1.5" aria-label="สาขา">
                  <option value="all">ทุกสาขา</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              )}
              {[
                ['settled', Banknote],
                ['must_lock', Lock],
                ['returned', PackageCheck],
              ].map(([f, Icon]) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFlagOnly((x) => (x === f ? '' : f))}
                  aria-pressed={flagOnly === f}
                  className={['btn min-h-9 gap-1.5 py-1 text-[14px]', flagOnly === f ? 'btn-primary' : 'btn-outline'].join(' ')}
                  title={`ดูเฉพาะราย${FLAG_LABEL[f]}`}
                >
                  <Icon size={15} /> {FLAG_LABEL[f]} <span className="num">{flagCount(f)}</span>
                </button>
              ))}
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="field w-auto py-1.5" aria-label="เรียงตาม">
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    เรียง: {s.label}
                  </option>
                ))}
              </select>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <SearchBox value={q} onChange={setQ} placeholder="ค้นชื่อ เบอร์ เลขบัตร สัญญา IMEI โน้ต" icon={Search} />
                <button
                  type="button"
                  className="btn btn-ghost min-h-9 py-1"
                  onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map((d) => d.id)))}
                  disabled={!shown.length}
                >
                  {allOpen ? <ChevronsDownUp size={17} /> : <ChevronsUpDown size={17} />}
                  {allOpen ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด'}
                </button>
              </div>
            </div>

            {status === GONE && (
              <p className="mb-3 rounded-[10px] bg-ok-soft px-4 py-2.5 text-[14px] text-ok">
                รายที่เคยอยู่ในไฟล์เก่า แต่ไม่อยู่ในไฟล์ที่นำเข้าล่าสุด · หน้านี้แสดงเฉพาะรายในไฟล์ล่าสุด · โน้ตยังเก็บไว้ครบ
              </p>
            )}

            {shown.length === 0 ? (
              <p className="leaf p-6 text-center text-mute">ไม่พบรายการตามที่ค้น/กรอง</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {shown.map((d) => (
                  <DebtCard
                    key={d.id}
                    d={d}
                    open={open.has(d.id)}
                    onToggle={() => toggle(d.id)}
                    onChange={replace}
                    onDelete={() => remove(d)}
                    onMenu={(x, y, selection) => setMenu({ debt: d, x, y, selection })}
                    menuOpen={menu?.debt.id === d.id}
                    onFlag={(f) => setFlag(d, f)}
                  />
                ))}
              </div>
            )}
            <p className="mt-3 text-[13px] text-faint">
              แสดง <span className="num">{shown.length}</span> จาก <span className="num">{status === GONE ? gone : active.length}</span> ราย · คลิกขวาที่การ์ดเพื่อจดโน้ต คัดลอก หรือโทร · นำเข้าไฟล์ใหม่ได้ทุกเมื่อ ตัวเลขจะอัปเดตตามเลขสัญญา โน้ตไม่หาย
            </p>
          </>
        )}
      </Reveal>
      )}
      {menu && cases.some((c) => c.id === menu.debt.id) && (
        <CardMenu
          key={`${menu.debt.id}-${menu.x}-${menu.y}`}
          menu={{ ...menu, debt: cases.find((c) => c.id === menu.debt.id) }}
          open={open.has(menu.debt.id)}
          onClose={closeMenu}
          onToggle={() => toggle(menu.debt.id)}
          onDelete={() => remove(cases.find((c) => c.id === menu.debt.id))}
          onFlag={(f) => setFlag(cases.find((c) => c.id === menu.debt.id), f)}
          onNoteAdded={(note) =>
            setData((x) => ({
              ...x,
              cases: x.cases.map((c) =>
                c.id === note.debt_id ? { ...c, notes: [note, ...c.notes].sort((a, b) => b.note_date.localeCompare(a.note_date) || b.id - a.id) } : c,
              ),
            }))
          }
        />
      )}
    </div>
  );
}
