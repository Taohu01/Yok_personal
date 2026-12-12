// สต๊อกซัพ as one list to hand on (Excel / PDF): every supplier's stock merged, no supplier names.
import ExcelJS from 'exceljs';
import { mergeStock } from '../client/src/lib/stockSearch.js';
import { thaiDate } from './export.js';

export const STOCK_TITLE = 'สต๊อกสินค้าพร้อมส่ง';

/** Rows of the export: the merged list (see mergeStock), from supplier_stock rows. */
export const exportLines = (items) => mergeStock(items);

export async function stockXlsx(items, { prices = true, date = new Date() } = {}) {
  const lines = exportLines(items);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'yok สมุดงาน';
  const ws = wb.addWorksheet('สต๊อก');
  const head = ['ลำดับ', 'ยี่ห้อ', 'รุ่นสินค้า', 'สี', 'คงเหลือ', ...(prices ? ['ราคาส่ง', 'ราคาปลีก'] : [])];
  ws.columns = [{ width: 7 }, { width: 13 }, { width: 46 }, { width: 18 }, { width: 10 }, ...(prices ? [{ width: 13 }, { width: 13 }] : [])];
  const font = { name: 'Tahoma', size: 11 };
  const thin = { style: 'thin', color: { argb: 'FFC9D3D3' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  ws.mergeCells(1, 1, 1, head.length);
  Object.assign(ws.getCell(1, 1), { value: `${STOCK_TITLE} ${thaiDate(date)}`, font: { ...font, size: 15, bold: true, color: { argb: 'FF005A9C' } } });
  ws.getRow(1).height = 26;
  const h = ws.getRow(3);
  h.values = head;
  h.eachCell((c) => {
    c.font = { ...font, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF005A9C' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = border;
  });
  lines.forEach((l, i) => {
    const row = ws.getRow(4 + i);
    row.values = [i + 1, l.brand, l.product, l.color, l.qty ?? '', ...(prices ? [l.price ?? '', l.retail ?? ''] : [])];
    row.eachCell({ includeEmpty: true }, (c, n) => {
      c.font = font;
      c.border = border;
      c.alignment = { vertical: 'middle', horizontal: n === 1 || n >= 5 ? 'right' : 'left' };
      if (n >= 6) c.numFmt = '#,##0.##';
    });
  });
  const total = ws.getRow(4 + lines.length);
  total.values = ['', '', 'รวม', `${lines.length} รายการ`, lines.reduce((s, l) => s + (l.qty || 0), 0)];
  total.eachCell((c) => (c.font = { ...font, bold: true }));
  total.getCell(5).alignment = { horizontal: 'right' };
  ws.views = [{ state: 'frozen', ySplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
