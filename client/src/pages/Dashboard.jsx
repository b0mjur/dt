import { useEffect, useState } from 'react';
import { Area, CartesianGrid, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ComposedChart } from 'recharts';
import DateRangeFilter from '../components/DateRangeFilter';
import KpiCard from '../components/KpiCard';
import { api, money, percent, queryString } from '../api';

export default function Dashboard() {
  const [range, setRange] = useState({ from: '', to: '', preset: 'all' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    api(`/api/dashboard${queryString(range)}`).then(setData).catch((e) => setError(e.message));
  }, [range.from, range.to]);

  const totals = data?.totals || {};
  return (
    <div className="page">
      <div className="page-heading">
        <div><h1>Dashboard</h1><p>Revenue, job profit, company money, payouts and expenses in one view.</p></div>
      </div>
      <DateRangeFilter value={range} onChange={setRange} />
      {error && <div className="alert error">{error}</div>}
      <section className="kpi-grid">
        <KpiCard label="Revenue (Invoices)" value={money(totals.revenue)} note={`${totals.jobs || 0} jobs`} />
        <KpiCard label="Job Net Profit" value={money(totals.job_net_profit)} note="Excel Net Profit column" tone="positive" />
        <KpiCard label="Business Net Income" value={money(totals.business_net_income)} note="Company budget − expenses" tone={totals.business_net_income < 0 ? 'negative' : 'positive'} />
        <KpiCard label="Business Margin" value={percent(totals.profit_margin)} />
        <KpiCard label="Company Budget" value={money(totals.company_budget)} note="Calculated from job splits" />
        <KpiCard label="Parts Cost (Actual)" value={money(totals.parts_actual)} />
        <KpiCard label="CC Processing Fees" value={money(totals.cc_fees)} />
        <KpiCard label="All Expenses" value={money(totals.expenses)} tone="negative" />
        <KpiCard label="Google Ads" value={money(totals.google_ads)} />
        <KpiCard label="Fixed Expenses" value={money(totals.fixed_expenses)} />
        <KpiCard label="Recorded Tech Payments" value={money(totals.recorded_tech_payouts)} />
        <KpiCard label="Unpaid Invoices" value={money(totals.unpaid_invoices)} tone="warning" />
      </section>

      <section className="panel chart-panel">
        <div className="panel-heading"><div><h2>Revenue and profit by week</h2><p>Job Net Profit follows your Excel definition. Business Net Income subtracts business expenses from Company Budget.</p></div></div>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data?.series || []} margin={{ top: 12, right: 24, bottom: 4, left: 4 }}>
              <CartesianGrid strokeDasharray="4 4" vertical={false} />
              <XAxis dataKey="period" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => money(value)} />
              <Legend />
              <Area type="monotone" dataKey="revenue" name="Revenue" fill="#99f6e4" stroke="#14b8a6" fillOpacity={0.45} />
              <Line type="monotone" dataKey="job_net_profit" name="Job Net Profit" stroke="#0f766e" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="business_net_income" name="Business Net Income" stroke="#2563eb" strokeWidth={2.5} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
