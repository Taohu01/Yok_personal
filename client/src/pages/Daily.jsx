import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, ClipboardCopy, LoaderCircle, NotebookText, Search, Sparkles, TriangleAlert, WandSparkles } from 'lucide-react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { fromISO, thaiDayHeading, thaiShort, thaiStamp, todayISO } from '../lib/thai.js';
import { draftFromDay, formalPrompt, hasBlock, mergeDraft, splitTitle, withTitle } from '../lib/dailyDraft.js';
import { PageHeader, SearchBox } from '../components/ui.jsx';
import { ThaiDateInput } from '../components/ThaiDate.jsx';

const shift = (iso, n) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return todayISO(d);
};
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
  const [pulling, setPulling] = useState(false);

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

  // ดึงงานวันนี้: read the day again (it may have moved on since the page opened), then add the
  // block, or update it in place with the time; nothing happens when it already says the same
  async function insertDraft() {
    setPulling(true);
    try {
      const fresh = await api.daily(date);
      setSummary(fresh);
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      // the title (date + role) is kept on top; the block is found and updated in what is below it
      // what the app wrote last time for this day: lets an update tell the writer's own lines from the app's
      const baseKey = `yok.daily.pulled.${date}`;
      const r = mergeDraft(splitTitle(latest.current.text).body, draftFromDay(fresh), time, localStorage.getItem(baseKey));
      if (r.status === 'empty') return toast('วันนี้ยังไม่มีงานในระบบให้ดึงมา', 'info');
      localStorage.setItem(baseKey, r.block);
      const next = withTitle(r.text, date);
      if (next === latest.current.text) return toast('งานในระบบยังเหมือนเดิม ไม่มีอะไรต้องอัปเดต', 'info');
      setText(next);
      toast(r.status === 'updated' ? `อัปเดตงานจากระบบแล้ว (${time})` : r.status === 'same' ? 'ใส่หัวเรื่องให้แล้ว งานในระบบยังเหมือนเดิม' : 'ดึงงานวันนี้มาแล้ว แก้ต่อได้เลย', 'ok');
      requestAnimationFrame(() => box.current?.focus());
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setPulling(false);
    }
  }

  // เรียบเรียงเป็นภาษาทางการ: copy the ask plus the summary, then open ChatGPT to paste it in
  async function rewrite() {
    try {
      await navigator.clipboard.writeText(formalPrompt(text));
    } catch {
      return toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกด Ctrl+C', 'error');
    }
    window.open('https://chatgpt.com/', '_blank', 'noopener');
    toast('คัดลอกแล้ว วาง (Ctrl+V) ในช่องแชตของ ChatGPT ได้เลย', 'ok');
  }

  async function copy() {
    // a summary that already has its title goes as it is; otherwise it gets a short heading
    const body = splitTitle(text).had ? text.trim() : `สรุปงาน ${thaiDayHeading(date).replace('วันนี้ · ', '').replace('เมื่อวาน · ', '')}\n\n${text.trim()}`;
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
            <button
              type="button"
              className="btn btn-outline"
              onClick={insertDraft}
              disabled={loading || pulling}
              title="เอางานจากการ์ด ยอดขาย ส่งสินค้า สต๊อก และติดตามทวงหนี้ของวันนี้มาเขียน กดอีกครั้งเพื่ออัปเดตเป็นข้อมูลล่าสุด"
            >
              {pulling ? <LoaderCircle size={17} className="animate-spin" /> : <Sparkles size={17} />}
              {hasBlock(text) ?'อัปเดตงานวันนี้' : 'ดึงงานวันนี้มาช่วยเขียน'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={rewrite}
              disabled={loading || !text.trim()}
              title="คัดลอกสรุปพร้อมคำสั่งให้เรียบเรียง แล้วเปิด ChatGPT ให้วางต่อ"
            >
              <WandSparkles size={17} />
              เรียบเรียงเป็นภาษาทางการ
            </button>
            <button type="button" className="btn btn-ghost" onClick={copy} disabled={!text.trim()}>
              <ClipboardCopy size={17} />
              คัดลอกไปส่ง LINE
            </button>
            <span className="ml-auto hidden text-sm text-faint sm:inline">บันทึกเองระหว่างพิมพ์ · Ctrl + S</span>
          </div>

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
