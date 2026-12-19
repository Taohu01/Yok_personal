import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = process.env.YOK_DB || join(root, 'data', 'yok.db');
if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS cards (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    detail      TEXT    NOT NULL DEFAULT '',
    work_date   TEXT    NOT NULL,              -- YYYY-MM-DD (ค.ศ.)
    status      TEXT    NOT NULL DEFAULT 'doing' CHECK (status IN ('doing','done')),
    priority    TEXT    NOT NULL DEFAULT 'mid'   CHECK (priority IN ('high','mid','low')),
    minutes     INTEGER NOT NULL DEFAULT 0,
    tags        TEXT    NOT NULL DEFAULT '[]', -- JSON array
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS imports (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    filename     TEXT    NOT NULL,
    file_type    TEXT    NOT NULL,
    title        TEXT    NOT NULL DEFAULT '',
    branches     TEXT    NOT NULL DEFAULT '',
    line_count   INTEGER NOT NULL DEFAULT 0,
    skipped      TEXT    NOT NULL DEFAULT '[]', -- JSON array of {line, reason, text}
    created_at   TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS stock_rows (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    import_id  INTEGER NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
    line       INTEGER NOT NULL,
    brand      TEXT    NOT NULL,
    model      TEXT    NOT NULL,
    capacity   TEXT    NOT NULL DEFAULT '',
    category   TEXT    NOT NULL DEFAULT '',
    condition  TEXT    NOT NULL CHECK (condition IN ('new','used')),
    sku        TEXT    NOT NULL DEFAULT '',
    color      TEXT    NOT NULL DEFAULT '',
    supplier   TEXT    NOT NULL DEFAULT '',
    qty        INTEGER NOT NULL,
    cost       REAL,
    retail     REAL,
    wholesale  REAL
  );
  CREATE INDEX IF NOT EXISTS stock_rows_import ON stock_rows(import_id);

  -- one row per unit (IMEI / serial) from "รายงานสินค้าราคาขายปลีกและขายส่ง", attached to a stock import
  CREATE TABLE IF NOT EXISTS stock_imeis (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    import_id  INTEGER NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
    line       INTEGER NOT NULL,
    sku        TEXT    NOT NULL DEFAULT '',
    name       TEXT    NOT NULL DEFAULT '',   -- the model line as the report prints it
    condition  TEXT    NOT NULL DEFAULT 'new',
    branch     TEXT    NOT NULL DEFAULT '',
    imei       TEXT    NOT NULL,
    retail     REAL,
    wholesale  REAL,
    note       TEXT    NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS stock_imeis_import ON stock_imeis(import_id);

  -- สรุปยอดรายวัน: one row per sales receipt (ใบเสร็จ)
  CREATE TABLE IF NOT EXISTS sales (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_no  TEXT    NOT NULL DEFAULT '',
    sale_date   TEXT    NOT NULL,               -- YYYY-MM-DD (ค.ศ.)
    sale_time   TEXT    NOT NULL DEFAULT '',    -- HH:MM from the receipt, if printed
    buyer       TEXT    NOT NULL DEFAULT '',
    discount    REAL    NOT NULL DEFAULT 0,     -- all discounts on the bill (items + bill)
    net         REAL,                           -- ยอดสุทธิ
    note        TEXT    NOT NULL DEFAULT '',
    file_name   TEXT    NOT NULL DEFAULT '',    -- the receipt PDF as uploaded
    file_path   TEXT    NOT NULL DEFAULT '',    -- stored under data/files
    issues      TEXT    NOT NULL DEFAULT '[]',  -- JSON: what the reader could not find
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS sales_receipt_no ON sales(receipt_no) WHERE receipt_no != '';
  CREATE INDEX IF NOT EXISTS sales_date ON sales(sale_date);

  CREATE TABLE IF NOT EXISTS sale_items (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id   INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    line      INTEGER NOT NULL,
    sku       TEXT    NOT NULL DEFAULT '',
    name      TEXT    NOT NULL,
    imei      TEXT    NOT NULL DEFAULT '',
    qty       REAL    NOT NULL DEFAULT 1,
    price     REAL,
    discount  REAL    NOT NULL DEFAULT 0,
    amount    REAL
  );
  CREATE INDEX IF NOT EXISTS sale_items_sale ON sale_items(sale_id);

  -- customer transfer slips; one receipt can have several
  CREATE TABLE IF NOT EXISTS sale_slips (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id     INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    file_name   TEXT    NOT NULL,
    file_path   TEXT    NOT NULL,
    mime        TEXT    NOT NULL DEFAULT '',
    amount      REAL,                           -- typed in by hand when wanted
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS sale_slips_sale ON sale_slips(sale_id);
`);

// ติดตามสินค้า: transfer invoices grouped by customer (branch); a shipment is one send-out
// round to a customer, holding the invoices that went in it and its J&T tracking numbers.
db.exec(`
  CREATE TABLE IF NOT EXISTS track_shipments (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_no    TEXT    NOT NULL DEFAULT '',
    customer_name  TEXT    NOT NULL DEFAULT '',
    note           TEXT    NOT NULL DEFAULT '',
    created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS track_invoices (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    inv_no         TEXT    NOT NULL UNIQUE,
    inv_date       TEXT    NOT NULL DEFAULT '',   -- YYYY-MM-DD (ค.ศ.)
    inv_time       TEXT    NOT NULL DEFAULT '',
    customer_no    TEXT    NOT NULL DEFAULT '',
    customer_name  TEXT    NOT NULL DEFAULT '',
    salesman       TEXT    NOT NULL DEFAULT '',
    ref_no         TEXT    NOT NULL DEFAULT '',
    issuer         TEXT    NOT NULL DEFAULT '',
    filename       TEXT    NOT NULL DEFAULT '',
    shipment_id    INTEGER REFERENCES track_shipments(id) ON DELETE SET NULL,  -- NULL = still waiting for a tracking number
    created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS track_invoices_shipment ON track_invoices(shipment_id);

  CREATE TABLE IF NOT EXISTS track_items (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id   INTEGER NOT NULL REFERENCES track_invoices(id) ON DELETE CASCADE,
    line         INTEGER NOT NULL,
    sku          TEXT    NOT NULL DEFAULT '',
    description  TEXT    NOT NULL DEFAULT '',
    qty          REAL    NOT NULL DEFAULT 1,
    unit         TEXT    NOT NULL DEFAULT '',
    imei         TEXT    NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS track_items_invoice ON track_items(invoice_id);

  CREATE TABLE IF NOT EXISTS track_parcels (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    shipment_id  INTEGER NOT NULL REFERENCES track_shipments(id) ON DELETE CASCADE,
    tracking     TEXT    NOT NULL,
    state        TEXT    NOT NULL DEFAULT 'new',  -- new | moving | delivered | returned | problem | none
    last_type    TEXT    NOT NULL DEFAULT '',     -- latest scan type from J&T (Thai)
    last_desc    TEXT    NOT NULL DEFAULT '',
    last_time    TEXT    NOT NULL DEFAULT '',
    events       TEXT    NOT NULL DEFAULT '[]',   -- JSON, newest first
    checked_at   TEXT    NOT NULL DEFAULT '',
    error        TEXT    NOT NULL DEFAULT '',
    created_at   TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (shipment_id, tracking)
  );
  CREATE INDEX IF NOT EXISTS track_parcels_tracking ON track_parcels(tracking);

  -- the name a branch goes by on the courier's sheet -> the customer on the invoices,
  -- learned when a scanned row is saved so the same name matches by itself next time
  CREATE TABLE IF NOT EXISTS track_aliases (
    alias         TEXT PRIMARY KEY,               -- normalized sheet name (see parse/trackSheet.js)
    customer_no   TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL DEFAULT '',
    updated_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// columns added after the first release
const importCols = db.prepare('PRAGMA table_info(imports)').all().map((c) => c.name);
if (!importCols.includes('imei_file')) db.exec("ALTER TABLE imports ADD COLUMN imei_file TEXT NOT NULL DEFAULT ''");
// status set by hand for a send-out that has a note but no tracking numbers ('' = กำลังส่ง)
const shipmentCols = db.prepare('PRAGMA table_info(track_shipments)').all().map((c) => c.name);
if (!shipmentCols.includes('state')) db.exec("ALTER TABLE track_shipments ADD COLUMN state TEXT NOT NULL DEFAULT ''");
// การ์ดงาน: due date ('' = none) and pictures
const cardCols = db.prepare('PRAGMA table_info(cards)').all().map((c) => c.name);
if (!cardCols.includes('due_date')) db.exec("ALTER TABLE cards ADD COLUMN due_date TEXT NOT NULL DEFAULT ''");
db.exec(`
  CREATE TABLE IF NOT EXISTS card_images (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    card_id     INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    file_name   TEXT    NOT NULL,
    file_path   TEXT    NOT NULL,
    mime        TEXT    NOT NULL DEFAULT '',
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS card_images_card ON card_images(card_id);

  -- สรุปงานรายวัน: one entry per day, typed by hand
  CREATE TABLE IF NOT EXISTS daily_notes (
    date        TEXT PRIMARY KEY,                 -- YYYY-MM-DD (ค.ศ.)
    body        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );

  -- ติดตามทวงหนี้: cases brought in from the POS "ทะเบียนลูกค้าผิดนัดชำระ" export, one per contract
  CREATE TABLE IF NOT EXISTS debts (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_no    TEXT    NOT NULL UNIQUE,
    name           TEXT    NOT NULL DEFAULT '',
    phone          TEXT    NOT NULL DEFAULT '',
    id_card        TEXT    NOT NULL DEFAULT '',
    address        TEXT    NOT NULL DEFAULT '',
    occupation     TEXT    NOT NULL DEFAULT '',
    ref_name       TEXT    NOT NULL DEFAULT '',
    ref_phone      TEXT    NOT NULL DEFAULT '',
    model          TEXT    NOT NULL DEFAULT '',
    imei           TEXT    NOT NULL DEFAULT '',
    contract_date  TEXT    NOT NULL DEFAULT '',   -- YYYY-MM-DD (ค.ศ.)
    branch         TEXT    NOT NULL DEFAULT '',
    price          REAL,
    installment    REAL,
    paid           REAL,
    remaining      REAL,
    fine_manual    REAL,
    fine_late      REAL,
    unlock_fee     REAL,
    overdue_count  INTEGER,
    overdue_since  TEXT    NOT NULL DEFAULT '',   -- YYYY-MM-DD: the day it fell overdue
    days_late      INTEGER,                       -- as printed in the file; the page counts from overdue_since
    last_contact   TEXT    NOT NULL DEFAULT '',
    status         TEXT    NOT NULL DEFAULT '',
    pos_remark     TEXT    NOT NULL DEFAULT '',
    recorded_by    TEXT    NOT NULL DEFAULT '',
    in_latest      INTEGER NOT NULL DEFAULT 1,    -- 0: missing from the newest file that carried its status
    created_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at     TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );

  -- what was said to the customer, typed by hand; never touched by an import
  CREATE TABLE IF NOT EXISTS debt_notes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    debt_id     INTEGER NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
    note_date   TEXT    NOT NULL,                 -- YYYY-MM-DD (ค.ศ.)
    body        TEXT    NOT NULL,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS debt_notes_debt ON debt_notes(debt_id);

  CREATE TABLE IF NOT EXISTS debt_imports (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    filename    TEXT    NOT NULL,
    printed     TEXT    NOT NULL DEFAULT '',
    rows        INTEGER NOT NULL DEFAULT 0,
    added       INTEGER NOT NULL DEFAULT 0,
    gone        INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);
// ใบสั่งซื้อ: the shop's branches (kept here, not in the code: the names are the shop's own),
// and what each branch orders on a day, each line with the supplier it comes from
db.exec(`
  CREATE TABLE IF NOT EXISTS branches (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    code        TEXT    NOT NULL DEFAULT '',
    name        TEXT    NOT NULL UNIQUE,
    kind        TEXT    NOT NULL DEFAULT 'branch',
    active      INTEGER NOT NULL DEFAULT 1,
    sort        INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS po_lines (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    order_date  TEXT    NOT NULL,
    branch_id   INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    product     TEXT    NOT NULL,
    qty         INTEGER NOT NULL DEFAULT 1,
    supplier    TEXT    NOT NULL DEFAULT '',
    note        TEXT    NOT NULL DEFAULT '',
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS po_lines_date ON po_lines(order_date);

  -- สต๊อกซัพ: each supplier's latest stock list, offered while typing an order (a new list replaces the old)
  CREATE TABLE IF NOT EXISTS supplier_stock (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier    TEXT    NOT NULL,
    code        TEXT    NOT NULL DEFAULT '',
    product     TEXT    NOT NULL,
    color       TEXT    NOT NULL DEFAULT '',
    qty         INTEGER,
    price       REAL,
    retail      REAL,
    source      TEXT    NOT NULL DEFAULT '',
    imported_at TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS supplier_stock_supplier ON supplier_stock(supplier);

  -- ใบสั่งซื้อ: the buyer's name and who may approve, kept here so no real name sits in the code
  CREATE TABLE IF NOT EXISTS po_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );

  -- ปิดเคส: closed contracts, read from screenshots of the POS contract page; the reason is written by hand
  CREATE TABLE IF NOT EXISTS closed_cases (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    branch      TEXT    NOT NULL DEFAULT '',
    reason      TEXT    NOT NULL DEFAULT '',
    closed_date TEXT    NOT NULL,                  -- YYYY-MM-DD (ค.ศ.)
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// สต๊อกซัพ: the brand of each item, so a new file for one brand replaces only that brand
const stockCols = db.prepare('PRAGMA table_info(supplier_stock)').all().map((c) => c.name);
if (!stockCols.includes('brand')) db.exec("ALTER TABLE supplier_stock ADD COLUMN brand TEXT NOT NULL DEFAULT ''");

// ใบสั่งซื้อ: colour and approver on each line (added after the first cut of the table)
const poCols = db.prepare('PRAGMA table_info(po_lines)').all().map((c) => c.name);
if (!poCols.includes('color')) db.exec("ALTER TABLE po_lines ADD COLUMN color TEXT NOT NULL DEFAULT ''");
if (!poCols.includes('approver')) db.exec("ALTER TABLE po_lines ADD COLUMN approver TEXT NOT NULL DEFAULT ''");
// ราคาส่ง per piece (null = not known yet)
if (!poCols.includes('price')) db.exec('ALTER TABLE po_lines ADD COLUMN price REAL');

// ติดตามทวงหนี้: the shop line at the top of the register ("ร้าน · ออฟฟิศ"), shown on the report
const debtImportCols = db.prepare('PRAGMA table_info(debt_imports)').all().map((c) => c.name);
if (!debtImportCols.includes('shop')) db.exec("ALTER TABLE debt_imports ADD COLUMN shop TEXT NOT NULL DEFAULT ''");
// ต้องล็อกเครื่อง: marked by hand on a case; an import never touches it
const debtCols = db.prepare('PRAGMA table_info(debts)').all().map((c) => c.name);
if (!debtCols.includes('must_lock')) db.exec('ALTER TABLE debts ADD COLUMN must_lock INTEGER NOT NULL DEFAULT 0');
// รับเครื่องคืนแล้ว: also marked by hand
if (!debtCols.includes('returned')) db.exec('ALTER TABLE debts ADD COLUMN returned INTEGER NOT NULL DEFAULT 0');
// ชำระแล้ว: also marked by hand (the customer paid; the POS file catches up later)
if (!debtCols.includes('settled')) db.exec('ALTER TABLE debts ADD COLUMN settled INTEGER NOT NULL DEFAULT 0');

// ใกล้ครบกำหนด: the contracts due soon from the POS list "รายชื่อที่ต้องทวงค่างวด" (PDF).
// One row per contract and due date, so the next installment starts unsent again;
// notified_at is when we messaged the customer, kept across imports.
db.exec(`
  CREATE TABLE IF NOT EXISTS debt_upcoming (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_no     TEXT    NOT NULL,
    due_date        TEXT    NOT NULL,
    installment_no  TEXT    NOT NULL DEFAULT '',
    name            TEXT    NOT NULL DEFAULT '',
    plan            TEXT    NOT NULL DEFAULT '',
    model           TEXT    NOT NULL DEFAULT '',
    branch          TEXT    NOT NULL DEFAULT '',
    installment     REAL,
    fine            REAL,
    unlock_fee      REAL,
    total           REAL,
    note            TEXT    NOT NULL DEFAULT '',
    in_latest       INTEGER NOT NULL DEFAULT 1,
    notified_at     TEXT    NOT NULL DEFAULT '',
    created_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at      TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (contract_no, due_date)
  );
  CREATE TABLE IF NOT EXISTS debt_upcoming_imports (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    filename    TEXT    NOT NULL,
    printed     TEXT    NOT NULL DEFAULT '',
    rows        INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

/** Uploaded receipts and slips live here (data/ is not in git). */
export const filesDir = process.env.YOK_FILES || join(dbPath === ':memory:' ? join(root, 'data') : dirname(dbPath), 'files');
