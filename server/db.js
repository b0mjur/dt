import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const dbPath = process.env.DB_PATH || path.join(projectRoot, 'data', 'appliance-tracker.db');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS technicians (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'technician' CHECK(role IN ('owner','technician')),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  primary_tech_id INTEGER,
  job_type TEXT NOT NULL DEFAULT 'Sale',
  payment_method TEXT NOT NULL DEFAULT 'Card',
  invoice_number TEXT,
  invoice_total REAL NOT NULL DEFAULT 0,
  cc_fee_rate REAL NOT NULL DEFAULT 0,
  cc_fee REAL NOT NULL DEFAULT 0,
  parts_cost_actual REAL NOT NULL DEFAULT 0,
  parts_cost_sold REAL NOT NULL DEFAULT 0,
  tax_collected REAL NOT NULL DEFAULT 0,
  warranty_collected REAL NOT NULL DEFAULT 0,
  net_profit REAL NOT NULL DEFAULT 0,
  tips REAL NOT NULL DEFAULT 0,
  company_budget REAL NOT NULL DEFAULT 0,
  invoice_status TEXT NOT NULL DEFAULT 'paid' CHECK(invoice_status IN ('paid','unpaid','partial')),
  job_status TEXT NOT NULL DEFAULT 'completed' CHECK(job_status IN ('scheduled','in_progress','completed','cancelled')),
  marketing_source TEXT NOT NULL DEFAULT 'Unknown',
  address TEXT,
  notes TEXT,
  manual_calculation INTEGER NOT NULL DEFAULT 0,
  source_sheet TEXT,
  source_row INTEGER,
  source_type TEXT,
  source_file TEXT,
  source_fingerprint TEXT,
  imported_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(primary_tech_id) REFERENCES technicians(id)
);

CREATE INDEX IF NOT EXISTS idx_jobs_date ON jobs(date);
CREATE INDEX IF NOT EXISTS idx_jobs_tech ON jobs(primary_tech_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(job_status, invoice_status);

CREATE TABLE IF NOT EXISTS job_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  technician_id INTEGER NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  UNIQUE(job_id, technician_id),
  FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY(technician_id) REFERENCES technicians(id)
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  vendor TEXT,
  notes TEXT,
  is_fixed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);

CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  technician_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  period_start TEXT,
  period_end TEXT,
  labor_amount REAL NOT NULL DEFAULT 0,
  parts_amount REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  note TEXT,
  paid INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(technician_id) REFERENCES technicians(id)
);
CREATE INDEX IF NOT EXISTS idx_payouts_date ON payouts(date);
`);

// Lightweight migrations for users upgrading an existing local database.
function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('jobs', 'source_type', 'TEXT');
ensureColumn('jobs', 'source_file', 'TEXT');
ensureColumn('jobs', 'source_fingerprint', 'TEXT');
ensureColumn('jobs', 'imported_at', 'TEXT');

// Jobs imported by the first app release came from the $69 workbook. Mark them so
// importing the same cumulative workbook again adds only genuinely new rows.
db.prepare(`
  UPDATE jobs
  SET source_type = 'appliance_69'
  WHERE source_type IS NULL AND source_sheet IS NOT NULL AND source_row IS NOT NULL
`).run();
db.prepare(`
  UPDATE jobs
  SET source_fingerprint = source_type || '|all jobs|' || source_row
  WHERE source_fingerprint IS NULL AND source_type IS NOT NULL AND source_row IS NOT NULL
`).run();
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_source_fingerprint
  ON jobs(source_fingerprint)
  WHERE source_fingerprint IS NOT NULL;
`);

const defaultSettings = {
  cc_fee_rate: 0.0465,
  company_sale_base: 50,
  parts_tax_rate: 0.0852,
  warranty_per_sale: 9.99,
  field_tech_sale_rate: 0.5,
  owner_primary_sale_rate: 0.65,
  field_tech_service_rate: 0.5,
  prevent_negative_payouts: false,
  currency: 'USD',
  business_name: 'DT Appliance Repair',
};

const insertSetting = db.prepare('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)');
withTransaction(() => {
  for (const [key, value] of Object.entries(defaultSettings)) {
    insertSetting.run(key, JSON.stringify(value));
  }
});

const techCount = db.prepare('SELECT COUNT(*) AS count FROM technicians').get().count;
if (techCount === 0) {
  const insertTech = db.prepare('INSERT INTO technicians(name, role) VALUES (?, ?)');
  withTransaction(() => {
    insertTech.run('Ruslan', 'owner');
    insertTech.run('Vitalii', 'owner');
    insertTech.run('Oleg', 'technician');
    insertTech.run('Dan', 'technician');
    insertTech.run('Andrei', 'technician');
  });
}


export function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK;'); } catch {}
    throw error;
  }
}

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(rows.map((row) => {
    try {
      return [row.key, JSON.parse(row.value)];
    } catch {
      return [row.key, row.value];
    }
  }));
}

export function setSettings(values) {
  const stmt = db.prepare(`
    INSERT INTO settings(key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  withTransaction(() => {
    for (const [key, value] of Object.entries(values)) stmt.run(key, JSON.stringify(value));
  });
  return getSettings();
}

export { roundMoney } from './utils.js';
export { dbPath };
