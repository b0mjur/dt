import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import KpiCard from '../components/KpiCard';
import { api, money } from '../api';

const today = new Date().toISOString().slice(0, 10);

export default function Payouts() {
  const [technicians, setTechnicians] = useState([]);
  const [summary, setSummary] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [form, setForm] = useState({ technician_id: '', date: today, period_start: '', period_end: '', labor_amount: '', parts_amount: '', note: '', paid: true });
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [techs, balances, rows] = await Promise.all([api('/api/technicians'), api('/api/payouts/summary'), api('/api/payouts')]);
      setTechnicians(techs); setSummary(balances); setPayouts(rows);
      setForm((f) => ({ ...f, technician_id: f.technician_id || techs[0]?.id || '' }));
      setError('');
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);
  const total = useMemo(() => Number(form.labor_amount || 0) + Number(form.parts_amount || 0), [form.labor_amount, form.parts_amount]);

  const submit = async (event) => {
    event.preventDefault();
    await api('/api/payouts', { method: 'POST', body: JSON.stringify({ ...form, total_amount: total }) });
    setForm((f) => ({ ...f, labor_amount: '', parts_amount: '', note: '' })); load();
  };
  const remove = async (id) => {
    if (!window.confirm('Delete this payout record?')) return;
    await api(`/api/payouts/${id}`, { method: 'DELETE' }); load();
  };

  const owed = summary.reduce((sum, row) => sum + Number(row.owed || 0), 0);
  const paid = summary.reduce((sum, row) => sum + Number(row.paid || 0), 0);
  return (
    <div className="page">
      <div className="page-heading"><div><h1>Technician Payouts</h1><p>Calculated earnings come from jobs. Record actual payments to see what is still owed.</p></div></div>
      {error && <div className="alert error">{error}</div>}
      <section className="kpi-grid compact-kpis">
        <KpiCard label="Currently Owed" value={money(owed)} tone="warning" />
        <KpiCard label="Recorded Paid" value={money(paid)} tone="positive" />
        {summary.map((row) => <KpiCard key={row.id} label={`${row.name} — Owed`} value={money(row.owed)} note={`Earned ${money(row.earned)} · Paid ${money(row.paid)}`} />)}
      </section>

      <form className="panel entry-form" onSubmit={submit}>
        <div className="panel-heading"><div><h2>Record a payout</h2><p>Labor + optional parts reimbursement = total paid.</p></div></div>
        <div className="form-grid five">
          <label className="field"><span>Technician</span><select value={form.technician_id} onChange={(e) => setForm({ ...form, technician_id: Number(e.target.value) })}>{technicians.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className="field"><span>Date</span><input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })}/></label>
          <label className="field"><span>Labor paid ($)</span><input type="number" min="0" step="0.01" required value={form.labor_amount} onChange={(e) => setForm({ ...form, labor_amount: e.target.value })}/></label>
          <label className="field"><span>Parts paid ($)</span><input type="number" min="0" step="0.01" value={form.parts_amount} onChange={(e) => setForm({ ...form, parts_amount: e.target.value })}/></label>
          <label className="field"><span>Total</span><input readOnly value={total.toFixed(2)}/></label>
          <label className="field"><span>Period start</span><input type="date" value={form.period_start} onChange={(e) => setForm({ ...form, period_start: e.target.value })}/></label>
          <label className="field"><span>Period end</span><input type="date" value={form.period_end} onChange={(e) => setForm({ ...form, period_end: e.target.value })}/></label>
          <label className="field span-2"><span>Zelle note / confirmation</span><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}/></label>
          <label className="checkbox-line align-end"><input type="checkbox" checked={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.checked })}/> Already paid</label>
        </div>
        <button className="button primary"><Plus size={16}/> Add payout</button>
      </form>

      <section className="panel table-panel">
        <div className="table-scroll"><table><thead><tr><th>Date</th><th>Technician</th><th>Period</th><th className="number">Labor</th><th className="number">Parts</th><th className="number">Total</th><th>Note</th><th></th></tr></thead>
          <tbody>{payouts.length ? payouts.map((row) => <tr key={row.id}><td>{row.date}</td><td><strong>{row.technician_name}</strong></td><td>{row.period_start || '—'} → {row.period_end || '—'}</td><td className="number">{money(row.labor_amount)}</td><td className="number">{money(row.parts_amount)}</td><td className="number profit">{money(row.total_amount)}</td><td>{row.note || '—'}</td><td><div className="row-actions"><button className="danger" onClick={() => remove(row.id)}><Trash2 size={15}/></button></div></td></tr>) : <tr><td colSpan="8" className="empty-state">No payout records yet.</td></tr>}</tbody>
        </table></div>
      </section>
    </div>
  );
}
