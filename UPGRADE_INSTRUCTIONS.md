# Safe upgrade instructions

This upgrade changes Excel importing from **replace** to **append** and supports the two active workbooks: `$69 Service Call` and `Handyman`.

## Preserve your current data

Your records are in:

```text
data/appliance-tracker.db
```

Before upgrading, stop the app and copy that file somewhere safe.

## Install the upgrade

1. Extract the upgrade ZIP.
2. Copy all extracted files into your existing `appliance-business-tracker` folder.
3. Allow Windows to replace matching code files.
4. Do not delete or replace your existing `data/appliance-tracker.db`.
5. Open Git Bash in the folder containing `package.json`.
6. Run:

```bash
npm install
npm run dev
```

The first startup automatically adds the new import-tracking fields to your existing database.

## New import behavior

- Importing never clears existing jobs.
- Re-importing the same cumulative workbook skips rows already imported.
- New rows from both active workbooks are added to one dashboard.
- Missing optional fields contribute zero.
- Handyman rows without dates use the import date.
- Handyman rows without customer names receive generated names.
