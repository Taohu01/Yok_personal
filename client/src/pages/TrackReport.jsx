// เลขพัสดุ as a PDF: the branches with parcel numbers among the send-outs in view on ติดตามสินค้า.
// The server opens this page hidden (/tracking/report?…) and prints it to one PDF page.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { MONTH_FULL, fromISO, num, thaiShort } from '../lib/thai.js';
import { shipmentsInView, withParcels } from '../lib/trackFilter.js';

export const TRACK_REPORT_WIDTH = 800;
const fullThai = (iso) => {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTH_FULL[d.getMonth()]} ${d.getFullYear() + 543}`;
};
const SHOW = { active: 'รอบส่งที่ยังไม่ถึง', done: 'รอบส่งที่ถึงแล้ว', all: 'รอบส่งทั้งหมด' };

export default function TrackReportPage() {
  const [params] = useSearchParams();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const show = params.get('show') || 'active';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.tracking().then(setData, (e) => setError(e.message));
  }, []);

  const rows = useMemo(() => (data ? withParcels(shipmentsInView(data.shipments, { from, to, show })) : []), [data, from, to, show]);
  const oneDay = !!from && (!to || to === from);
  const scope = from || to ? (oneDay ? `ส่งวันที่ ${fullThai(from)}` : `ส่งวันที่ ${from ? fullThai(from) : '…'} – ${fullThai(to || from)}`) : SHOW[show] || SHOW.active;
  const parcels = rows.reduce((n, s) => n + s.parcels.length, 0);
  const branches = new Set(rows.map((s) => s.customer_no || s.customer_name)).size;
  const now = new Date();
  const printed = `${thaiShort(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return (
    <div data-report-ready={error || (data ? 'ok' : undefined)} className="bg-paper font-sans text-ink" style={{ width: TRACK_REPORT_WIDTH }}>
      <style>{'html, body { background: #fffdf6; -webkit-print-color-adjust: exact; print-color-adjust: exact }'}</style>
      <header className="bg-cover px-8 py-5 text-cover-ink">
        <h1 className="flex items-center gap-3 font-stamp text-[26px] leading-tight font-bold">
          เลขพัสดุ
          <span className="rounded-full bg-cover-ink px-3 py-0.5 font-sans text-[15px] font-bold text-cover-deep">ขนส่ง J&amp;T Express</span>
        </h1>
        <div className="mt-1 flex items-baseline justify-between gap-4 text-[15px] text-cover-mute">
          <span>{scope}</span>
          <span className="num">
            {num(branches)} สาขา · {num(parcels)} เลขพัสดุ
          </span>
        </div>
      </header>

      {!data ? (
        <p className="p-8 text-center text-mute">{error || 'กำลังโหลด…'}</p>
      ) : rows.length === 0 ? (
        <p className="p-8 text-center text-mute">ไม่มีสาขาที่มีเลขพัสดุในช่วงนี้</p>
      ) : (
        <table className="w-full border-collapse text-[15px]">
          <thead>
            <tr className="border-b-2 border-cover/30 bg-wash text-left text-[13px] text-mute">
              <th className="w-12 py-2 pl-8 pr-2 text-right font-semibold">#</th>
              <th className="px-3 py-2 font-semibold">สาขา</th>
              <th className="px-3 py-2 font-semibold">เลขพัสดุ J&amp;T</th>
              {!oneDay && <th className="py-2 pr-8 pl-3 text-right font-semibold">ส่งวันที่</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={s.id} className="border-b border-seam-soft align-top break-inside-avoid">
                <td className="num py-2.5 pl-8 pr-2 text-right text-mute">{i + 1}</td>
                <td className="px-3 py-2.5">
                  <div className="font-semibold">{s.customer_name || 'ไม่ระบุสาขา'}</div>
                  {s.customer_no && <div className="num text-[12px] text-mute">{s.customer_no}</div>}
                </td>
                <td className={['px-3 py-2.5', oneDay ? 'pr-8' : ''].join(' ')}>
                  {s.parcels.map((p) => (
                    <div key={p.id} className="num font-semibold tracking-wide">
                      {p.tracking}
                    </div>
                  ))}
                </td>
                {!oneDay && <td className="num py-2.5 pr-8 pl-3 text-right whitespace-nowrap text-mute">{thaiShort(s.created_at.slice(0, 10))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <footer className="flex justify-between px-8 py-3 text-[12px] text-faint">
        <span>สมุดงาน · ติดตามสินค้า</span>
        <span className="num">พิมพ์เมื่อ {printed}</span>
      </footer>
    </div>
  );
}
