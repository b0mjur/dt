import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, BriefcaseBusiness, WalletCards, ReceiptText, ChartNoAxesCombined, Settings } from 'lucide-react';

const links = [
  ['/', 'Dashboard', LayoutDashboard],
  ['/jobs', 'Jobs', BriefcaseBusiness],
  ['/payouts', 'Payouts', WalletCards],
  ['/expenses', 'Expenses', ReceiptText],
  ['/reports', 'Reports', ChartNoAxesCombined],
  ['/settings', 'Settings', Settings],
];

export default function Layout() {
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">A</span>
            <div><strong>Accountant</strong><small> appliance business tracker</small></div>
          </div>
          <nav>
            {links.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => isActive ? 'active' : ''}>
                <Icon size={16} /><span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="app-shell"><Outlet /></main>
    </>
  );
}
