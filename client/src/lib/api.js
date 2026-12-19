async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      ...options,
      headers: options.body instanceof FormData ? options.headers : { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch {
    throw new Error('ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจว่ารัน npm run dev อยู่หรือไม่');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `เกิดข้อผิดพลาด (${res.status})`);
  return data;
}

const qs = (params) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v && v !== 'all') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  cards: () => request('/api/cards'),
  createCard: (card) => request('/api/cards', { method: 'POST', body: JSON.stringify(card) }),
  updateCard: (id, patch) => request(`/api/cards/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteCard: (id) => request(`/api/cards/${id}`, { method: 'DELETE' }),
  addCardImages: (id, files) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return request(`/api/cards/${id}/images`, { method: 'POST', body: fd });
  },
  deleteCardImage: (id) => request(`/api/card-images/${id}`, { method: 'DELETE' }),

  daily: (date) => request(`/api/daily${qs({ date })}`),
  dailyStatus: () => request('/api/daily/status'),
  dailyNotes: (q) => request(`/api/daily/notes${qs({ q })}`),
  saveDailyNote: (date, body) => request(`/api/daily/notes/${date}`, { method: 'PUT', body: JSON.stringify({ body }) }),

  // ติดตามทวงหนี้
  debts: () => request('/api/debts'),
  importDebts: (files) => {
    const fd = new FormData();
    for (const f of [].concat(files)) fd.append('files', f);
    return request('/api/debts/import', { method: 'POST', body: fd });
  },
  deleteDebt: (id) => request(`/api/debts/${id}`, { method: 'DELETE' }),
  // ใกล้ครบกำหนด (PDF "รายชื่อที่ต้องทวงค่างวด")
  upcoming: (sent) => request(`/api/debts/upcoming${sent ? `?sent=${sent}` : ''}`),
  importUpcoming: (files) => {
    const fd = new FormData();
    for (const f of [].concat(files)) fd.append('files', f);
    return request('/api/debts/upcoming/import', { method: 'POST', body: fd });
  },
  setUpcomingNotified: (id, on) => request(`/api/debts/upcoming/${id}`, { method: 'PATCH', body: JSON.stringify({ notified: on }) }),
  setDebtFlag: (id, flag, on) => request(`/api/debts/${id}`, { method: 'PATCH', body: JSON.stringify({ [flag]: on }) }),
  addDebtNote: (id, note) => request(`/api/debts/${id}/notes`, { method: 'POST', body: JSON.stringify(note) }),
  updateDebtNote: (id, note) => request(`/api/debt-notes/${id}`, { method: 'PATCH', body: JSON.stringify(note) }),
  deleteDebtNote: (id) => request(`/api/debt-notes/${id}`, { method: 'DELETE' }),

  // ปิดเคส
  closedCases: () => request('/api/closed-cases'),
  readClosedCases: (files) => {
    const fd = new FormData();
    for (const f of [].concat(files)) fd.append('files', f);
    return request('/api/closed-cases/read', { method: 'POST', body: fd });
  },
  addClosedCases: (cases) => request('/api/closed-cases', { method: 'POST', body: JSON.stringify({ cases }) }),
  updateClosedCase: (id, patch) => request(`/api/closed-cases/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteClosedCase: (id) => request(`/api/closed-cases/${id}`, { method: 'DELETE' }),

  // ใบสั่งซื้อ
  branches: () => request('/api/branches'),
  addBranch: (b) => request('/api/branches', { method: 'POST', body: JSON.stringify(b) }),
  /** Many branches at once, one per line ("กข สาขาตัวอย่าง"). */
  addBranches: (text) => request('/api/branches', { method: 'POST', body: JSON.stringify({ text }) }),
  updateBranch: (id, patch) => request(`/api/branches/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteBranch: (id) => request(`/api/branches/${id}`, { method: 'DELETE' }),
  purchase: (date) => request(`/api/purchase${qs({ date })}`),
  addPurchaseLine: (line) => request('/api/purchase/lines', { method: 'POST', body: JSON.stringify(line) }),
  updatePurchaseLine: (id, patch) => request(`/api/purchase/lines/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deletePurchaseLine: (id) => request(`/api/purchase/lines/${id}`, { method: 'DELETE' }),
  supplierStock: () => request('/api/supplier-stock'),
  /** Stock lists, several files at once; each file's supplier is worked out unless `supplier` is given. */
  importSupplierStock: (files, supplier) => {
    const fd = new FormData();
    for (const f of [].concat(files)) fd.append('files', f);
    if (supplier) fd.append('supplier', supplier);
    return request('/api/supplier-stock/import', { method: 'POST', body: fd });
  },
  saveStockSettings: (s) => request('/api/supplier-stock/settings', { method: 'PUT', body: JSON.stringify(s) }),
  deleteSupplierStock: (supplier) => request(`/api/supplier-stock${qs({ supplier })}`, { method: 'DELETE' }),
  approvePurchase: (ids, approver) => request('/api/purchase/approve', { method: 'POST', body: JSON.stringify({ ids, approver }) }),
  savePoSettings: (s) => request('/api/purchase/settings', { method: 'PUT', body: JSON.stringify(s) }),

  imports: () => request('/api/imports'),
  /** Stock report(s) and/or an IMEI list; an IMEI list alone attaches to `importId`. */
  upload: (files, importId) => {
    const fd = new FormData();
    for (const f of [].concat(files)) fd.append('files', f);
    if (importId) fd.append('importId', String(importId));
    return request('/api/imports', { method: 'POST', body: fd });
  },
  deleteImport: (id) => request(`/api/imports/${id}`, { method: 'DELETE' }),
  summary: (id, filters) => request(`/api/imports/${id}/summary${qs(filters)}`),
  rows: (id) => request(`/api/imports/${id}/rows`),
  exportUrl: (id, fmt, filters) => `/api/imports/${id}/export.${fmt}${qs(filters)}`,

  // สรุปยอดรายวัน
  sales: () => request('/api/sales'),
  salesToday: () => request('/api/sales/today'),
  uploadSales: (files) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return request('/api/sales', { method: 'POST', body: fd });
  },
  createSale: (body) => request('/api/sales/manual', { method: 'POST', body: JSON.stringify(body) }),
  updateSale: (id, patch) => request(`/api/sales/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteSale: (id) => request(`/api/sales/${id}`, { method: 'DELETE' }),
  addSlips: (id, files) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return request(`/api/sales/${id}/slips`, { method: 'POST', body: fd });
  },
  updateSlip: (id, patch) => request(`/api/slips/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteSlip: (id) => request(`/api/slips/${id}`, { method: 'DELETE' }),
  dayExportUrl: (date, fmt) => `/api/sales/day/${date}/export.${fmt}`,

  // ติดตามสินค้า
  tracking: () => request('/api/tracking'),
  uploadTrackInvoices: (files) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return request('/api/tracking/invoices', { method: 'POST', body: fd });
  },
  deleteTrackInvoice: (id) => request(`/api/tracking/invoices/${id}`, { method: 'DELETE' }),
  unshipInvoice: (id) => request(`/api/tracking/invoices/${id}/unship`, { method: 'POST' }),
  ship: (body) => request('/api/tracking/ship', { method: 'POST', body: JSON.stringify(body) }),
  addTrackParcels: (id, trackings) => request(`/api/tracking/shipments/${id}/parcels`, { method: 'POST', body: JSON.stringify({ trackings }) }),
  addInvoicesToShipment: (id, ids) => request(`/api/tracking/shipments/${id}/invoices`, { method: 'POST', body: JSON.stringify({ ids }) }),
  deleteTrackParcel: (id) => request(`/api/tracking/parcels/${id}`, { method: 'DELETE' }),
  setShipmentNote: (id, note) => request(`/api/tracking/shipments/${id}`, { method: 'PATCH', body: JSON.stringify({ note }) }),
  unship: (id) => request(`/api/tracking/shipments/${id}/unship`, { method: 'POST' }),
  /** Pictures / spreadsheets of the courier sheet -> rows with a suggested customer (nothing saved yet). */
  scanTracking: (files) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    return request('/api/tracking/scan', { method: 'POST', body: fd });
  },
  applyScan: (rows) => request('/api/tracking/scan/apply', { method: 'POST', body: JSON.stringify({ rows }) }),
  setParcelState: (id, state) => request(`/api/tracking/parcels/${id}`, { method: 'PATCH', body: JSON.stringify({ state }) }),
  setShipmentState: (id, state) => request(`/api/tracking/shipments/${id}/state`, { method: 'POST', body: JSON.stringify({ state }) }),
};
