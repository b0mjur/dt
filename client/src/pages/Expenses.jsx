import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import KpiCard from '../components/KpiCard';
import { api, money } from '../api';

const categories = ['Google Ads','Legal / Lawyer','Office','Insurance','Software','Supplies','Fuel','Vehicle','Tools','Phone','Bank Fees','Other'];
const today = new Date().toISOString().slice(0, 10);

export default function Expenses() {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ date: today, category: 'Google Ads', amount: '', vendor: '', notes: '', is_fixed: false });
  const [error, setError] = useState('');
  const load = () => api('/api/expenses').then(setRows).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const totals = useMemo(() => Object.fromEntries(categories.map((c) => [c, rows.filter((r) => r.category === c).reduce((s, r) => s + Number(r.amount), 0)])), [rows]);

  const submit = async (event) => {
    event.preventDefault();
    await api('/api/expenses', { method: 'POST', body: JSON.stringify(form) });
    setForm((f) => ({ ...f, amount: '', vendor: '', notes: '' })); load();
  };
  const remove = async (id) => {
    if (!window.confirm('Delete this expense?')) return;
    await api(`/api/expenses/${id}`, { method: 'DELETE' }); load();
  };
  return (
    <div className="page">
      <div className="page-heading"><div><h1>Expenses</h1><p>Track Google Ads, legal, insurance, office, software, supplies and any other business expense.</p></div></div>
      {error && <div className="alert error">{error}</div>}
      <form className="panel entry-form" onSubmit={submit}>
        <div className="form-grid five">
          <label className="field"><span>Date</span><input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })}/></label>
          <label className="field"><span>Category</span><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field"><span>Amount ($)</span><input type="number" min="0" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}/></label>
          <label className="field"><span>Vendor</span><input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })}/></label>
          <label className="field"><span>Notes</span><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}/></label>
        </div>
        <div className="inline-actions"><label className="checkbox-line"><input type="checkbox" checked={form.is_fixed} onChange={(e) => setForm({ ...form, is_fixed: e.target.checked })}/> Fixed / recurring expense</label><button className="button primary"><Plus size={16}/> Add expense</button></div>
      </form>

      <section className="kpi-grid compact-kpis expense-cards">
        {categories.filter((c) => totals[c] > 0 || ['Google Ads','Legal / Lawyer','Office','Insurance','Software','Supplies','Other'].includes(c)).map((category) => <KpiCard key={category} label={category} value={money(totals[category])}/>) }
      </section>

      <section className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Notes</th><th>Type</th><th className="number">Amount</th><th></th></tr></thead>
        <tbody>{rows.length ? rows.map((row) => <tr key={row.id}><td>{row.date}</td><td><strong>{row.category}</strong></td><td>{row.vendor || '—'}</td><td>{row.notes || '—'}</td><td>{row.is_fixed ? <span className="status partial">Fixed</span> : 'Variable'}</td><td className="number negative">{money(row.amount)}</td><td><div className="row-actions"><button className="danger" onClick={() => remove(row.id)}><Trash2 size={15}/></button></div></td></tr>) : <tr><td colSpan="7" className="empty-state">No expenses recorded yet.</td></tr>}</tbody>
      </table></div></section>
    </div>
  );
}
