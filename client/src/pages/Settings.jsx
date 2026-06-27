import { useEffect, useState } from 'react';
import { Download, Plus, Save } from 'lucide-react';
import { api } from '../api';

export default function Settings() {
  const [settings, setSettings] = useState(null);
  const [technicians, setTechnicians] = useState([]);
  const [newTech, setNewTech] = useState({ name: '', role: 'technician' });
  const [message, setMessage] = useState('');
  const load = async () => {
    const [s, t] = await Promise.all([api('/api/settings'), api('/api/technicians')]);
    setSettings(s); setTechnicians(t);
  };
  useEffect(() => { load(); }, []);
  if (!settings) return <div className="page"><p>Loading…</p></div>;

  const saveSettings = async (event) => {
    event.preventDefault();
    const result = await api('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
    setSettings(result); setMessage('Settings saved. New and recalculated jobs will use these rules.');
  };
  const updateTech = async (tech, patch) => {
    const result = await api(`/api/technicians/${tech.id}`, { method: 'PUT', body: JSON.stringify({ ...tech, ...patch }) });
    setTechnicians((rows) => rows.map((row) => row.id === tech.id ? result : row));
  };
  const addTech = async (event) => {
    event.preventDefault();
    const result = await api('/api/technicians', { method: 'POST', body: JSON.stringify(newTech) });
    setTechnicians((rows) => [...rows, result]); setNewTech({ name: '', role: 'technician' });
  };
  const set = (key, value) => setSettings((current) => ({ ...current, [key]: value }));

  return (
    <div className="page">
      <div className="page-heading actions-heading"><div><h1>Settings</h1><p>These defaults are based on the Settings sheet and payout formulas in your Excel workbook.</p></div><a className="button secondary" href="/api/backup"><Download size={16}/> Download database backup</a></div>
      {message && <div className="alert success">{message}</div>}
      <form className="panel entry-form" onSubmit={saveSettings}>
        <div className="panel-heading"><div><h2>Financial rules</h2><p>Historical imported jobs keep their manual values. These settings apply to new jobs and jobs you recalculate.</p></div></div>
        <div className="form-grid four">
          <label className="field"><span>Business name</span><input value={settings.business_name || ''} onChange={(e) => set('business_name', e.target.value)}/></label>
          <label className="field"><span>Card fee rate (%)</span><input type="number" step="0.01" value={Number(settings.cc_fee_rate || 0) * 100} onChange={(e) => set('cc_fee_rate', Number(e.target.value) / 100)}/></label>
          <label className="field"><span>Parts tax rate (%)</span><input type="number" step="0.01" value={Number(settings.parts_tax_rate || 0) * 100} onChange={(e) => set('parts_tax_rate', Number(e.target.value) / 100)}/></label>
          <label className="field"><span>Warranty per sale ($)</span><input type="number" step="0.01" value={settings.warranty_per_sale} onChange={(e) => set('warranty_per_sale', Number(e.target.value))}/></label>
          <label className="field"><span>Company base per sale ($)</span><input type="number" step="0.01" value={settings.company_sale_base} onChange={(e) => set('company_sale_base', Number(e.target.value))}/></label>
          <label className="field"><span>Field tech sale share (%)</span><input type="number" step="1" value={Number(settings.field_tech_sale_rate || 0) * 100} onChange={(e) => set('field_tech_sale_rate', Number(e.target.value) / 100)}/></label>
          <label className="field"><span>Primary owner sale share (%)</span><input type="number" step="1" value={Number(settings.owner_primary_sale_rate || 0) * 100} onChange={(e) => set('owner_primary_sale_rate', Number(e.target.value) / 100)}/></label>
          <label className="field"><span>Field tech service share (%)</span><input type="number" step="1" value={Number(settings.field_tech_service_rate || 0) * 100} onChange={(e) => set('field_tech_service_rate', Number(e.target.value) / 100)}/></label>
        </div>
        <label className="checkbox-line"><input type="checkbox" checked={Boolean(settings.prevent_negative_payouts)} onChange={(e) => set('prevent_negative_payouts', e.target.checked)}/> Prevent negative calculated payout amounts</label>
        <button className="button primary"><Save size={16}/> Save settings</button>
      </form>

      <section className="panel entry-form">
        <div className="panel-heading"><div><h2>Technicians and owners</h2><p>Owners receive the owner split. Technicians receive the field-tech split.</p></div></div>
        <div className="technician-list">{technicians.map((tech) => <div className="technician-row" key={tech.id}><input value={tech.name} onChange={(e) => setTechnicians((rows) => rows.map((r) => r.id === tech.id ? { ...r, name: e.target.value } : r))} onBlur={() => updateTech(tech, { name: tech.name })}/><select value={tech.role} onChange={(e) => updateTech(tech, { role: e.target.value })}><option value="technician">Technician</option><option value="owner">Owner</option></select><label className="checkbox-line"><input type="checkbox" checked={Boolean(tech.active)} onChange={(e) => updateTech(tech, { active: e.target.checked })}/> Active</label><button className="button secondary" onClick={() => updateTech(tech, tech)}>Save</button></div>)}</div>
        <form className="inline-add" onSubmit={addTech}><input required placeholder="New technician name" value={newTech.name} onChange={(e) => setNewTech({ ...newTech, name: e.target.value })}/><select value={newTech.role} onChange={(e) => setNewTech({ ...newTech, role: e.target.value })}><option value="technician">Technician</option><option value="owner">Owner</option></select><button className="button primary"><Plus size={16}/> Add technician</button></form>
      </section>
    </div>
  );
}
