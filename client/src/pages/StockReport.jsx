// สต๊อกซัพ merged into one list without supplier names, for a PDF to hand on.
// The server opens this page hidden (/purchase/stock-report?price=1|0) and captures it.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { num, thaiShort, todayISO } from '../lib/thai.js';
import { mergeStock } from '../lib/stockSearch.js';
import { fullThai } from '../lib/purchase.js';

const money = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 }));

export default function StockReportPage() {
  const [params] = useSearchParams();
  const prices = params.get('price') !== '0';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.supplierStock().then(setData, (e) => setError(e.message));
  }, []);
  const lines = useMemo(() => (data ? mergeStock(data.items) : []), [data]);
  const qty = lines.reduce((s, l) => s + (l.qty || 0), 0);
  const now = new Date();
  const printed = `${thaiShort(todayISO(now))} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return (
    <div data-report-ready={error || (data ? 'ok' : undefined)} className="bg-paper font-sans text-ink" style={{ width: 800 }}>
      <style>{'html, body { background: #fffdf6; -webkit-print-color-adjust: exact; print-color-adjust: exact }'}</style>
      {!data ? (
        <p className="p-8 text-center text-mute">{error || 'กำลังโหลด…'}</p>
      ) : (
        <>
          <header className="bg-cover px-8 py-5 text-cover-ink">
            <h1 className="font-stamp text-[26px] leading-tight font-bold">สต๊อกสินค้าพร้อมส่ง</h1>
            <div className="mt-1 flex items-baseline justify-between gap-4 text-[15px] text-cover-mute">
              <span>วันที่ {fullThai(todayISO(now))}</span>
              <span className="num">
                {num(lines.length)} รายการ{qty ? ` · ${num(qty)} ชิ้น` : ''}
              </span>
            </div>
          </header>
          <table className="w-full table-fixed border-collapse text-[14px]">
            <thead>
              <tr className="border-b-2 border-cover/30 bg-wash text-left text-[12px] text-mute">
                <th className="w-[64px] py-2 pr-2 pl-6 text-right font-semibold">ลำดับ</th>
                <th className="w-[96px] px-2 py-2 font-semibold">ยี่ห้อ</th>
                <th className="px-2 py-2 font-semibold">รุ่นสินค้า</th>
                <th className="w-[130px] px-2 py-2 font-semibold">สี</th>
                <th className={['w-[80px] py-2 pl-2 text-right font-semibold', prices ? 'pr-2' : 'pr-6'].join(' ')}>คงเหลือ</th>
                {prices && <th className="w-[96px] px-2 py-2 text-right font-semibold">ราคาส่ง</th>}
                {prices && <th className="w-[104px] py-2 pr-6 pl-2 text-right font-semibold">ราคาปลีก</th>}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={`${l.product}|${l.color}`} className="break-inside-avoid border-b border-seam-soft align-top">
                  <td className="num py-1.5 pr-2 pl-6 text-right text-mute">{i + 1}</td>
                  <td className="px-2 py-1.5 text-[12px] text-mute">{l.brand || '—'}</td>
                  <td className="px-2 py-1.5 font-semibold">{l.product}</td>
                  <td className="px-2 py-1.5">{l.color || '—'}</td>
                  <td className={['num py-1.5 pl-2 text-right font-bold', prices ? 'pr-2' : 'pr-6'].join(' ')}>{l.qty === null ? '—' : num(l.qty)}</td>
                  {prices && <td className="num px-2 py-1.5 text-right">{money(l.price)}</td>}
                  {prices && <td className="num py-1.5 pr-6 pl-2 text-right">{money(l.retail)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-6 py-3 text-right text-[11px] text-mute">พิมพ์ {printed}</p>
        </>
      )}
    </div>
  );
}
