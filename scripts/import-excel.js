import fs from 'node:fs';
import path from 'node:path';
import { importWorkbook } from '../server/importExcel.js';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run import:excel -- "/full/path/to/file.xlsx"');
  process.exit(1);
}
const resolved = path.resolve(file);
if (!fs.existsSync(resolved)) {
  console.error(`File not found: ${resolved}`);
  process.exit(1);
}
const result = await importWorkbook(fs.readFileSync(resolved), {
  filename: path.basename(resolved),
  fallbackDate: new Date().toISOString().slice(0, 10),
});
console.log(`Added ${result.imported} new jobs from ${result.profile_label}.`);
console.log(`Skipped ${result.duplicates} previously imported rows and ${result.skipped_blank} blank/formula rows.`);
if (result.missing_dates) console.log(`${result.missing_dates} rows used today's date because the Excel date was blank.`);
if (result.generated_customers) console.log(`${result.generated_customers} rows received generated customer labels.`);
