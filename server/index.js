import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format, parseISO, startOfWeek, startOfMonth } from 'date-fns';
import { db, dbPath, getSettings, setSettings, withTransaction } from './db.js';
import { roundMoney } from './utils.js';
import { calculateJobFinancials } from './calculations.js';
import { importWorkbook } from './importExcel.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const app = express();
const port = Number(process.env.PORT || 3001);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

app.use(cors());
app.use(express.json({ limit: '2mb' }));

const asNumber = (value) => Number(value || 0);
const normalizeDate = (value) => String(value || '').slice(0, 10);

function technicians() {
  return db.prepare('SELECT * FROM technicians ORDER BY role DESC, name').all();
}

function dateClause(alias, from, to, params) {
  const conditions = [];
  if (from) {
    conditions.push(`${alias}.date >= ?`);
    params.push(normalizeDate(from));
  }
  if (to) {
    conditions.push(`${alias}.date <= ?`);
    params.push(normalizeDate(to));
  }
  return conditions;
}

function getJobWithPayouts(id) {
  const job = db.prepare(`
    SELECT j.*, t.name AS primary_tech_name, t.role AS primary_tech_role
    FROM jobs j
    LEFT JOIN technicians t ON t.id = j.primary_tech_id
    WHERE j.id = ?
  `).get(id);
  if (!job) return null;
  job.payouts = db.prepare(`
    SELECT jp.technician_id, t.name AS technician_name, jp.amount
    FROM job_payouts jp
    JOIN technicians t ON t.id = jp.technician_id
    WHERE jp.job_id = ?
    ORDER BY t.name
  `).all(id);
  return job;
}

function upsertJobPayouts(jobId, payouts) {
  const clear = db.prepare('DELETE FROM job_payouts WHERE job_id = ?');
  const insert = db.prepare(`
    INSERT INTO job_payouts(job_id, technician_id, amount)
    VALUES (?, ?, ?)
    ON CONFLICT(job_id, technician_id) DO UPDATE SET amount = excluded.amount
  `);
  clear.run(jobId);
  for (const payout of payouts) insert.run(jobId, payout.technician_id, roundMoney(payout.amount));
}

function saveJob(input, id = null) {
  const settings = getSettings();
  const techList = technicians();
  const financials = calculateJobFinancials(input, settings, techList);
  const payload = {
    date: normalizeDate(input.date),
    customer_name: String(input.customer_name || '').trim(),
    primary_tech_id: input.primary_tech_id ? Number(input.primary_tech_id) : null,
    job_type: input.job_type || 'Sale',
    payment_method: input.payment_method || 'Card',
    invoice_number: input.invoice_number || null,
    invoice_total: financials.invoice_total,
    cc_fee_rate: financials.cc_fee_rate,
    cc_fee: financials.cc_fee,
    parts_cost_actual: financials.parts_cost_actual,
    parts_cost_sold: financials.parts_cost_sold,
    tax_collected: financials.tax_collected,
    warranty_collected: financials.warranty_collected,
    net_profit: financials.net_profit,
    tips: financials.tips,
    company_budget: financials.company_budget,
    invoice_status: input.invoice_status || 'paid',
    job_status: input.job_status || 'completed',
    marketing_source: input.marketing_source || 'Unknown',
    address: input.address || null,
    notes: input.notes || null,
    manual_calculation: input.manual_calculation ? 1 : 0,
  };
  if (!payload.date || !payload.customer_name) throw new Error('Date and customer name are required.');

  const jobId = withTransaction(() => {
    let jobId = id;
    if (id) {
      db.prepare(`
        UPDATE jobs SET
          date=@date, customer_name=@customer_name, primary_tech_id=@primary_tech_id,
          job_type=@job_type, payment_method=@payment_method, invoice_number=@invoice_number,
          invoice_total=@invoice_total, cc_fee_rate=@cc_fee_rate, cc_fee=@cc_fee,
          parts_cost_actual=@parts_cost_actual, parts_cost_sold=@parts_cost_sold,
          tax_collected=@tax_collected, warranty_collected=@warranty_collected,
          net_profit=@net_profit, tips=@tips, company_budget=@company_budget,
          invoice_status=@invoice_status, job_status=@job_status,
          marketing_source=@marketing_source, address=@address, notes=@notes,
          manual_calculation=@manual_calculation, updated_at=CURRENT_TIMESTAMP
        WHERE id=@id
      `).run({ ...payload, id });
    } else {
      const result = db.prepare(`
        INSERT INTO jobs (
          date, customer_name, primary_tech_id, job_type, payment_method,
          invoice_number, invoice_total, cc_fee_rate, cc_fee, parts_cost_actual,
          parts_cost_sold, tax_collected, warranty_collected, net_profit, tips,
          company_budget, invoice_status, job_status, marketing_source, address,
          notes, manual_calculation
        ) VALUES (
          @date, @customer_name, @primary_tech_id, @job_type, @payment_method,
          @invoice_number, @invoice_total, @cc_fee_rate, @cc_fee, @parts_cost_actual,
          @parts_cost_sold, @tax_collected, @warranty_collected, @net_profit, @tips,
          @company_budget, @invoice_status, @job_status, @marketing_source, @address,
          @notes, @manual_calculation
        )
      `).run(payload);
      jobId = Number(result.lastInsertRowid);
    }
    upsertJobPayouts(jobId, financials.payouts);
    return jobId;
  });

  return getJobWithPayouts(jobId);
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function groupKey(dateString, group) {
  const date = parseISO(dateString);
  if (group === 'monthly') return format(startOfMonth(date), 'yyyy-MM');
  return format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

function aggregateTimeSeries(jobs, expenses, group = 'weekly') {
  const map = new Map();
  const ensure = (key) => {
    if (!map.has(key)) map.set(key, {
      period: key,
      revenue: 0,
      parts: 0,
      cc_fees: 0,
      job_net_profit: 0,
      company_budget: 0,
      expenses: 0,
      business_net_income: 0,
      jobs: 0,
    });
    return map.get(key);
  };
  for (const job of jobs) {
    const key = groupKey(job.date, group);
    const row = ensure(key);
    row.revenue += asNumber(job.invoice_total);
    row.parts += asNumber(job.parts_cost_actual);
    row.cc_fees += asNumber(job.cc_fee);
    row.job_net_profit += asNumber(job.net_profit);
    row.company_budget += asNumber(job.company_budget);
    row.jobs += 1;
  }
  for (const expense of expenses) {
    const key = groupKey(expense.date, group);
    ensure(key).expenses += asNumber(expense.amount);
  }
  return [...map.values()].sort((a, b) => a.period.localeCompare(b.period)).map((row) => ({
    ...row,
    revenue: roundMoney(row.revenue),
    parts: roundMoney(row.parts),
    cc_fees: roundMoney(row.cc_fees),
    job_net_profit: roundMoney(row.job_net_profit),
    company_budget: roundMoney(row.company_budget),
    expenses: roundMoney(row.expenses),
    business_net_income: roundMoney(row.company_budget - row.expenses),
    margin: row.revenue ? roundMoney(((row.company_budget - row.expenses) / row.revenue) * 100) : 0,
  }));
}

app.get('/api/health', (_req, res) => res.json({ ok: true, database: dbPath }));

app.get('/api/settings', (_req, res) => res.json(getSettings()));
app.put('/api/settings', (req, res) => res.json(setSettings(req.body || {})));

app.get('/api/technicians', (_req, res) => res.json(technicians()));
app.post('/api/technicians', (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Name is required.' });
  try {
    const result = db.prepare('INSERT INTO technicians(name, role, active) VALUES (?, ?, ?)')
      .run(name, req.body.role === 'owner' ? 'owner' : 'technician', req.body.active === false ? 0 : 1);
    return res.status(201).json(db.prepare('SELECT * FROM technicians WHERE id = ?').get(result.lastInsertRowid));
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});
app.put('/api/technicians/:id', (req, res) => {
  db.prepare('UPDATE technicians SET name=?, role=?, active=? WHERE id=?').run(
    String(req.body.name || '').trim(),
    req.body.role === 'owner' ? 'owner' : 'technician',
    req.body.active === false || req.body.active === 0 ? 0 : 1,
    Number(req.params.id),
  );
  res.json(db.prepare('SELECT * FROM technicians WHERE id = ?').get(Number(req.params.id)));
});

app.post('/api/jobs/preview', (req, res) => {
  try {
    res.json(calculateJobFinancials(req.body || {}, getSettings(), technicians()));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/api/jobs', (req, res) => {
  const params = [];
  const conditions = dateClause('j', req.query.from, req.query.to, params);
  if (req.query.q) {
    conditions.push('(j.customer_name LIKE ? OR j.invoice_number LIKE ? OR j.address LIKE ? OR j.notes LIKE ?)');
    const term = `%${req.query.q}%`;
    params.push(term, term, term, term);
  }
  if (req.query.tech) { conditions.push('j.primary_tech_id = ?'); params.push(Number(req.query.tech)); }
  if (req.query.job_type) { conditions.push('j.job_type = ?'); params.push(req.query.job_type); }
  if (req.query.payment_method) { conditions.push('j.payment_method = ?'); params.push(req.query.payment_method); }
  if (req.query.invoice_status) { conditions.push('j.invoice_status = ?'); params.push(req.query.invoice_status); }
  if (req.query.job_status) { conditions.push('j.job_status = ?'); params.push(req.query.job_status); }
  if (req.query.source_type) { conditions.push('j.source_type = ?'); params.push(req.query.source_type); }
  const sortMap = {
    date: 'j.date', customer: 'j.customer_name', tech: 't.name', invoice: 'j.invoice_total',
    profit: 'j.net_profit', company: 'j.company_budget', created: 'j.created_at',
  };
  const sortBy = sortMap[req.query.sort_by] || 'j.date';
  const sortDir = String(req.query.sort_dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const limit = Math.min(1000, Math.max(1, Number(req.query.limit || 250)));
  const offset = Math.max(0, Number(req.query.offset || 0));
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT j.*, t.name AS primary_tech_name, t.role AS primary_tech_role
    FROM jobs j LEFT JOIN technicians t ON t.id = j.primary_tech_id
    ${where}
    ORDER BY ${sortBy} ${sortDir}, j.id ${sortDir}
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const count = db.prepare(`SELECT COUNT(*) AS count FROM jobs j ${where}`).get(...params).count;
  res.json({ rows, count });
});

app.get('/api/jobs/:id', (req, res) => {
  const job = getJobWithPayouts(Number(req.params.id));
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  return res.json(job);
});

app.post('/api/jobs', (req, res) => {
  try { res.status(201).json(saveJob(req.body)); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.put('/api/jobs/:id', (req, res) => {
  try { res.json(saveJob(req.body, Number(req.params.id))); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.delete('/api/jobs/:id', (req, res) => {
  db.prepare('DELETE FROM jobs WHERE id = ?').run(Number(req.params.id));
  res.status(204).end();
});
app.post('/api/jobs/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an Excel file.' });
  try {
    const result = await importWorkbook(req.file.buffer, {
      filename: req.file.originalname,
      fallbackDate: normalizeDate(req.body.fallback_date) || new Date().toISOString().slice(0, 10),
    });
    return res.json(result);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});
app.get('/api/jobs/export.csv', (req, res) => {
  const rows = db.prepare(`
    SELECT j.date, j.customer_name, t.name AS primary_tech, j.job_type, j.payment_method,
      j.invoice_number, j.invoice_total, j.cc_fee_rate, j.cc_fee, j.parts_cost_actual,
      j.parts_cost_sold, j.tax_collected, j.warranty_collected, j.net_profit,
      j.tips, j.company_budget, j.invoice_status, j.job_status, j.marketing_source,
      j.address, j.notes, j.source_type
    FROM jobs j LEFT JOIN technicians t ON t.id = j.primary_tech_id
    ORDER BY j.date, j.id
  `).all();
  const headers = Object.keys(rows[0] || {
    date: '', customer_name: '', primary_tech: '', job_type: '', payment_method: '',
  });
  const csv = [headers.join(','), ...rows.map((row) => headers.map((h) => csvEscape(row[h])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="appliance-jobs.csv"');
  res.send(csv);
});

app.get('/api/expenses', (req, res) => {
  const params = [];
  const conditions = dateClause('e', req.query.from, req.query.to, params);
  if (req.query.category) { conditions.push('e.category = ?'); params.push(req.query.category); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  res.json(db.prepare(`SELECT * FROM expenses e ${where} ORDER BY e.date DESC, e.id DESC`).all(...params));
});
app.post('/api/expenses', (req, res) => {
  const result = db.prepare(`
    INSERT INTO expenses(date, category, amount, vendor, notes, is_fixed)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(normalizeDate(req.body.date), req.body.category || 'Other', asNumber(req.body.amount),
    req.body.vendor || null, req.body.notes || null, req.body.is_fixed ? 1 : 0);
  res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(result.lastInsertRowid));
});
app.put('/api/expenses/:id', (req, res) => {
  db.prepare(`UPDATE expenses SET date=?, category=?, amount=?, vendor=?, notes=?, is_fixed=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
    .run(normalizeDate(req.body.date), req.body.category || 'Other', asNumber(req.body.amount),
      req.body.vendor || null, req.body.notes || null, req.body.is_fixed ? 1 : 0, Number(req.params.id));
  res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(req.params.id)));
});
app.delete('/api/expenses/:id', (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id = ?').run(Number(req.params.id));
  res.status(204).end();
});

app.get('/api/payouts', (req, res) => {
  const params = [];
  const conditions = dateClause('p', req.query.from, req.query.to, params);
  if (req.query.tech) { conditions.push('p.technician_id = ?'); params.push(Number(req.query.tech)); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  res.json(db.prepare(`
    SELECT p.*, t.name AS technician_name
    FROM payouts p JOIN technicians t ON t.id = p.technician_id
    ${where} ORDER BY p.date DESC, p.id DESC
  `).all(...params));
});
app.post('/api/payouts', (req, res) => {
  const total = req.body.total_amount !== undefined
    ? asNumber(req.body.total_amount)
    : asNumber(req.body.labor_amount) + asNumber(req.body.parts_amount);
  const result = db.prepare(`
    INSERT INTO payouts(technician_id, date, period_start, period_end, labor_amount, parts_amount, total_amount, note, paid)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(Number(req.body.technician_id), normalizeDate(req.body.date), req.body.period_start || null,
    req.body.period_end || null, asNumber(req.body.labor_amount), asNumber(req.body.parts_amount),
    roundMoney(total), req.body.note || null, req.body.paid === false ? 0 : 1);
  res.status(201).json(db.prepare(`
    SELECT p.*, t.name AS technician_name FROM payouts p
    JOIN technicians t ON t.id=p.technician_id WHERE p.id=?
  `).get(result.lastInsertRowid));
});
app.delete('/api/payouts/:id', (req, res) => {
  db.prepare('DELETE FROM payouts WHERE id = ?').run(Number(req.params.id));
  res.status(204).end();
});
app.get('/api/payouts/summary', (req, res) => {
  const earned = db.prepare(`
    SELECT t.id, t.name, t.role,
      COALESCE(SUM(CASE WHEN j.job_status != 'cancelled' THEN jp.amount ELSE 0 END),0) AS earned
    FROM technicians t
    LEFT JOIN job_payouts jp ON jp.technician_id=t.id
    LEFT JOIN jobs j ON j.id=jp.job_id
    GROUP BY t.id ORDER BY t.name
  `).all();
  const paidRows = db.prepare(`
    SELECT technician_id, COALESCE(SUM(total_amount),0) AS paid
    FROM payouts WHERE paid=1 GROUP BY technician_id
  `).all();
  const paidMap = new Map(paidRows.map((row) => [row.technician_id, asNumber(row.paid)]));
  res.json(earned.map((row) => ({
    ...row,
    earned: roundMoney(row.earned),
    paid: roundMoney(paidMap.get(row.id) || 0),
    owed: roundMoney(asNumber(row.earned) - (paidMap.get(row.id) || 0)),
  })));
});

app.get('/api/dashboard', (req, res) => {
  const jobParams = [];
  const jobConditions = dateClause('j', req.query.from, req.query.to, jobParams);
  jobConditions.push("j.job_status != 'cancelled'");
  const jobWhere = `WHERE ${jobConditions.join(' AND ')}`;
  const jobs = db.prepare(`SELECT * FROM jobs j ${jobWhere} ORDER BY j.date`).all(...jobParams);

  const expenseParams = [];
  const expenseConditions = dateClause('e', req.query.from, req.query.to, expenseParams);
  const expenseWhere = expenseConditions.length ? `WHERE ${expenseConditions.join(' AND ')}` : '';
  const expenses = db.prepare(`SELECT * FROM expenses e ${expenseWhere} ORDER BY e.date`).all(...expenseParams);

  const payoutParams = [];
  const payoutConditions = dateClause('p', req.query.from, req.query.to, payoutParams);
  payoutConditions.push('p.paid=1');
  const payoutWhere = `WHERE ${payoutConditions.join(' AND ')}`;
  const recordedPayouts = db.prepare(`SELECT COALESCE(SUM(p.total_amount),0) AS total FROM payouts p ${payoutWhere}`).get(...payoutParams).total;

  const totals = jobs.reduce((acc, job) => {
    acc.revenue += asNumber(job.invoice_total);
    acc.job_net_profit += asNumber(job.net_profit);
    acc.company_budget += asNumber(job.company_budget);
    acc.cc_fees += asNumber(job.cc_fee);
    acc.parts_actual += asNumber(job.parts_cost_actual);
    acc.parts_sold += asNumber(job.parts_cost_sold);
    acc.tax += asNumber(job.tax_collected);
    acc.warranty += asNumber(job.warranty_collected);
    acc.tips += asNumber(job.tips);
    if (job.invoice_status !== 'paid') acc.unpaid_invoices += asNumber(job.invoice_total);
    acc.jobs += 1;
    return acc;
  }, { revenue: 0, job_net_profit: 0, company_budget: 0, cc_fees: 0, parts_actual: 0,
    parts_sold: 0, tax: 0, warranty: 0, tips: 0, unpaid_invoices: 0, jobs: 0 });
  totals.expenses = expenses.reduce((sum, expense) => sum + asNumber(expense.amount), 0);
  totals.fixed_expenses = expenses.filter((e) => e.is_fixed).reduce((sum, e) => sum + asNumber(e.amount), 0);
  totals.google_ads = expenses.filter((e) => String(e.category).toLowerCase() === 'google ads')
    .reduce((sum, e) => sum + asNumber(e.amount), 0);
  totals.recorded_tech_payouts = asNumber(recordedPayouts);
  totals.business_net_income = totals.company_budget - totals.expenses;
  totals.profit_margin = totals.revenue ? (totals.business_net_income / totals.revenue) * 100 : 0;
  for (const key of Object.keys(totals)) if (typeof totals[key] === 'number') totals[key] = roundMoney(totals[key]);

  res.json({ totals, series: aggregateTimeSeries(jobs, expenses, 'weekly') });
});

app.get('/api/reports', (req, res) => {
  const group = req.query.group || 'weekly';
  const jobParams = [];
  const jobConditions = dateClause('j', req.query.from, req.query.to, jobParams);
  jobConditions.push("j.job_status != 'cancelled'");
  const jobs = db.prepare(`
    SELECT j.*, t.name AS primary_tech_name
    FROM jobs j LEFT JOIN technicians t ON t.id=j.primary_tech_id
    WHERE ${jobConditions.join(' AND ')} ORDER BY j.date
  `).all(...jobParams);
  const expenseParams = [];
  const expenseConditions = dateClause('e', req.query.from, req.query.to, expenseParams);
  const expenses = db.prepare(`SELECT * FROM expenses e ${expenseConditions.length ? `WHERE ${expenseConditions.join(' AND ')}` : ''}`)
    .all(...expenseParams);

  if (group === 'weekly' || group === 'monthly') {
    return res.json({ group, rows: aggregateTimeSeries(jobs, expenses, group) });
  }
  if (group === 'technician') {
    const map = new Map();
    for (const job of jobs) {
      const key = job.primary_tech_name || 'Unassigned';
      if (!map.has(key)) map.set(key, { technician: key, jobs: 0, revenue: 0, job_net_profit: 0, company_budget: 0 });
      const row = map.get(key);
      row.jobs += 1;
      row.revenue += asNumber(job.invoice_total);
      row.job_net_profit += asNumber(job.net_profit);
      row.company_budget += asNumber(job.company_budget);
    }
    return res.json({ group, rows: [...map.values()].map((row) => ({
      ...row, revenue: roundMoney(row.revenue), job_net_profit: roundMoney(row.job_net_profit),
      company_budget: roundMoney(row.company_budget),
    })).sort((a, b) => b.revenue - a.revenue) });
  }
  if (group === 'marketing') {
    const map = new Map();
    for (const job of jobs) {
      const key = job.marketing_source || 'Unknown';
      if (!map.has(key)) map.set(key, { marketing_source: key, jobs: 0, revenue: 0, company_budget: 0 });
      const row = map.get(key);
      row.jobs += 1;
      row.revenue += asNumber(job.invoice_total);
      row.company_budget += asNumber(job.company_budget);
    }
    return res.json({ group, rows: [...map.values()].map((row) => ({ ...row,
      revenue: roundMoney(row.revenue), company_budget: roundMoney(row.company_budget),
    })).sort((a, b) => b.revenue - a.revenue) });
  }
  if (group === 'unpaid') {
    return res.json({ group, rows: jobs.filter((job) => job.invoice_status !== 'paid') });
  }
  return res.status(400).json({ error: 'Unknown report group.' });
});

app.get('/api/backup', (_req, res) => {
  try { db.exec('PRAGMA wal_checkpoint(FULL);'); } catch {}
  res.download(dbPath, `appliance-tracker-backup-${format(new Date(), 'yyyy-MM-dd')}.db`);
});

const distPath = path.join(projectRoot, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
}

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: error.message || 'Unexpected server error.' });
});

app.listen(port, () => {
  console.log(`Appliance Business Tracker API running at http://localhost:${port}`);
  console.log(`Database: ${dbPath}`);
});
