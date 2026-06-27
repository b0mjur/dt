import ExcelJS from 'exceljs';
import { db, getSettings, withTransaction } from './db.js';
import { roundMoney } from './utils.js';
import { calculateJobFinancials } from './calculations.js';

function cellValue(cell) {
  const value = cell?.value;
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value !== 'object') return value;
  if ('result' in value) return value.result;
  if ('text' in value) return value.text;
  if (Array.isArray(value.richText)) return value.richText.map((item) => item.text || '').join('');
  return String(value);
}

function excelDateToIso(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.valueOf())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  }
  if (typeof value === 'number') {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const asDate = new Date(value);
  if (!Number.isNaN(asDate.valueOf())) return asDate.toISOString().slice(0, 10);
  return null;
}

const money = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return 0;
  const parsed = Number(String(value).replace(/[$,]/g, '').trim());
  return Number.isFinite(parsed) ? roundMoney(parsed) : 0;
};

const normalizeHeader = (value) => String(value || '')
  .toLowerCase()
  .replace(/[—–]/g, '-')
  .replace(/[^a-z0-9%$+#]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const FIELD_ALIASES = {
  date: ['Date'],
  customer_name: ['Customer Name', 'Customer'],
  primary_tech: ['Primary Tech', 'Technician', 'Tech'],
  job_type: ['Job Type', 'Type'],
  payment_method: ['Payment Method', 'Payment'],
  invoice_number: ['Invoice #', 'Invoice Number'],
  invoice_total: ['Invoice Total', 'Revenue'],
  cc_fee_rate: ['CC Fee %', 'CC Fee Rate'],
  cc_fee: ['CC Fee $', 'CC Fee'],
  parts_cost_actual: ['Parts Cost (actual)', 'Parts Cost', 'Actual Parts Cost'],
  parts_cost_sold: ['Parts Cost (sold)', 'Parts Sold'],
  tax_collected: ['Tax (8.52%)', 'Tax', 'Tax Collected'],
  warranty_collected: ['Warranty ($9.99)', 'Warranty', 'Warranty Collected'],
  net_profit: ['Net Profit', 'Net Profit (F - H - I)', 'Profit'],
  tips: ['Tips', 'Tips (to Tech 100%)'],
  company_budget: ['Company Budget', 'Company Budget +$50 / Owner SC'],
  notes: ['Notes', 'NOTES'],
};

const PROFILES = [
  {
    key: 'appliance_69',
    label: '$69 Service Call',
    matches: (headers) => headers.has(normalizeHeader('Parts Cost (actual)'))
      || headers.has(normalizeHeader('Warranty ($9.99)')),
  },
  {
    key: 'handyman',
    label: 'Handyman',
    matches: (headers) => headers.has(normalizeHeader('Net Profit (F - H - I)'))
      || headers.has(normalizeHeader('Company Budget +$50 / Owner SC')),
  },
];

function ensureTechnician(name, role = 'technician') {
  let tech = db.prepare('SELECT * FROM technicians WHERE name = ?').get(name);
  if (!tech) {
    const result = db.prepare('INSERT INTO technicians(name, role) VALUES (?, ?)').run(name, role);
    tech = db.prepare('SELECT * FROM technicians WHERE id = ?').get(result.lastInsertRowid);
  }
  return tech;
}

function findWorksheet(workbook, wanted) {
  return workbook.worksheets.find((sheet) => sheet.name.toLowerCase() === wanted.toLowerCase());
}

function buildHeaderMap(sheet) {
  const map = new Map();
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const normalized = normalizeHeader(cellValue(cell));
    if (normalized) map.set(normalized, colNumber);
  });
  return map;
}

function fieldColumn(headerMap, field) {
  for (const alias of FIELD_ALIASES[field] || []) {
    const col = headerMap.get(normalizeHeader(alias));
    if (col) return col;
  }
  return null;
}

function workbookSettings(workbook) {
  const settings = { ...getSettings() };
  const sheet = findWorksheet(workbook, 'Settings');
  if (!sheet) return settings;
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const label = String(cellValue(row.getCell(1)) || '').trim();
    const value = Number(cellValue(row.getCell(2)));
    if (!Number.isFinite(value)) return;
    if (label === 'CC Fee Rate') settings.cc_fee_rate = value;
    if (label === 'Service Call Amount (goes to Company Budget)') settings.company_sale_base = value;
    if (label === 'Tax Rate on Parts Sold') settings.parts_tax_rate = value;
    if (label === 'Warranty per Sale') settings.warranty_per_sale = value;
    if (label === 'Owner Split on Owner Sale — Primary Owner') settings.owner_primary_sale_rate = value;
  });
  return settings;
}

function sourceFingerprint(profile, sheet, rowNumber) {
  return `${profile.key}|${sheet.name.toLowerCase()}|${rowNumber}`;
}

export async function importWorkbook(buffer, {
  filename = 'workbook.xlsx',
  fallbackDate = new Date().toISOString().slice(0, 10),
} = {}) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const jobsSheet = findWorksheet(workbook, 'All Jobs') || workbook.worksheets[0];
  if (!jobsSheet) throw new Error('Could not find an "All Jobs" worksheet.');

  const headerMap = buildHeaderMap(jobsSheet);
  const headerNames = new Set(headerMap.keys());
  const profile = PROFILES.find((item) => item.matches(headerNames));
  if (!profile) {
    throw new Error('This importer supports only the $69 Service Call and Handyman workbook formats.');
  }

  const columns = Object.fromEntries(Object.keys(FIELD_ALIASES).map((field) => [field, fieldColumn(headerMap, field)]));
  if (!columns.invoice_total) throw new Error('The workbook is missing the Invoice Total column.');

  const get = (row, field) => {
    const col = columns[field];
    return col ? cellValue(row.getCell(col)) : null;
  };
  const has = (field) => Boolean(columns[field]);
  const settings = workbookSettings(workbook);

  const payoutColumns = [
    ['Oleg Payout', 'Oleg'],
    ['Ruslan Payout', 'Ruslan'],
    ['Vitalii Payout', 'Vitalii'],
    ['Dan Payout', 'Dan'],
    ['Andrei Payout', 'Andrei'],
  ].map(([header, name]) => ({ col: headerMap.get(normalizeHeader(header)), name })).filter((item) => item.col);

  const insertJob = db.prepare(`
    INSERT INTO jobs (
      date, customer_name, primary_tech_id, job_type, payment_method,
      invoice_number, invoice_total, cc_fee_rate, cc_fee, parts_cost_actual,
      parts_cost_sold, tax_collected, warranty_collected, net_profit, tips,
      company_budget, invoice_status, job_status, marketing_source, address,
      notes, manual_calculation, source_sheet, source_row, source_type,
      source_file, source_fingerprint, imported_at
    ) VALUES (
      @date, @customer_name, @primary_tech_id, @job_type, @payment_method,
      @invoice_number, @invoice_total, @cc_fee_rate, @cc_fee, @parts_cost_actual,
      @parts_cost_sold, @tax_collected, @warranty_collected, @net_profit, @tips,
      @company_budget, @invoice_status, @job_status, @marketing_source, @address,
      @notes, @manual_calculation, @source_sheet, @source_row, @source_type,
      @source_file, @source_fingerprint, CURRENT_TIMESTAMP
    )
  `);
  const insertPayout = db.prepare(`
    INSERT INTO job_payouts(job_id, technician_id, amount)
    VALUES (?, ?, ?)
    ON CONFLICT(job_id, technician_id) DO UPDATE SET amount = excluded.amount
  `);
  const findDuplicate = db.prepare('SELECT id FROM jobs WHERE source_fingerprint = ?');

  return withTransaction(() => {
    let imported = 0;
    let duplicates = 0;
    let blankRows = 0;
    let missingDates = 0;
    let generatedCustomers = 0;

    for (let rowNumber = 2; rowNumber <= jobsSheet.rowCount; rowNumber += 1) {
      const row = jobsSheet.getRow(rowNumber);
      const invoiceTotal = money(get(row, 'invoice_total'));
      if (invoiceTotal <= 0) {
        blankRows += 1;
        continue;
      }

      const fingerprint = sourceFingerprint(profile, jobsSheet, rowNumber);
      if (findDuplicate.get(fingerprint)) {
        duplicates += 1;
        continue;
      }

      let date = excelDateToIso(get(row, 'date'));
      const usedFallbackDate = !date;
      if (usedFallbackDate) {
        date = fallbackDate;
        missingDates += 1;
      }
      let customerName = String(get(row, 'customer_name') || '').trim();
      const usedGeneratedCustomer = !customerName;
      if (usedGeneratedCustomer) {
        customerName = `${profile.label} row ${rowNumber}`;
        generatedCustomers += 1;
      }

      const techName = String(get(row, 'primary_tech') || '').trim() || 'Unassigned';
      const primaryTech = ensureTechnician(techName, ['Ruslan', 'Vitalii'].includes(techName) ? 'owner' : 'technician');
      const technicians = db.prepare('SELECT * FROM technicians WHERE active = 1 ORDER BY id').all();
      const paymentMethod = String(get(row, 'payment_method') || 'Card').trim() || 'Card';
      const jobType = String(get(row, 'job_type') || (profile.key === 'handyman' ? 'Handyman' : 'Sale')).trim();
      const partsActual = money(get(row, 'parts_cost_actual'));
      const partsSold = money(get(row, 'parts_cost_sold'));
      const tips = money(get(row, 'tips'));
      const ccFeeRateValue = Number(get(row, 'cc_fee_rate'));
      const ccFeeRate = Number.isFinite(ccFeeRateValue) ? ccFeeRateValue : Number(settings.cc_fee_rate || 0);

      const preliminary = calculateJobFinancials({
        date,
        customer_name: customerName,
        primary_tech_id: primaryTech.id,
        job_type: jobType,
        payment_method: paymentMethod,
        invoice_total: invoiceTotal,
        cc_fee_rate: ccFeeRate,
        parts_cost_actual: partsActual,
        parts_cost_sold: partsSold,
        tips,
      }, settings, technicians);

      // Missing optional columns contribute zero rather than forcing the formula used
      // by the other workbook. This lets both sheets roll up cleanly together.
      const exactCcFee = has('cc_fee') ? money(get(row, 'cc_fee')) : preliminary.cc_fee;
      const exactTax = has('tax_collected') ? money(get(row, 'tax_collected')) : 0;
      const exactWarranty = has('warranty_collected') ? money(get(row, 'warranty_collected')) : 0;
      const exactNetProfit = has('net_profit')
        ? money(get(row, 'net_profit'))
        : roundMoney(invoiceTotal - exactCcFee - partsActual);

      const calculatedWithExactValues = calculateJobFinancials({
        date,
        customer_name: customerName,
        primary_tech_id: primaryTech.id,
        job_type: jobType,
        payment_method: paymentMethod,
        invoice_total: invoiceTotal,
        cc_fee_rate: ccFeeRate,
        cc_fee: exactCcFee,
        parts_cost_actual: partsActual,
        parts_cost_sold: partsSold,
        tax_collected: exactTax,
        warranty_collected: exactWarranty,
        net_profit: exactNetProfit,
        tips,
        manual_calculation: true,
      }, settings, technicians);

      const exactCompanyBudget = has('company_budget')
        ? money(get(row, 'company_budget'))
        : calculatedWithExactValues.company_budget;

      const notesValue = String(get(row, 'notes') || '').trim();
      const importNote = usedFallbackDate || usedGeneratedCustomer
        ? `Imported from ${profile.label}${notesValue ? ` — ${notesValue}` : ''}`
        : (notesValue || null);

      const job = {
        date,
        customer_name: customerName,
        primary_tech_id: primaryTech.id,
        job_type: jobType,
        payment_method: paymentMethod,
        invoice_number: get(row, 'invoice_number') || null,
        invoice_total: invoiceTotal,
        cc_fee_rate: ccFeeRate,
        cc_fee: exactCcFee,
        parts_cost_actual: partsActual,
        parts_cost_sold: partsSold,
        tax_collected: exactTax,
        warranty_collected: exactWarranty,
        net_profit: exactNetProfit,
        tips,
        company_budget: exactCompanyBudget,
        invoice_status: 'paid',
        job_status: 'completed',
        marketing_source: 'Unknown',
        address: null,
        notes: importNote,
        manual_calculation: 1,
        source_sheet: jobsSheet.name,
        source_row: rowNumber,
        source_type: profile.key,
        source_file: filename,
        source_fingerprint: fingerprint,
      };

      const result = insertJob.run(job);
      const jobId = Number(result.lastInsertRowid);
      if (payoutColumns.length) {
        for (const { col, name } of payoutColumns) {
          const tech = ensureTechnician(name, ['Ruslan', 'Vitalii'].includes(name) ? 'owner' : 'technician');
          insertPayout.run(jobId, tech.id, money(cellValue(row.getCell(col))));
        }
      } else {
        for (const payout of calculatedWithExactValues.payouts) {
          insertPayout.run(jobId, payout.technician_id, payout.amount);
        }
      }
      imported += 1;
    }

    return {
      imported,
      duplicates,
      skipped_blank: blankRows,
      missing_dates: missingDates,
      generated_customers: generatedCustomers,
      sheet: jobsSheet.name,
      profile: profile.key,
      profile_label: profile.label,
      mode: 'append',
    };
  });
}
