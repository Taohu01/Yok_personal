import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, ClipboardCopy, LoaderCircle, NotebookText, Search, Sparkles, TriangleAlert, WandSparkles, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { duration, fromISO, num, thaiDayHeading, thaiShort, thaiStamp, todayISO } from '../lib/thai.js';
import { PageHeader, SearchBox } from '../components/ui.jsx';
import { ThaiDateInput } from '../components/ThaiDate.jsx';

const shift = (iso, n) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return todayISO(d);
};
const STATE = { delivered: 'ถึงแล้ว', moving: 'กำลังส่ง', problem: 'มีปัญหา', none: 'ยังไม่มีเลขพัสดุ', new: 'รอเช็ก' };

/** A first draft from what the app already knows about the day: cards, sales, send-outs, stock files. */
export function draftFromDay(s) {
  const out = [];
  const { worked, open, due } = s.cards;
  if (worked.length) {
    out.push('งานที่ทำ');
    for (const c of worked) out.push(`- ${c.status === 'done' ? '✓' : '…'} ${c.title}${c.minutes ? ` (${duration(c.minutes)})` : ''}${c.status === 'done' ? '' : ' — ยังไม่เสร็จ'}`);
  }
  const t = s.sales.totals;
  if (t.bills) {
    out.push('', `ยอดขาย: ${num(t.bills)} บิล · ${num(t.qty)} ชิ้น · สุทธิ ${num(t.net)} บาท${t.discount ? ` · ส่วนลด ${num(t.discount)} บาท` : ''}${t.noSlip ? ` · ยังไม่มีสลิป ${t.noSlip} บิล` : ''}`);
  }
  if (s.tracking.sent.length || s.tracking.invoicesIn) {
    out.push('', 'ส่งสินค้า');
    if (s.tracking.invoicesIn) out.push(`- รับใบ Inv เข้าระบบ ${s.tracking.invoicesIn} ใบ`);
    for (const x of s.tracking.sent) {
      const what = [x.invoices.length ? `${x.invoices.length} ใบ Inv` : '', x.qty ? `${num(x.qty)} ชิ้น` : ''].filter(Boolean).join(' · ');
      const how = x.parcels.length ? `เลขพัสดุ ${x.parcels.join(', ')}` : x.note || '';
      out.push(`- ${x.customer_name || 'ไม่ระบุสาขา'}${what ? ` (${what})` : ''}${how ? ` — ${how}` : ''} [${STATE[x.state] || x.state}]`);
    }
  }
  if (s.stock.imports.length) {
    out.push('', 'สต๊อก');
    for (const i of s.stock.imports) out.push(`- นำเข้า ${i.title || i.filename} (${num(i.line_count)} รายการ)`);
  }
  const carry = [...new Map([...open, ...due].map((c) => [c.id, c])).values()];
  if (carry.length) {
    out.push('', 'งานค้าง / ต้องตามต่อ');
    for (const c of carry) out.push(`- ${c.title}${c.due_date ? ` (กำหนด ${thaiShort(c.due_date)})` : ''}`);
  }
  return out.join('\n');
}

export default function DailyPage() {
  const { toast, dailyStatus, setDailyStatus } = useStore();
  const { search } = useLocation();
  const today = todayISO();
  const [date, setDate] = useState(() => new URLSearchParams(search).get('date') || today);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(null); // the entry as stored: { body, updated_at } or null
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState(null);
  const [q, setQ] = useState('');
  const box = useRef();
  const [ai, setAi] = useState(null); // { enabled } from the server
  const [formal, setFormal] = useState(null); // { from, text } waiting to be accepted
  const [rewriting, setRewriting] = useState(false);
  useEffect(() => {
    api.rewriteInfo().then(setAi, () => setAi({ enabled: false }));
  }, []);

  // while a day loads the box still holds the previous day's text: never count that as a change
  const dirty = !loading && text.replace(/\s+$/, '') !== (saved?.body || '');
  const latest = useRef({ date, text, dirty });
  latest.current = { date, text, dirty };

  const reloadNotes = useCallback(async (needle) => {
    try {
      setNotes(await api.dailyNotes(needle));
    } catch {
      /* the list is optional */
    }
  }, []);

  const save = useCallback(async () => {
    const { date: d, text: body, dirty: changed } = latest.current;
    if (!changed) return;
    setSaving(true);
    setError('');
    try {
      const r = await api.saveDailyNote(d, body);
      if (latest.current.date === d) setSaved(r.note);
      setDailyStatus(r.status);
      reloadNotes(q);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }, [q, reloadNotes, setDailyStatus]);

  // autosave a moment after typing stops
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(save, 1200);
    return () => clearTimeout(t);
  }, [text, dirty, save]);

  // switching day: keep what was typed, then load the other day
  const go = async (next) => {
    if (!next || next === date) return;
    if (latest.current.dirty) await save();
    setLoading(true);
    setFormal(null);
    setDate(next > today ? today : next);
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .daily(date)
      .then((r) => {
        if (!alive) return;
        setSummary(r);
        setSaved(r.note);
        setText(r.note?.body || '');
        setError('');
      })
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [date]);

  useEffect(() => {
    const t = setTimeout(() => reloadNotes(q), 250);
    return () => clearTimeout(t);
  }, [q, reloadNotes]);

  // leaving with unsaved text
  useEffect(() => {
    const warn = (e) => latest.current.dirty && (e.preventDefault(), (e.returnValue = ''));
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (latest.current.dirty) save();
    };
  }, [save]);

  const draft = useMemo(() => (summary ? draftFromDay(summary) : ''), [summary]);

  function insertDraft() {
    if (!draft) return toast('วันนี้ยังไม่มีงานในระบบให้ดึงมา', 'info');
    setText((t) => (t.trim() ? `${t.replace(/\s+$/, '')}\n\n${draft}` : draft));
    requestAnimationFrame(() => box.current?.focus());
  }

  async function rewrite() {
    if (!ai?.enabled) return toast('ยังไม่ได้ตั้งค่า API key ของ Claude ดูวิธีในไฟล์ .env.example', 'error');
    const from = text;
    setRewriting(true);
    try {
      const r = await api.rewriteFormal(from);
      setFormal({ from, text: r.text });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setRewriting(false);
    }
  }

  function acceptFormal() {
    setText(formal.text);
    setFormal(null);
    requestAnimationFrame(() => box.current?.focus());
  }

  async function copy() {
    const body = `สรุปงาน ${thaiDayHeading(date).replace('วันนี้ · ', '').replace('เมื่อวาน · ', '')}\n\n${text.trim()}`;
    try {
      await navigator.clipboard.writeText(body);
      toast('คัดลอกแล้ว วางใน LINE ได้เลย', 'ok');
    } catch {
      toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C', 'error');
    }
  }

  const missed = (dailyStatus?.missed || []).filter((d) => d !== date);
  const isToday = date === today;

  return (
    <div className="mx-auto max-w-[1440px]">
      <PageHeader title="สรุปงานรายวัน" stamp={thaiShort(date)} stampKey={date} sub="เขียนสรุปว่าวันนี้ทำอะไรไปบ้าง วันละหนึ่งหน้า บันทึกให้เองระหว่างพิมพ์">
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn btn-ghost min-h-10 px-2" onClick={() => go(shift(date, -1))} aria-label="วันก่อนหน้า">
            <ChevronLeft size={20} />
          </button>
          <ThaiDateInput value={date} onChange={(d) => go(d || today)} label="วันที่ของสรุป" max={today} />
          <button type="button" className="btn btn-ghost min-h-10 px-2" onClick={() => go(shift(date, 1))} disabled={isToday} aria-label="วันถัดไป">
            <ChevronRight size={20} />
          </button>
          {!isToday && (
            <button type="button" className="btn btn-outline min-h-10 py-1" onClick={() => go(today)}>
              วันนี้
            </button>
          )}
        </div>
      </PageHeader>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="leaf p-5" aria-label={`สรุปงาน ${thaiDayHeading(date)}`}>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <h2 className="font-stamp text-[19px] font-bold text-cover-deep">{thaiDayHeading(date)}</h2>
            <span className="num ml-auto text-sm" role="status">
              {loading ? (
                <span className="text-faint">กำลังโหลด…</span>
              ) : saving ? (
                <span className="inline-flex items-center gap-1.5 text-mute">
                  <LoaderCircle size={14} className="animate-spin" /> กำลังบันทึก…
                </span>
              ) : error ? (
                <span className="text-danger">{error}</span>
              ) : dirty ? (
                <span className="text-warn">ยังไม่ได้บันทึก</span>
              ) : saved ? (
                <span className="inline-flex items-center gap-1.5 text-ok">
                  <Check size={15} strokeWidth={2.6} /> บันทึกแล้ว {thaiStamp(saved.updated_at).split(' · ')[1]}
                </span>
              ) : summary?.dayOff ? (
                <span className="text-mute">วันหยุดประจำ (พฤหัส) · ไม่เขียนก็ได้</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-danger">
                  <TriangleAlert size={15} /> {isToday ? 'วันนี้ยังไม่ได้เขียน' : 'วันนี้ไม่ได้เขียนไว้'}
                </span>
              )}
            </span>
          </div>

          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                save();
              }
            }}
            disabled={loading}
            rows={16}
            aria-label="สรุปงานของวันนี้"
            placeholder={'วันนี้ทำอะไรไปบ้าง เช่น\n- นับสต๊อกสาขา…\n- ส่งของให้…\n- ปัญหาที่เจอ / พรุ่งนี้ต้องทำต่อ'}
            className="field min-h-80 resize-y text-[16px] leading-relaxed"
          />

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button type="button" className="btn btn-outline" onClick={insertDraft} disabled={loading} title="เอางานจากการ์ด ยอดขาย ส่งสินค้า และสต๊อกของวันนี้มาเป็นร่าง แล้วแก้ต่อเอง">
              <Sparkles size={17} />
              ดึงงานวันนี้มาช่วยเขียน
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={rewrite}
              disabled={loading || rewriting || !text.trim()}
              title={ai?.enabled ? 'ให้ Claude เรียบเรียงจากภาษาพูดเป็นภาษาทางการ (ส่งข้อความไปที่ Claude เฉพาะตอนกดปุ่มนี้)' : 'ต้องตั้งค่า API key ของ Claude ก่อน (ไฟล์ .env)'}
            >
              {rewriting ? <LoaderCircle size={17} className="animate-spin" /> : <WandSparkles size={17} />}
              {rewriting ? 'กำลังเรียบเรียง…' : 'เรียบเรียงเป็นภาษาทางการ'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={copy} disabled={!text.trim()}>
              <ClipboardCopy size={17} />
              คัดลอกไปส่ง LINE
            </button>
            <span className="ml-auto hidden text-sm text-faint sm:inline">บันทึกเองระหว่างพิมพ์ · Ctrl + S</span>
          </div>

          {formal && (
            <div className="rise mt-4 rounded-lg border-2 border-cover-deep/40 bg-wash p-4" role="region" aria-label="ข้อความที่เรียบเรียงแล้ว">
              <div className="mb-2 flex items-center gap-2">
                <WandSparkles size={17} className="text-cover-deep" />
                <h3 className="font-semibold text-cover-deep">เรียบเรียงเป็นภาษาทางการแล้ว</h3>
                <button type="button" onClick={() => setFormal(null)} aria-label="ปิด" className="ml-auto grid size-8 place-items-center rounded-md text-mute hover:bg-paper hover:text-ink">
                  <X size={18} />
                </button>
              </div>
              <p className="text-[16px] leading-relaxed whitespace-pre-line">{formal.text}</p>
              {formal.from !== text && <p className="mt-2 text-sm text-warn">ข้อความเดิมถูกแก้ไปหลังกดเรียบเรียง ถ้ากดใช้ จะแทนที่ข้อความปัจจุบันทั้งหมด</p>}
              <div className="mt-3 flex flex-wrap gap-2.5">
                <button type="button" className="btn btn-primary" onClick={acceptFormal}>
                  <Check size={17} />
                  ใช้ข้อความนี้
                </button>
                <button type="button" className="btn btn-ghost" onClick={rewrite} disabled={rewriting}>
                  เรียบเรียงใหม่
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setFormal(null)}>
                  ใช้ของเดิม
                </button>
              </div>
              <p className="mt-2 text-[13px] text-faint">เรียบเรียงโดย Claude ตรวจชื่อ ตัวเลข และเลขพัสดุอีกครั้งก่อนใช้</p>
            </div>
          )}
        </section>

        <aside className="grid gap-5">
          {missed.length > 0 && (
            <section className="leaf border-danger/40 p-4" aria-label="วันที่ยังไม่ได้เขียน">
              <h2 className="mb-2 flex items-center gap-2 font-semibold text-danger">
                <TriangleAlert size={17} /> ยังไม่ได้เขียน {missed.length} วัน
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {missed.map((d) => (
                  <button key={d} type="button" className="chip" onClick={() => go(d)}>
                    {thaiShort(d)}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="leaf p-4" aria-label="สรุปที่เขียนไว้">
            <h2 className="mb-3 flex items-center gap-2 font-stamp text-[17px] font-bold text-cover-deep">
              <NotebookText size={18} /> ที่เขียนไว้
              {notes && <span className="num text-sm font-normal text-mute">{notes.length} วัน</span>}
            </h2>
            <div className="mb-3">
              <SearchBox value={q} onChange={setQ} placeholder="ค้นหาในสรุป" icon={Search} />
            </div>
            {notes === null ? (
              <p className="text-faint">กำลังโหลด…</p>
            ) : notes.length === 0 ? (
              <p className="text-mute">{q ? 'ไม่พบคำนี้ในสรุปที่เขียนไว้' : 'ยังไม่มีสรุปที่เขียนไว้ เริ่มเขียนของวันนี้ได้เลย'}</p>
            ) : (
              <ul className="-mx-2 grid max-h-[60vh] gap-0.5 overflow-y-auto">
                {notes.map((n) => (
                  <li key={n.date}>
                    <button
                      type="button"
                      onClick={() => go(n.date)}
                      aria-current={n.date === date ? 'date' : undefined}
                      className={['w-full rounded-md px-2 py-2 text-left hover:bg-wash', n.date === date ? 'bg-wash ring-1 ring-cover-deep/30' : ''].join(' ')}
                    >
                      <span className="block text-sm font-semibold text-cover-deep">{thaiDayHeading(n.date)}</span>
                      <span className="line-clamp-2 text-[14px] text-mute">{n.body}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
