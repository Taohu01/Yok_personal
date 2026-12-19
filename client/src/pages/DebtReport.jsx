// รายงานสรุปผลการติดตามลูกค้าผิดนัดชำระ: one sheet of the cases that have notes, made to be
// saved as a picture or a PDF (the server opens this page hidden and captures it, ?shot=1).
// Drawn in the app's own world (DESIGN.md): forest-green band, cream leaves, honey only for today.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BellRing, CalendarClock, FileImage, FileText, ListChecks, LoaderCircle, MessageSquareText, Printer, Wallet } from 'lucide-react';
import { api } from '../lib/api.js';
import { MONTH_FULL, fromISO, num, thaiShort, todayISO } from '../lib/thai.js';
import { ThaiDateInput } from '../components/ThaiDate.jsx';
import { CHOICES, appointmentIn, choicesIn } from '../lib/debtNotes.js';

// wide enough for the follow-up notes in full; the server captures at the same width
const WIDTH = 2080;

// the marks set on a case's card, in the order they matter on the sheet
const FLAGS = [
  { key: 'settled', label: 'ชำระแล้ว', tone: 'ok' },
  { key: 'returned', label: 'รับเครื่องคืนแล้ว', tone: 'ink' },
  { key: 'must_lock', label: 'ต้องล็อกเครื่อง', tone: 'danger' },
];
const TONE = { ok: 'text-ok', ink: 'text-ink', danger: 'text-danger', mute: 'text-mute' };

// status colours from the design system; each tier keeps one meaning on the whole sheet
const TIERS = [
  { key: 'high', label: 'ผิดนัด 14 วันขึ้นไป', min: 14, color: '#a12a1f', bg: '#f8e4dc', row: '#fbeee8' },
  { key: 'mid', label: 'ผิดนัด 7–13 วัน', min: 7, color: '#7a4f00', bg: '#f3e7cc', row: '#f9f2e0' },
  { key: 'low', label: 'ผิดนัดไม่ถึง 7 วัน', min: 0, color: '#3c6b2c', bg: '#e2ecd0', row: '#fffdf6' },
];
const tierOf = (late) => TIERS.find((t) => (late ?? 0) >= t.min) || TIERS[2];

const baht = (n) => (n === null || n === undefined ? '—' : num(Math.round(n)));
const fullThai = (iso) => {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
};
const dayMonth = (iso) => thaiShort(iso).replace(/ \d+$/, '');
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Everything the sheet shows, for the cases with at least one note written on or before `date`. */
export function buildReport(cases, date) {
  const rows = cases
    .filter((d) => d.in_latest)
    .map((d) => {
      const notes = d.notes.filter((n) => n.note_date <= date);
      if (!notes.length) return null;
      const last = notes[0];
      // every note of the latest day, oldest first, so the later appointment wins
      const day = notes.filter((n) => n.note_date === last.note_date).reverse();
      const text = day.map((n) => n.body).join('\n');
      const late = d.overdue_since ? Math.max(0, daysBetween(d.overdue_since, date)) : d.late;
      const due = d.installment && d.overdue_count ? d.installment * d.overdue_count : null;
      const flags = FLAGS.filter((f) => d[f.key]);
      const tags = choicesIn(text);
      const appt = appointmentIn(text, last.note_date);
      let result = [...flags.map((f) => f.label), ...tags].join(' • ');
      if (appt) result = `${result || 'นัดจ่าย'} / ${dayMonth(appt)}`;
      const tone = appt && appt < date && !d.settled ? 'danger' : flags[0]?.tone || (result ? 'ink' : 'mute');
      return { d, late, due, tier: tierOf(late), last, day, flags, tags, appt, result: result || 'จดโน้ตแล้ว', tone };
    })
    .filter(Boolean)
    .sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || (b.late ?? 0) - (a.late ?? 0) || (b.d.remaining || 0) - (a.d.remaining || 0));

  const appts = new Map();
  for (const r of rows) if (r.appt) appts.set(r.appt, (appts.get(r.appt) || 0) + 1);

  return {
    rows,
    dueTotal: rows.reduce((n, r) => n + (r.due || 0), 0),
    remainingTotal: rows.reduce((n, r) => n + (r.d.remaining || 0), 0),
    finesTotal: rows.reduce((n, r) => n + (r.d.fine_late || 0) + (r.d.fine_manual || 0), 0),
    tiers: TIERS.map((t) => ({ ...t, n: rows.filter((r) => r.tier === t).length })),
    results: [
      ...FLAGS.map((f) => ({ label: f.label, n: rows.filter((r) => r.flags.includes(f)).length })),
      ...CHOICES.map((c) => ({ label: c, n: rows.filter((r) => r.tags.includes(c)).length })),
      { label: 'มีวันนัดจ่าย', n: rows.filter((r) => r.appt).length },
      { label: 'บันทึกอื่น ๆ', n: rows.filter((r) => !r.flags.length && !r.tags.length && !r.appt).length },
    ].filter((x) => x.n),
    appts: [...appts].sort(([a], [b]) => a.localeCompare(b)).map(([iso, n]) => ({ iso, n, past: iso < date })),
    notedToday: rows.filter((r) => r.last.note_date === date).length,
  };
}

/** How far ahead of the due date a reminder went out, in words. */
export function aheadText(ahead) {
  if (ahead === null || ahead === undefined) return '—';
  if (ahead > 0) return `ก่อนครบกำหนด ${ahead} วัน`;
  if (ahead === 0) return 'วันครบกำหนด';
  return `เลยกำหนด ${-ahead} วัน`;
}

/** A cream leaf with a looped heading and its small green line icon, as on every page of the app. */
function Leaf({ icon: Icon, title, aside, children, className = '' }) {
  return (
    <section className={['rounded-leaf border border-seam bg-leaf p-6 shadow-leaf', className].join(' ')}>
      {title && (
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="flex items-center gap-2.5 font-stamp text-[21px] leading-snug font-bold text-cover-deep">
            {Icon && <Icon size={22} strokeWidth={2} className="shrink-0 translate-y-0.5" aria-hidden="true" />}
            {title}
          </h2>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** A ledger line: what the figure is on the left, the baht on the right. */
function LedgerLine({ label, value, foot, strong = false }) {
  return (
    <div className="flex items-end justify-between gap-6 px-5 py-4">
      <div>
        <div className="text-[17px] font-semibold text-ink">{label}</div>
        {foot && <div className="mt-0.5 text-[14px] text-mute">{foot}</div>}
      </div>
      <div className={['num shrink-0 leading-none font-bold', strong ? 'text-[38px] text-danger' : 'text-[34px] text-ink'].join(' ')}>
        {value}
        <span className="ml-1.5 text-[18px] font-semibold text-mute">บาท</span>
      </div>
    </div>
  );
}

export function ReportSheet({ data, date }) {
  const r = useMemo(() => buildReport(data.cases, date), [data, date]);
  const last = data.lastImport;
  const shop = last?.shop || 'สมุดงาน';
  const most = Math.max(1, ...r.results.map((x) => x.n));
  const reminded = data.reminded || [];

  return (
    <div className="bg-page font-sans text-ink" style={{ width: WIDTH }}>
      <header className="flex items-center justify-between gap-10 bg-cover px-10 py-7 text-cover-ink">
        <div>
          <p className="mb-2 inline-block rounded-full bg-cover-ink px-3.5 py-0.5 font-stamp text-[15px] font-bold text-cover-deep">{shop}</p>
          <h1 className="font-stamp text-[36px] leading-tight font-bold">รายงานสรุปผลการติดตามลูกค้าผิดนัดชำระ</h1>
          <p className="mt-1 text-[18px] text-cover-mute">ประจำวันที่ {fullThai(date)}</p>
        </div>
        <div className="shrink-0 rounded-[14px] border border-cover-ink/25 bg-cover-2 px-6 py-3.5 text-right">
          <div className="text-[15px] text-cover-mute">ติดตามและจดโน้ตแล้ว</div>
          <div className="num font-stamp text-[34px] leading-tight font-bold">
            {r.rows.length} <span className="text-[19px] font-semibold">สัญญา</span>
          </div>
          {reminded.length > 0 && (
            <div className="mt-1 text-[15px] text-cover-mute">
              ส่งข้อความเตือนใกล้ครบกำหนด <span className="num font-semibold text-cover-ink">{reminded.length}</span> ราย
            </div>
          )}
        </div>
      </header>

      {r.rows.length === 0 ? (
        <div className="p-8">
          <Leaf>
            <p className="py-10 text-center text-[22px] text-mute">ยังไม่มีลูกค้าที่จดโน้ตไว้ถึงวันที่ {fullThai(date)}</p>
          </Leaf>
        </div>
      ) : (
        <div className="grid grid-cols-[500px_minmax(0,1fr)] items-start gap-6 p-8">
          <div className="space-y-6">
            <Leaf icon={Wallet} title="ภาพรวมยอดค้างชำระ">
              <div className="divide-y divide-seam-soft rounded-[12px] border border-seam bg-paper">
                <LedgerLine strong label="ยอดงวดค้างของรายที่ติดตาม" value={baht(r.dueTotal)} foot={`${r.rows.length} สัญญา • ยอดงวด × งวดที่ค้าง`} />
                <LedgerLine label="ยอดหนี้คงเหลือตามทะเบียน" value={baht(r.remainingTotal)} foot={r.finesTotal ? `ไม่รวมค่าปรับ ${baht(r.finesTotal)} บาท` : 'ไม่รวมค่าปรับ'} />
              </div>

              <h3 className="mt-6 mb-3 text-[17px] font-semibold text-ink">ระดับความเสี่ยงของสัญญา</h3>
              <div className="grid grid-cols-3 gap-2.5">
                {r.tiers.map((t) => (
                  <div key={t.key} className="rounded-[12px] border px-3.5 py-3" style={{ background: t.bg, borderColor: `${t.color}40` }}>
                    <div className="text-[14px] leading-snug font-semibold" style={{ color: t.color }}>
                      {t.label}
                    </div>
                    <div className="num mt-1 text-[28px] leading-none font-bold text-ink">
                      {t.n} <span className="text-[15px] font-semibold text-mute">สัญญา</span>
                    </div>
                  </div>
                ))}
              </div>
            </Leaf>

            <Leaf icon={ListChecks} title="ผลการติดตาม" aside={<span className="num text-[15px] text-mute">{r.rows.length} สัญญา</span>}>
              <ul className="space-y-3.5">
                {r.results.map((x) => (
                  <li key={x.label}>
                    <div className="flex items-baseline justify-between text-[18px]">
                      <span>{x.label}</span>
                      <span className="num font-semibold">
                        {x.n} <span className="text-[15px] font-normal text-mute">สัญญา</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-wash-deep">
                      <div className="h-full rounded-full bg-sage" style={{ width: `${(x.n / most) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              {r.notedToday > 0 && (
                <p className="mt-5 border-t border-seam-soft pt-3 text-[15px] text-mute">
                  จดโน้ตในวันนี้ <span className="num font-semibold text-ink">{r.notedToday}</span> สัญญา
                </p>
              )}
            </Leaf>

            <Leaf icon={CalendarClock} title="วันนัดชำระที่บันทึกไว้">
              {r.appts.length === 0 ? (
                <p className="rounded-[12px] bg-wash px-4 py-3 text-[16px] text-mute">ยังไม่มีวันนัดในโน้ต (พิมพ์วันที่ เช่น 9/12 ลงในโน้ต ระบบจะนับให้)</p>
              ) : (
                <ul className="divide-y divide-seam-soft rounded-[12px] border border-seam bg-paper">
                  {r.appts.map((a) => {
                    const today = a.iso === date;
                    return (
                      <li key={a.iso} className={['flex items-center justify-between px-4 py-2.5 text-[18px]', today ? 'bg-gold-soft' : ''].join(' ')}>
                        <span className={['flex items-center gap-2.5', a.past ? 'text-danger' : ''].join(' ')}>
                          <span className="num font-semibold">{dayMonth(a.iso)}</span>
                          {a.past && <span className="rounded-full bg-danger-soft px-2.5 py-px text-[13px] font-semibold">เลยนัดแล้ว</span>}
                          {today && <span className="rounded-full bg-gold px-2.5 py-px text-[13px] font-semibold text-gold-deep">วันนี้</span>}
                        </span>
                        <span className="num font-semibold">
                          {a.n} <span className="text-[15px] font-normal text-mute">สัญญา</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-3 text-[14px] leading-relaxed text-mute">วันนัดอ่านจากวันที่ในโน้ตล่าสุดของแต่ละราย เป็นข้อมูลที่บันทึก ไม่ใช่การยืนยันชำระ</p>
            </Leaf>
          </div>

          <Leaf
            className="min-w-0"
            icon={MessageSquareText}
            title="รายชื่อลูกค้าที่ติดตามแล้ว"
            aside={<span className="text-[15px] text-mute">เรียงตามระดับความเสี่ยงและจำนวนวันผิดนัด</span>}
          >
            <div className="overflow-hidden rounded-[12px] border border-seam">
              <table className="w-full table-fixed border-collapse text-[16px]">
                <colgroup>
                  <col className="w-[128px]" />
                  <col className="w-[180px]" />
                  <col className="w-[200px]" />
                  <col className="w-[92px]" />
                  <col className="w-[104px]" />
                  <col className="w-[104px]" />
                  <col className="w-[210px]" />
                  <col />
                </colgroup>
                <thead>
                  <tr className="bg-cover text-left text-cover-ink">
                    <th className="px-3.5 py-3 font-semibold">เลขสัญญา</th>
                    <th className="px-3.5 py-3 font-semibold">ชื่อลูกค้า</th>
                    <th className="px-3.5 py-3 font-semibold">รุ่นโทรศัพท์ / ประเภท</th>
                    <th className="px-3.5 py-3 text-right font-semibold">ผิดนัด</th>
                    <th className="px-3.5 py-3 text-right font-semibold">ยอดงวดค้าง</th>
                    <th className="px-3.5 py-3 text-right font-semibold">คงเหลือ</th>
                    <th className="px-3.5 py-3 font-semibold">สถานะ / นัดชำระ</th>
                    <th className="px-3.5 py-3 font-semibold">บันทึกการติดตาม</th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map(({ d, late, due, tier, last, day, result, tone }) => (
                    <tr key={d.id} className="border-t border-seam-soft align-top" style={{ background: tier.row }}>
                      <td className="num px-3.5 py-2.5 font-semibold break-all">{d.contract_no}</td>
                      <td className="px-3.5 py-2.5">{d.name}</td>
                      <td className="px-3.5 py-2.5 text-[15px] text-mute">{d.model}</td>
                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <span className="num inline-flex items-center gap-2 font-semibold" style={{ color: tier.color }}>
                          <span className="size-2 rounded-full" style={{ background: tier.color }} aria-hidden="true" />
                          {late ?? '—'} วัน
                        </span>
                      </td>
                      <td className="num px-3.5 py-2.5 text-right font-semibold text-danger">{baht(due)}</td>
                      <td className="num px-3.5 py-2.5 text-right">{baht(d.remaining)}</td>
                      <td className={['px-3.5 py-2.5 font-semibold', TONE[tone]].join(' ')}>{result}</td>
                      <td className="px-3.5 py-2.5 text-[15px] leading-relaxed">
                        {day.map((n) => (
                          <p key={n.id} className="break-words whitespace-pre-line">
                            {n.body}
                          </p>
                        ))}
                        <div className="mt-0.5 text-[13px] text-mute">
                          โน้ต {thaiShort(last.note_date)}
                          {d.notes.length > day.length ? ` · ทั้งหมด ${d.notes.length} ครั้ง` : ''}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[14px] leading-relaxed text-mute">
              ยอดงวดค้าง = ยอดงวด × จำนวนงวดที่ค้าง (ยังไม่รวมค่าปรับ) &nbsp;·&nbsp; ยอดคงเหลืออ้างอิงทะเบียนที่นำเข้าล่าสุด &nbsp;·&nbsp; สถานะสีแดง = เลยวันนัดแล้ว
              หรือต้องล็อกเครื่อง &nbsp;·&nbsp; บันทึกการติดตามแสดงโน้ตทุกข้อของวันล่าสุดเต็มข้อความ
            </p>
          </Leaf>
        </div>
      )}

      {reminded.length > 0 && (
        <div className="px-8 pb-8">
          <Leaf
            icon={BellRing}
            title={`ส่งข้อความเตือนลูกค้าที่ใกล้ครบกำหนดชำระ ${reminded.length} ราย`}
            aside={<span className="text-[15px] text-mute">ระบบแจ้งเตือนอัตโนมัติขัดข้อง จึงส่งข้อความแจ้งเอง • เรียงตามวันครบกำหนด</span>}
          >
            <div className="overflow-hidden rounded-[12px] border border-seam">
              <table className="w-full border-collapse text-[16px]">
                <thead>
                  <tr className="bg-cover text-left text-cover-ink">
                    <th className="px-3.5 py-3 font-semibold">เลขสัญญา</th>
                    <th className="px-3.5 py-3 font-semibold">ชื่อลูกค้า</th>
                    <th className="px-3.5 py-3 font-semibold">รุ่นโทรศัพท์</th>
                    <th className="px-3.5 py-3 font-semibold">สาขา</th>
                    <th className="px-3.5 py-3 font-semibold">ครบกำหนดชำระ</th>
                    <th className="px-3.5 py-3 font-semibold">เตือนล่วงหน้า</th>
                    <th className="px-3.5 py-3 text-right font-semibold">ยอดที่ต้องชำระ</th>
                    <th className="px-3.5 py-3 text-right font-semibold">เวลาที่ส่ง</th>
                  </tr>
                </thead>
                <tbody>
                  {reminded.map((x) => (
                    <tr key={x.id} className="border-t border-seam-soft bg-paper align-top">
                      <td className="num px-3.5 py-2.5 font-semibold break-all">{x.contract_no}</td>
                      <td className="px-3.5 py-2.5">{x.name}</td>
                      <td className="px-3.5 py-2.5 text-[15px] text-mute">{x.model}</td>
                      <td className="px-3.5 py-2.5 text-[15px]">{x.branch}</td>
                      <td className="num px-3.5 py-2.5 whitespace-nowrap">{thaiShort(x.due_date)}</td>
                      <td className={['px-3.5 py-2.5 font-semibold whitespace-nowrap', x.ahead > 0 ? 'text-ok' : x.ahead === 0 ? 'text-gold-deep' : 'text-danger'].join(' ')}>
                        {aheadText(x.ahead)}
                      </td>
                      <td className="num px-3.5 py-2.5 text-right font-semibold">{baht(x.total ?? x.installment)}</td>
                      <td className="num px-3.5 py-2.5 text-right text-mute">{String(x.notified_at).slice(11, 16)} น.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Leaf>
        </div>
      )}

      <footer className="flex justify-between gap-6 border-t border-seam-page px-10 py-4 text-[14px] text-on-page-mute">
        <span>
          ที่มา: {last ? `${last.filename}${last.printed ? ` (พิมพ์จาก POS ${last.printed})` : ''}` : '—'} และโน้ตการติดตามในสมุดงาน
        </span>
        <span>ใช้ภายในบริษัทเท่านั้น</span>
      </footer>
    </div>
  );
}

export default function DebtReportPage() {
  const [params, setParams] = useSearchParams();
  const shot = params.get('shot') === '1';
  const date = params.get('date') || todayISO();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    document.title = `รายงานติดตามลูกค้าผิดนัด ${date}`;
    // the reminders sent that day come from the due-list PDF; the sheet still shows if they can't load
    Promise.all([api.debts(), api.upcoming(date).catch(() => null)])
      .then(([debts, due]) => setData({ ...debts, reminded: due?.reminded || [] }))
      .catch((e) => setError(e.message));
  }, [date]);

  const download = async (fmt) => {
    setBusy(fmt);
    setError('');
    try {
      const res = await fetch(`/api/debts/report.${fmt}?date=${date}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || `ส่งออกไม่ได้ (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: `รายงานติดตามลูกค้าผิดนัด-${date}.${fmt}` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const ready = error ? error : data ? 'ok' : null;
  const saveBtn = 'btn min-h-10 bg-cover-ink py-1 text-cover-deep hover:bg-leaf disabled:opacity-60';

  return (
    <div className={shot ? '' : 'min-h-dvh bg-seam-page pb-10'}>
      <style>{`@page { margin: 0 } html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; background: ${shot ? '#e6e8d4' : ''} } @media print { .no-print { display: none !important } }`}</style>
      {!shot && (
        <div className="no-print sticky top-0 z-10 mb-6 flex flex-wrap items-center gap-2.5 bg-cover px-5 py-3 text-cover-ink shadow-[0_6px_14px_-8px_rgb(10_20_5/0.7)]">
          <Link to="/debts" className="btn btn-ghost min-h-10 py-1 text-cover-ink hover:bg-cover-ink/10 hover:text-cover-ink">
            <ArrowLeft size={18} />
            กลับไปติดตามทวงหนี้
          </Link>
          <span className="ml-2 font-semibold">รายงาน ณ วันที่</span>
          <div className="w-44 text-ink">
            <ThaiDateInput value={date} onChange={(v) => v && setParams({ date: v })} label="วันที่ของรายงาน" max={todayISO()} />
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={saveBtn} onClick={() => download('png')} disabled={!!busy || !data}>
              {busy === 'png' ? <LoaderCircle size={18} className="animate-spin" /> : <FileImage size={18} />}
              บันทึกเป็นรูปภาพ
            </button>
            <button type="button" className={saveBtn} onClick={() => download('pdf')} disabled={!!busy || !data}>
              {busy === 'pdf' ? <LoaderCircle size={18} className="animate-spin" /> : <FileText size={18} />}
              บันทึกเป็น PDF
            </button>
            <button type="button" className="btn btn-ghost min-h-10 py-1 text-cover-ink hover:bg-cover-ink/10 hover:text-cover-ink" onClick={() => window.print()} disabled={!data}>
              <Printer size={18} />
              พิมพ์
            </button>
          </div>
          {error && <p className="w-full rounded-md bg-danger-soft px-3 py-2 text-danger">{error}</p>}
        </div>
      )}
      <div className={shot ? '' : 'overflow-x-auto px-5'}>
        <div data-report-ready={ready ?? undefined} className={shot ? '' : 'mx-auto w-fit overflow-hidden rounded-leaf shadow-[0_10px_40px_-15px_rgb(30_40_15/0.45)]'}>
          {data ? <ReportSheet data={data} date={date} /> : !error && <div className="p-10 text-center text-mute">กำลังโหลด…</div>}
        </div>
      </div>
    </div>
  );
}
