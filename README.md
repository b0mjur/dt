# Appliance Business Tracker

A local-first job and money tracker for DT Appliance Repair. It runs from the terminal and opens in a browser on `localhost`.

## Current Excel import logic

The app now supports the two workbooks used going forward:

- **$69 Service Call**
- **Handyman**

Every import is **append-only**:

- Existing jobs remain unchanged.
- New rows are added to the same dashboard and reports.
- Previously imported rows are detected and skipped.
- Revenue, job profit, company budget, payouts, parts, fees, tax, warranty, tips and expenses are totaled across both workbooks.
- Optional columns are allowed. For example, the Handyman workbook has no warranty column, so its warranty contribution is simply `$0`; warranty from the $69 workbook is still included.
- If an imported row has no date, the app uses the import date so it can still appear in date-filtered reports.
- If an imported row has no customer name, the app generates a label such as `Handyman row 2`.

The Jobs page includes a source filter for **Both workbooks**, **$69 Service Call**, or **Handyman**. Dashboard and Reports show both together by default.

## Upgrade an existing installation without losing data

Your live data is stored in:

```text
data/appliance-tracker.db
```

To upgrade safely:

1. Stop the app.
2. Make a copy of `data/appliance-tracker.db` as a backup.
3. Copy the files from the upgrade ZIP into the existing project folder and allow Windows to replace matching code files.
4. Do **not** delete your existing `data/appliance-tracker.db`.
5. From the folder containing `package.json`, run:

```bash
npm install
npm run dev
```

The database upgrades itself automatically when the new app starts.

## Main features

- Dashboard with week, month, last 90 days, year, all-time and custom date filtering
- Combined revenue from `Invoice Total`
- Combined job profit from each workbook's net-profit field
- Business net income based on company budget minus business expenses
- Jobs add, edit, delete, search, sort and filter
- Append-only Excel import with duplicate protection
- Technician payout tracking
- Expense tracking for Google Ads, lawyer/legal, office, insurance, software, supplies and other categories
- Weekly, monthly, technician, marketing and unpaid reports
- CSV export and SQLite database backup
- Responsive local browser interface

## Technology

- React + Vite frontend
- Express API
- SQLite through Node.js built-in `node:sqlite`
- Recharts
- ExcelJS

## Run locally

Requirement: Node.js 22.5 or newer.

On Windows, double-click:

```text
START_HERE.bat
```

Terminal method:

```bash
npm install
npm run dev
```

Open:

- App: `http://localhost:3000`
- API: `http://localhost:3001`

## Importing Excel

On the Jobs page, click **Import & Add Excel** and select either workbook.

You can import a cumulative workbook repeatedly. The app adds only rows that were not imported before.

Terminal import is also available:

```bash
npm run import:excel -- "C:\path\to\$69 Service call .xlsx"
npm run import:excel -- "C:\path\to\Handyman.xlsx"
```

## Verified combined totals for the supplied files

Using the supplied `$69 Service call .xlsx` and `Handyman.xlsx` files:

- Jobs: **176**
- Revenue: **$48,770.02**
- Job Net Profit: **$36,008.56**
- Company Budget: **$10,959.05**
- Warranty: **$1,088.91** — from the $69 workbook only

The Handyman sample contains four money rows without dates or customer names. During import, the app uses the import date and generates row labels for those records.

## Financial definitions

- **Revenue**: sum of `Invoice Total` from both workbooks.
- **Job Net Profit**: the net-profit value present in each workbook; if missing, `Invoice Total - CC Fee - Actual Parts Cost`.
- **Business Net Income**: `Company Budget - Business Expenses`.
- Missing optional fields contribute zero and do not block the import.

## Data and backup

Database location:

```text
data/appliance-tracker.db
```

Use the backup button in Settings before major imports or upgrades.

## Windows npm recovery

If npm reports `Exit handler never called`, run from the folder containing `package.json`:

```bash
rm -rf node_modules package-lock.json
npm cache verify
npm config set registry https://registry.npmjs.org/
npm install --no-audit --no-fund
npm run dev
```
