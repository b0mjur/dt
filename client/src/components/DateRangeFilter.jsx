import { format, startOfWeek, startOfMonth, subDays, subMonths, startOfYear } from 'date-fns';

const iso = (date) => format(date, 'yyyy-MM-dd');

export default function DateRangeFilter({ value, onChange }) {
  const now = new Date();
  const applyPreset = (preset) => {
    const presets = {
      week: [iso(startOfWeek(now, { weekStartsOn: 1 })), iso(now)],
      month: [iso(startOfMonth(now)), iso(now)],
      lastMonth: [iso(startOfMonth(subMonths(now, 1))), iso(subDays(startOfMonth(now), 1))],
      days90: [iso(subDays(now, 89)), iso(now)],
      year: [iso(startOfYear(now)), iso(now)],
      all: ['', ''],
    };
    const [from, to] = presets[preset];
    onChange({ from, to, preset });
  };

  return (
    <div className="date-filter">
      <div className="preset-buttons">
        {[['week','This week'],['month','This month'],['lastMonth','Last month'],['days90','Last 90 days'],['year','This year'],['all','All time']].map(([key,label]) => (
          <button key={key} className={value.preset === key ? 'active' : ''} onClick={() => applyPreset(key)}>{label}</button>
        ))}
      </div>
      <label>From<input type="date" value={value.from || ''} onChange={(e) => onChange({ ...value, from: e.target.value, preset: 'custom' })} /></label>
      <label>To<input type="date" value={value.to || ''} onChange={(e) => onChange({ ...value, to: e.target.value, preset: 'custom' })} /></label>
    </div>
  );
}
