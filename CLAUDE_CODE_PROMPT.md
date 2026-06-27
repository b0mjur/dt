# Claude Code Prompt — Continue Appliance Business Tracker

You are a senior full-stack engineer working inside an existing local-first business application for DT Appliance Repair. Do not replace the repository with a new scaffold. Preserve working features and user data.

## Stack and commands

- React + Vite
- Express
- SQLite through Node.js built-in `node:sqlite`
- Recharts
- ExcelJS

Run:

```bash
npm install
npm run dev
```

Frontend: `http://localhost:3000`  
API: `http://localhost:3001`

## First actions

1. Read `README.md`, `PROJECT_STATUS.md`, and `UPGRADE_INSTRUCTIONS.md`.
2. Inspect the existing database schema and importer before editing.
3. Never delete or replace `data/appliance-tracker.db`.
4. Use migrations for schema changes.
5. Run `npm test` and `npm run build` after changes.
6. Keep the existing clean teal visual design.

## Product goal

The app combines jobs and money from two cumulative Excel workbooks into one dashboard:

1. `$69 Service Call`
2. `Handyman`

The owner wants one running view of revenue, net profit, company allocation, technician payouts, parts, card fees, tax, warranty, tips, expenses, and final business income.

## Critical import rules

The current importer in `server/importExcel.js` is intentionally append-only.

- Never clear existing jobs during import.
- Re-importing the same cumulative workbook must skip rows already imported.
- New rows from either workbook are added to the same `jobs` table.
- The Jobs page can filter by workbook source, but Dashboard and Reports combine both by default.
- Missing optional columns must not block import.
- Missing optional money fields contribute `0`.
- If Warranty exists in the `$69` workbook, preserve it exactly.
- If Warranty is absent in Handyman, use `0`; do not apply the `$69` warranty formula.
- Preserve exact historical Excel values for CC fee, tax, warranty, net profit, company budget, tips, and technician payouts when those columns exist.
- If net profit is absent, use `Invoice Total - CC Fee - Actual Parts Cost`.
- If a date is absent, use the import date and report this in the import summary.
- If a customer name is absent, create a stable readable label such as `Handyman row 2`.
- Support only these two workbook formats unless the owner explicitly adds a third.

## Workbook aliases

The importer must tolerate these differences.

### `$69 Service Call`

- `Parts Cost (actual)`
- `Parts Cost (sold)`
- `Tax (8.52%)`
- `Warranty ($9.99)`
- `Net Profit`
- `Tips`
- `Company Budget`
- technician payout columns

### `Handyman`

- `Parts Cost`
- `Net Profit (F - H - I)`
- `Tips (to Tech 100%)`
- `Company Budget +$50 / Owner SC`
- `NOTES`
- technician payout columns
- no tax or warranty columns

## Financial definitions

- Revenue = sum of `Invoice Total`
- Job Net Profit = imported net-profit value, or calculated fallback
- Company Budget = imported company allocation, or calculated fallback
- Business Expenses = ads, legal, office, insurance, software, supplies, tools, vehicle, and other expenses
- Business Net Income = Company Budget - Business Expenses
- Technician Earned = job payout allocations
- Technician Paid = actual payout records
- Technician Owed = Earned - Paid

Do not call Job Net Profit the company's final income.

## Existing pages to preserve

- Dashboard
- Jobs
- Payouts
- Expenses
- Reports
- Settings

## Data integrity expectations

- Wrap multi-table writes in transactions.
- Keep foreign keys enabled.
- Validate dates and money values.
- Never silently recalculate imported historical jobs.
- Back up the database before destructive operations.
- Manual jobs must remain editable.
- Imported jobs must remain individually editable and deletable after import.

## Verified supplied-file totals

After importing both supplied workbooks into a fresh database:

- Jobs: `176`
- Revenue: `$48,770.02`
- Job Net Profit: `$36,008.56`
- Company Budget: `$10,959.05`
- Warranty: `$1,088.91`

Re-importing the same `$69 Service Call` workbook should add `0` jobs and skip `172` duplicates.

## Suggested next improvements

1. Import history page showing file, date, added rows, duplicate rows, and warnings.
2. A preview step before committing an import.
3. Content-based duplicate detection in addition to source row tracking.
4. Database restore UI and automatic dated backups.
5. Payment records and true invoice balance tracking.
6. Receipts and job attachments stored locally.
7. Tax and 1099 reports after accounting definitions are confirmed.
