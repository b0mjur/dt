import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileUp, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import Modal from '../components/Modal';
import { api, money, queryString } from '../api';

const today = new Date().toISOString().slice(0, 10);
const emptyJob = {
  date: today,
  customer_name: '',
  primary_tech_id: '',
  job_type: 'Sale',
  payment_method: 'Card',
  invoice_number: '',
  invoice_total: '',
  parts_cost_actual: '',
  parts_cost_sold: '',
  tips: '',
  invoice_status: 'paid',
  job_status: 'completed',
  marketing_source: 'Unknown',
  address: '',
  notes: '',
  manual_calculation: false,
};

function Field({ label, children, className = '' }) {
  return <label className={`field ${className}`}><span>{label}</span>{children}</label>;
}

function JobForm({ initial, technicians, onSave, onCancel }) {
  const [form, setForm] = useState(initial || emptyJob);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => setForm(initial || emptyJob), [initial]);
  useEffect(() => {
    if (!form.primary_tech_id) return;
    const timer = setTimeout(() => {
      api('/api/jobs/preview', { method: 'POST', body: JSON.stringify(form) })
        .then(setPreview).catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [form]);

  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true); setError('');
    try { await onSave(form); }
    catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  return (
    <form onSubmit={submit}>
      {error && <div className="alert error">{error}</div>}
      <div className="form-grid three">
        <Field label="Date"><input type="date" required value={form.date || ''} onChange={(e) => change('date', e.target.value)} /></Field>
        <Field label="Customer name" className="span-2"><input required value={form.customer_name || ''} onChange={(e) => change('customer_name', e.target.value)} placeholder="Customer name" /></Field>
        <Field label="Primary technician"><select required value={form.primary_tech_id || ''} onChange={(e) => change('primary_tech_id', Number(e.target.value))}>
          <option value="">Choose technician</option>{technicians.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.role})</option>)}
        </select></Field>
        <Field label="Job type"><select value={form.job_type} onChange={(e) => change('job_type', e.target.value)}><option>Sale</option><option>Service Call</option></select></Field>
        <Field label="Payment method"><select value={form.payment_method} onChange={(e) => change('payment_method', e.target.value)}><option>Card</option><option>Cash</option><option>Zelle</option><option>Check</option><option>Other</option></select></Field>
        <Field label="Invoice number"><input value={form.invoice_number || ''} onChange={(e) => change('invoice_number', e.target.value)} /></Field>
        <Field label="Invoice total ($)"><input type="number" min="0" step="0.01" value={form.invoice_total ?? ''} onChange={(e) => change('invoice_total', e.target.value)} /></Field>
        <Field label="Actual parts cost ($)"><input type="number" min="0" step="0.01" value={form.parts_cost_actual ?? ''} onChange={(e) => change('parts_cost_actual', e.target.value)} /></Field>
        <Field label="Parts sold ($)"><input type="number" min="0" step="0.01" value={form.parts_cost_sold ?? ''} onChange={(e) => change('parts_cost_sold', e.target.value)} /></Field>
        <Field label="Tips ($)"><input type="number" min="0" step="0.01" value={form.tips ?? ''} onChange={(e) => change('tips', e.target.value)} /></Field>
        <Field label="Invoice status"><select value={form.invoice_status} onChange={(e) => change('invoice_status', e.target.value)}><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="partial">Partial</option></select></Field>
        <Field label="Job status"><select value={form.job_status} onChange={(e) => change('job_status', e.target.value)}><option value="scheduled">Scheduled</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></Field>
        <Field label="Marketing source"><select value={form.marketing_source || 'Unknown'} onChange={(e) => change('marketing_source', e.target.value)}><option>Unknown</option><option>Google Ads</option><option>Google Business Profile</option><option>Repeat Customer</option><option>Referral</option><option>Property Manager</option><option>Thumbtack</option><option>Other</option></select></Field>
        <Field label="Address" className="span-2"><input value={form.address || ''} onChange={(e) => change('address', e.target.value)} /></Field>
        <Field label="Notes" className="span-3"><textarea rows="3" value={form.notes || ''} onChange={(e) => change('notes', e.target.value)} /></Field>
      </div>

      <label className="checkbox-line"><input type="checkbox" checked={Boolean(form.manual_calculation)} onChange={(e) => change('manual_calculation', e.target.checked)} /> Keep manual financial values (useful for historical Excel overrides)</label>
      {form.manual_calculation && <div className="form-grid five compact manual-grid">
        {[
          ['cc_fee','CC fee'],['tax_collected','Tax'],['warranty_collected','Warranty'],['net_profit','Net profit'],['company_budget','Company budget'],
        ].map(([key,label]) => <Field key={key} label={`${label} ($)`}><input type="number" step="0.01" value={form[key] ?? ''} onChange={(e) => change(key, e.target.value)} /></Field>)}
      </div>}

      {preview && <section className="calculation-preview">
        <div><span>CC fee</span><strong>{money(preview.cc_fee)}</strong></div>
        <div><span>Tax</span><strong>{money(preview.tax_collected)}</strong></div>
        <div><span>Warranty</span><strong>{money(preview.warranty_collected)}</strong></div>
        <div><span>Job Net Profit</span><strong>{money(preview.net_profit)}</strong></div>
        <div><span>Company Budget</span><strong>{money(preview.company_budget)}</strong></div>
        <div className="preview-payouts"><span>Calculated payout split</span><p>{preview.payouts?.filter((p) => p.amount !== 0).map((p) => `${p.technician_name}: ${money(p.amount)}`).join(' · ') || 'No payout'}</p></div>
      </section>}

      <div className="modal-actions"><button type="button" className="button secondary" onClick={onCancel}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save job'}</button></div>
    </form>
  );
}

export default function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [count, setCount] = useState(0);
  const [technicians, setTechnicians] = useState([]);
  const [filters, setFilters] = useState({ q: '', tech: '', job_type: '', invoice_status: '', source_type: '', sort_by: 'date', sort_dir: 'desc' });
  const [modal, setModal] = useState({ open: false, job: null });
  const [error, setError] = useState('');
  const fileRef = useRef();

  const load = async () => {
    try {
      const [jobData, techData] = await Promise.all([
        api(`/api/jobs${queryString(filters)}`), api('/api/technicians'),
      ]);
      setJobs(jobData.rows); setCount(jobData.count); setTechnicians(techData); setError('');
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { const timer = setTimeout(load, 150); return () => clearTimeout(timer); }, [filters]);

  const openEdit = async (id) => {
    const job = await api(`/api/jobs/${id}`);
    const payout_overrides = Object.fromEntries((job.payouts || []).map((p) => [p.technician_id, p.amount]));
    setModal({ open: true, job: { ...job, primary_tech_id: job.primary_tech_id || '', manual_calculation: Boolean(job.manual_calculation), payout_overrides } });
  };
  const save = async (form) => {
    if (modal.job?.id) await api(`/api/jobs/${modal.job.id}`, { method: 'PUT', body: JSON.stringify(form) });
    else await api('/api/jobs', { method: 'POST', body: JSON.stringify(form) });
    setModal({ open: false, job: null }); await load();
  };
  const remove = async (id) => {
    if (!window.confirm('Delete this job? This also removes its calculated payout allocation.')) return;
    await api(`/api/jobs/${id}`, { method: 'DELETE' }); load();
  };
  const importExcel = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (!window.confirm('Add new money rows from this workbook? Existing jobs will stay unchanged, and rows already imported before will be skipped.')) { event.target.value = ''; return; }
    const body = new FormData();
    body.append('file', file);
    body.append('fallback_date', today);
    try {
      const result = await api('/api/jobs/import', { method: 'POST', body });
      const details = [
        `Added ${result.imported} new jobs from ${result.profile_label}.`,
        result.duplicates ? `${result.duplicates} previously imported rows were skipped.` : '',
        result.missing_dates ? `${result.missing_dates} rows had no date and used ${today}.` : '',
        result.generated_customers ? `${result.generated_customers} rows had no customer name and received a generated label.` : '',
      ].filter(Boolean).join('\n');
      window.alert(details);
      load();
    } catch (e) { window.alert(e.message); }
    event.target.value = '';
  };
  const sort = (column) => setFilters((f) => ({ ...f, sort_by: column, sort_dir: f.sort_by === column && f.sort_dir === 'desc' ? 'asc' : 'desc' }));
  const sortMark = (column) => filters.sort_by === column ? (filters.sort_dir === 'asc' ? ' ↑' : ' ↓') : '';

  return (
    <div className="page">
      <div className="page-heading actions-heading">
        <div><h1>Jobs</h1><p>$69 Service Call and Handyman workbooks are combined into one running business total.</p></div>
        <div className="actions">
          <input ref={fileRef} hidden type="file" accept=".xlsx" onChange={importExcel} />
          <button className="button secondary" onClick={() => fileRef.current?.click()}><FileUp size={16}/> Import & Add Excel</button>
          <a className="button secondary" href="/api/jobs/export.csv"><Download size={16}/> Export CSV</a>
          <button className="button primary" onClick={() => setModal({ open: true, job: { ...emptyJob, primary_tech_id: technicians.find((t) => t.active)?.id || '' } })}><Plus size={16}/> Add Job</button>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <section className="panel filter-panel">
        <div className="search-control"><Search size={17}/><input placeholder="Search customer, invoice, address or notes" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })}/></div>
        <select value={filters.tech} onChange={(e) => setFilters({ ...filters, tech: e.target.value })}><option value="">All technicians</option>{technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <select value={filters.job_type} onChange={(e) => setFilters({ ...filters, job_type: e.target.value })}><option value="">All job types</option><option>Sale</option><option>Service Call</option></select>
        <select value={filters.invoice_status} onChange={(e) => setFilters({ ...filters, invoice_status: e.target.value })}><option value="">All invoice statuses</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="partial">Partial</option></select>
        <select value={filters.source_type} onChange={(e) => setFilters({ ...filters, source_type: e.target.value })}><option value="">Both workbooks</option><option value="appliance_69">$69 Service Call</option><option value="handyman">Handyman</option></select>
        <span className="result-count">{count} jobs</span>
      </section>

      <section className="panel table-panel">
        <div className="table-scroll"><table>
          <thead><tr>
            <th onClick={() => sort('date')}>Date{sortMark('date')}</th>
            <th onClick={() => sort('customer')}>Customer{sortMark('customer')}</th>
            <th onClick={() => sort('tech')}>Technician{sortMark('tech')}</th>
            <th>Type</th><th>Payment</th>
            <th className="number" onClick={() => sort('invoice')}>Invoice{sortMark('invoice')}</th>
            <th className="number">Parts</th>
            <th className="number" onClick={() => sort('profit')}>Job Profit{sortMark('profit')}</th>
            <th className="number" onClick={() => sort('company')}>Company{sortMark('company')}</th>
            <th>Status</th><th></th>
          </tr></thead>
          <tbody>{jobs.length ? jobs.map((job) => <tr key={job.id}>
            <td>{job.date}</td><td><strong>{job.customer_name}</strong>{job.invoice_number && <small>#{job.invoice_number}</small>}<small>{job.source_type === 'handyman' ? 'Handyman' : job.source_type === 'appliance_69' ? '$69 Service Call' : 'Manual entry'}</small></td>
            <td>{job.primary_tech_name || '—'}</td><td>{job.job_type}</td><td>{job.payment_method}</td>
            <td className="number">{money(job.invoice_total)}</td><td className="number">{money(job.parts_cost_actual)}</td>
            <td className="number profit">{money(job.net_profit)}</td><td className="number company">{money(job.company_budget)}</td>
            <td><span className={`status ${job.invoice_status}`}>{job.invoice_status}</span></td>
            <td><div className="row-actions"><button onClick={() => openEdit(job.id)}><Pencil size={15}/></button><button className="danger" onClick={() => remove(job.id)}><Trash2 size={15}/></button></div></td>
          </tr>) : <tr><td colSpan="11" className="empty-state">No jobs found. Add a job or import either of your two Excel workbooks.</td></tr>}</tbody>
        </table></div>
      </section>

      <Modal open={modal.open} title={modal.job?.id ? 'Edit job' : 'Add job'} wide onClose={() => setModal({ open: false, job: null })}>
        <JobForm initial={modal.job} technicians={technicians} onSave={save} onCancel={() => setModal({ open: false, job: null })}/>
      </Modal>
    </div>
  );
}
