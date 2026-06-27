import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import DateRangeFilter from '../components/DateRangeFilter';
import { api, money, percent, queryString } from '../api';

const tabs = [['weekly','Weekly'],['monthly','Monthly'],['technician','By Technician'],['marketing','By Marketing'],['unpaid','Unpaid']];

export default function Reports() {
  const [group, setGroup] = useState('weekly');
  const [range, setRange] = useState({ from: '', to: '', preset: 'all' });
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/api/reports${queryString({ group, from: range.from, to: range.to })}`).then((data) => { setRows(data.rows); setError(''); }).catch((e) => setError(e.message));
  }, [group, range.from, range.to]);

  const isTime = group === 'weekly' || group === 'monthly';
  return (
    <div className="page">
      <div className="page-heading"><div><h1>Reports</h1><p>Understand profitability by period, technician and marketing source.</p></div></div>
      <DateRangeFilter value={range} onChange={setRange}/>
      <div className="tabs">{tabs.map(([key,label]) => <button key={key} className={group === key ? 'active' : ''} onClick={() => setGroup(key)}>{label}</button>)}</div>
      {error && <div className="alert error">{error}</div>}
      {group !== 'unpaid' && <section className="panel chart-panel report-chart"><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={rows}><CartesianGrid strokeDasharray="4 4" vertical={false}/><XAxis dataKey={isTime ? 'period' : group === 'technician' ? 'technician' : 'marketing_source'} tick={{ fontSize: 12 }}/><YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`}/><Tooltip formatter={(value) => money(value)}/><Legend/><Bar dataKey="revenue" name="Revenue" fill="#5eead4"/><Bar dataKey={isTime ? 'business_net_income' : 'company_budget'} name={isTime ? 'Business Net Income' : 'Company Budget'} fill="#0f766e"/></BarChart></ResponsiveContainer></div></section>}

      <section className="panel table-panel"><div className="table-scroll"><table>
        {isTime && <><thead><tr><th>Period</th><th className="number">Jobs</th><th className="number">Revenue</th><th className="number">Parts</th><th className="number">CC Fees</th><th className="number">Job Net Profit</th><th className="number">Company Budget</th><th className="number">Expenses</th><th className="number">Business Net</th><th className="number">Margin</th></tr></thead><tbody>{rows.map((r) => <tr key={r.period}><td>{r.period}</td><td className="number">{r.jobs}</td><td className="number">{money(r.revenue)}</td><td className="number">{money(r.parts)}</td><td className="number">{money(r.cc_fees)}</td><td className="number profit">{money(r.job_net_profit)}</td><td className="number company">{money(r.company_budget)}</td><td className="number negative">{money(r.expenses)}</td><td className="number profit">{money(r.business_net_income)}</td><td className="number">{percent(r.margin)}</td></tr>)}</tbody></>}
        {group === 'technician' && <><thead><tr><th>Technician</th><th className="number">Jobs</th><th className="number">Revenue</th><th className="number">Job Net Profit</th><th className="number">Company Budget</th></tr></thead><tbody>{rows.map((r) => <tr key={r.technician}><td><strong>{r.technician}</strong></td><td className="number">{r.jobs}</td><td className="number">{money(r.revenue)}</td><td className="number profit">{money(r.job_net_profit)}</td><td className="number company">{money(r.company_budget)}</td></tr>)}</tbody></>}
        {group === 'marketing' && <><thead><tr><th>Marketing source</th><th className="number">Jobs</th><th className="number">Revenue</th><th className="number">Company Budget</th></tr></thead><tbody>{rows.map((r) => <tr key={r.marketing_source}><td><strong>{r.marketing_source}</strong></td><td className="number">{r.jobs}</td><td className="number">{money(r.revenue)}</td><td className="number company">{money(r.company_budget)}</td></tr>)}</tbody></>}
        {group === 'unpaid' && <><thead><tr><th>Date</th><th>Customer</th><th>Technician</th><th>Status</th><th className="number">Invoice</th></tr></thead><tbody>{rows.length ? rows.map((r) => <tr key={r.id}><td>{r.date}</td><td><strong>{r.customer_name}</strong></td><td>{r.primary_tech_name || '—'}</td><td><span className={`status ${r.invoice_status}`}>{r.invoice_status}</span></td><td className="number negative">{money(r.invoice_total)}</td></tr>) : <tr><td colSpan="5" className="empty-state">No unpaid invoices in this date range.</td></tr>}</tbody></>}
      </table></div></section>
    </div>
  );
}
