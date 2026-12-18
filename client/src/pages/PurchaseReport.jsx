// ใบสั่งซื้อ as a picture / PDF: one supplier's order (?supplier=…) or every supplier's, for a day.
// The server opens this page hidden (/purchase/report?date&supplier) and captures it.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { num, thaiShort, todayISO } from '../lib/thai.js';
import { NO_SUPPLIER, SHEETS, baht, bySupplier, fullThai } from '../lib/purchase.js';

const same = (a, b) => String(a).replace(/\s+/g, ' ').trim().toLowerCase() === String(b).replace(/\s+/g, ' ').trim().toLowerCase();

function Sheet({ g, date, printed, buyer, sheet }) {
  // price columns only once some line on this sheet has a ราคาส่ง
  const priced = g.amount > 0;
  return (
    <section className="break-after-page">
      <header className="bg-cover px-8 py-5 text-cover-ink">
        <h1 className="flex items-center gap-3 font-stamp text-[26px] leading-tight font-bold">
          {sheet === 'approve' ? 'ใบขออนุมัติสั่งซื้อ' : 'ใบสั่งซื้อ'}
          <span className="rounded-full bg-cover-ink px-3 py-0.5 font-sans text-[16px] font-bold text-cover-deep">{g.supplier || NO_SUPPLIER}</span>
        </h1>
        <div className="mt-1 flex items-baseline justify-between gap-4 text-[15px] text-cover-mute">
          <span>วันที่ {fullThai(date)}</span>
          <span className="num">
            {num(g.items.length)} รายการ · {num(g.qty)} ชิ้น{priced ? ` · ${baht(g.amount)} บาท` : ''}
          </span>
        </div>
      </header>
      <table className="w-full table-fixed border-collapse text-[14px]">
        <thead>
          <tr className="border-b-2 border-cover/30 bg-wash text-left text-[12px] text-mute">
            <th className="w-[64px] py-2 pr-2 pl-6 text-right font-semibold">ลำดับ</th>
            <th className="px-2 py-2 font-semibold">รายการสั่งซื้อ</th>
            <th className="w-[84px] px-2 py-2 font-semibold">สี</th>
            <th className="w-[60px] px-2 py-2 text-right font-semibold">จำนวน</th>
            {priced && <th className="w-[84px] px-2 py-2 text-right font-semibold">ราคาส่ง/ชิ้น</th>}
            {priced && <th className="w-[96px] px-2 py-2 text-right font-semibold">รวมเงิน</th>}
            <th className="w-[120px] px-2 py-2 font-semibold">สาขาที่จัดซื้อ</th>
            <th className="w-[100px] px-2 py-2 font-semibold">ผู้จัดซื้อ</th>
            <th className="w-[104px] px-2 py-2 font-semibold">ผู้จำหน่าย</th>
            <th className="w-[100px] py-2 pr-6 pl-2 font-semibold">อนุมัติ</th>
          </tr>
        </thead>
        <tbody>
          {g.items.map((it, i) => (
            <tr key={it.ids[0]} className="break-inside-avoid border-b border-seam-soft align-top">
              <td className="num py-2 pr-2 pl-6 text-right text-mute">{i + 1}</td>
              <td className="px-2 py-2">
                <div className="font-semibold">{it.product}</div>
                {it.notes.map((n) => (
                  <div key={n} className="text-[11px] text-mute">
                    หมายเหตุ {n}
                  </div>
                ))}
              </td>
              <td className="px-2 py-2">{it.color || '—'}</td>
              <td className="num px-2 py-2 text-right text-[16px] font-bold">{num(it.qty)}</td>
              {priced && <td className="num px-2 py-2 text-right">{it.price !== null ? baht(it.price) : it.amount ? 'หลายราคา' : '—'}</td>}
              {priced && <td className="num px-2 py-2 text-right font-semibold">{it.amount ? baht(it.amount) : '—'}</td>}
              <td className="px-2 py-2">{it.buyer}</td>
              <td className="px-2 py-2">{buyer}</td>
              <td className="px-2 py-2">{g.supplier || NO_SUPPLIER}</td>
              <td className="py-2 pr-6 pl-2 font-semibold">{it.mixed ? 'หลายคน' : it.approver}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-wash font-bold">
            <td />
            <td className="px-2 py-2 text-right">รวม</td>
            <td />
            <td className="num px-2 py-2 text-right text-[16px]">{num(g.qty)}</td>
            {priced && <td />}
            {priced && <td className="num px-2 py-2 text-right text-[16px]">{baht(g.amount)}</td>}
            <td colSpan={4} className="py-2 pr-6 pl-2 text-right text-[11px] font-normal text-mute">
              พิมพ์ {printed}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

export default function PurchaseReportPage() {
  const [params] = useSearchParams();
  const date = params.get('date') || todayISO();
  const supplier = params.get('supplier'); // null = every supplier
  const sheet = SHEETS[params.get('sheet')] ? params.get('sheet') : 'approve';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.purchase(date).then(setData, (e) => setError(e.message));
  }, [date]);
  const groups = useMemo(() => {
    const all = data ? bySupplier(data.lines, data.branches, sheet) : [];
    return supplier === null ? all : all.filter((g) => same(g.supplier, supplier));
  }, [data, supplier, sheet]);
  const now = new Date();
  const printed = `${thaiShort(todayISO(now))} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return (
    <div data-report-ready={error || (data ? 'ok' : undefined)} className="bg-paper font-sans text-ink" style={{ width: 960 }}>
      <style>{'html, body { background: #fffdf6; -webkit-print-color-adjust: exact; print-color-adjust: exact }'}</style>
      {!data ? (
        <p className="p-8 text-center text-mute">{error || 'กำลังโหลด…'}</p>
      ) : groups.length === 0 ? (
        <p className="p-8 text-center text-mute">วันที่ {fullThai(date)} ไม่มีรายการสั่ง</p>
      ) : (
        groups.map((g, i) => (
          <div key={g.supplier || '-'} className={i ? 'mt-6' : ''}>
            <Sheet g={g} date={date} printed={printed} buyer={data.settings?.buyer || ''} sheet={sheet} />
          </div>
        ))
      )}
    </div>
  );
}
