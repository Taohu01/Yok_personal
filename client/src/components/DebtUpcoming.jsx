// ติดตามทวงหนี้ · ใกล้ครบกำหนด: customers whose installment falls due soon (from the POS PDF
// "รายชื่อที่ต้องทวงค่างวด"). Message each one before the day, then tick ส่งข้อความแล้ว.
import { useMemo, useState } from 'react';
import { BellRing, Check, Copy, FileUp, MessageSquareText, Search, Undo2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { num, thaiShort, thaiStamp } from '../lib/thai.js';
import { reminderText } from '../lib/debtReminder.js';
import { SearchBox, Segmented, Strip } from './ui.jsx';

const baht = (n) => (n === null || n === undefined ? '—' : num(Math.round(n * 100) / 100));


function DueBadge({ days }) {
  const [text, cls] =
    days > 0
      ? [`อีก ${num(days)} วันครบกำหนด`, 'border-cover/40 bg-sage-soft text-cover-deep']
      : days === 0
        ? ['ครบกำหนดวันนี้', 'border-gold bg-gold-soft text-ink']
        : [`เลยกำหนด ${num(-days)} วัน`, 'border-danger/40 bg-danger-soft text-danger'];
  return <span className={['rounded-full border px-2 py-0.5 text-[12px] font-semibold', cls].join(' ')}>{text}</span>;
}

function UpcomingCard({ r, onNotified }) {
  const { toast } = useStore();
  const sent = !!r.notified_at;
  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`คัดลอก${what}แล้ว`, 'ok');
    } catch {
      toast('คัดลอกไม่ได้', 'error');
    }
  };
  return (
    <article className={['leaf overflow-hidden p-3.5', sent ? 'opacity-80' : ''].join(' ')}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="truncate text-[17px] font-semibold text-ink">{r.name || 'ไม่มีชื่อ'}</h3>
        {sent && (
          <span className="inline-flex items-center gap-1 rounded-full bg-ok px-2 py-0.5 text-[12px] font-semibold text-paper" title={`ส่งเมื่อ ${thaiStamp(r.notified_at)}`}>
            <Check size={12} /> แจ้งแล้ว {thaiShort(r.notified_at.slice(0, 10))}
          </span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
        <span className="flex items-center gap-1">
          <span className="text-mute">สัญญา</span>
          <span className="num font-semibold">{r.contract_no}</span>
          <button type="button" onClick={() => copy(r.contract_no, 'เลขสัญญา')} className="grid size-6 place-items-center rounded text-faint hover:bg-wash-deep hover:text-ink" aria-label="คัดลอกเลขสัญญา">
            <Copy size={13} />
          </button>
        </span>
        <span className="text-mute">{r.branch}</span>
      </div>
      <div className="mt-0.5 truncate text-[13px] text-mute" title={r.model}>
        {r.plan && r.plan !== 'ผ่อน' ? `${r.plan} · ` : ''}
        {r.model}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <DueBadge days={r.days} />
        <span className="num text-[14px]">
          งวด {r.installment_no} · ครบ {thaiShort(r.due_date)}
        </span>
        <span className="num ml-auto text-[15px]">
          <span className="text-mute">ยอด </span>
          <b>{baht(r.total ?? r.installment)}</b>
          {r.fine ? <span className="text-[12px] text-mute"> (ค่าปรับ {baht(r.fine)})</span> : null}
        </span>
      </div>
      {r.note && <p className="mt-1 text-[13px] font-semibold text-danger">{r.note}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {sent ? (
          <button type="button" className="btn btn-ghost min-h-9 py-1 text-[14px]" onClick={() => onNotified(r, false)} title="กดถ้ายังไม่ได้ส่งจริง">
            <Undo2 size={15} /> ยกเลิก (ส่งเมื่อ {thaiStamp(r.notified_at)})
          </button>
        ) : (
          <button type="button" className="btn btn-primary min-h-9 py-1 text-[14px]" onClick={() => onNotified(r, true)}>
            <BellRing size={15} /> ส่งข้อความแล้ว
          </button>
        )}
        <button type="button" className="btn btn-outline min-h-9 py-1 text-[14px]" onClick={() => copy(reminderText(r), 'ข้อความเตือน')} title="คัดลอกข้อความไปวางใน LINE">
          <MessageSquareText size={15} /> คัดลอกข้อความเตือน
        </button>
      </div>
    </article>
  );
}

/** The ใกล้ครบกำหนด view. `data` = { today, rows, lastImport }; `onPick` opens the file picker. */
export default function DebtUpcoming({ data, setData, onPick }) {
  const { toast } = useStore();
  const [show, setShow] = useState('todo');
  const [q, setQ] = useState('');
  const rows = useMemo(() => data?.rows || [], [data]);
  const sentCount = rows.filter((r) => r.notified_at).length;

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (show === 'todo' && r.notified_at) return false;
      if (show === 'sent' && !r.notified_at) return false;
      return !needle || [r.name, r.contract_no, r.branch, r.model].join(' ').toLowerCase().includes(needle);
    });
  }, [rows, show, q]);

  const onNotified = async (r, on) => {
    try {
      const saved = await api.setUpcomingNotified(r.id, on);
      setData((x) => ({ ...x, rows: x.rows.map((y) => (y.id === r.id ? { ...y, notified_at: saved.notified_at } : y)) }));
      if (on) toast(`${r.name}: บันทึกว่าส่งข้อความแล้ว`, 'ok');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  if (!rows.length) {
    return (
      <button type="button" onClick={onPick} className="leaf flex w-full flex-col items-center gap-2 border-dashed p-10 text-center text-mute hover:bg-wash">
        <FileUp size={34} className="text-cover" />
        <span className="text-[17px] font-semibold text-ink">ยังไม่มีรายชื่อใกล้ครบกำหนด · ลากไฟล์ PDF มาวางหรือกดเพื่อเลือกไฟล์</span>
        <span>ใช้ไฟล์ "รายชื่อที่ต้องทวงค่างวด" (PDF) จาก POS · ดึงมาเฉพาะรายที่ยังไม่เลยกำหนด</span>
      </button>
    );
  }

  const today = rows.filter((r) => r.days === 0).length;
  const soon = rows.filter((r) => r.days > 0).length;
  const last = data.lastImport;
  return (
    <>
      <Strip
        cells={[
          { label: 'ใกล้ครบกำหนด', value: `${num(rows.length)} ราย`, tone: 'cover' },
          { label: 'ครบกำหนดวันนี้', value: `${num(today)} ราย` },
          { label: 'อีกไม่กี่วันครบ', value: `${num(soon)} ราย` },
          { label: 'ส่งข้อความแล้ว', value: `${num(sentCount)} / ${num(rows.length)}` },
        ]}
        verdict={
          last && (
            <span className="text-[14px] text-mute">
              ไฟล์ล่าสุด <span className="font-semibold text-ink">{last.filename}</span>
              {last.printed && <span className="block">รายชื่อวันที่ {last.printed}</span>}
              <span className="block">นำเข้าเมื่อ {thaiStamp(last.created_at)}</span>
            </span>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <Segmented
          label="แสดง"
          size="sm"
          value={show}
          onChange={setShow}
          options={[
            { value: 'todo', label: 'ยังไม่แจ้ง', count: rows.length - sentCount },
            { value: 'sent', label: 'แจ้งแล้ว', count: sentCount },
            { value: 'all', label: 'ทั้งหมด', count: rows.length },
          ]}
        />
        <div className="ml-auto">
          <SearchBox value={q} onChange={setQ} placeholder="ค้นชื่อ สัญญา สาขา รุ่น" icon={Search} />
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="leaf p-6 text-center text-mute">{show === 'todo' && !q ? 'ส่งข้อความครบทุกรายแล้ว' : 'ไม่พบรายการตามที่ค้น/กรอง'}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((r) => (
            <UpcomingCard key={r.id} r={r} onNotified={onNotified} />
          ))}
        </div>
      )}
      <p className="mt-3 text-[13px] text-faint">เรียงตามวันครบกำหนด ใกล้สุดก่อน · นำเข้าไฟล์ใหม่ได้ทุกวัน รายที่ส่งข้อความแล้วยังจำไว้ (ถ้างวดเดิม)</p>
    </>
  );
}
