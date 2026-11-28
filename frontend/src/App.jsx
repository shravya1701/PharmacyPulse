import { useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  LayoutDashboard,
  Pill,
  ShieldCheck,
} from 'lucide-react';
import api from './api';
import Dashboard from './pages/Dashboard';
import Medications from './pages/Medications';
import Batches from './pages/Batches';
import SubstituteFinder from './pages/SubstituteFinder';
import ExpiryAlerts from './pages/ExpiryAlerts';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/medications', label: 'Medications', icon: Pill },
  { to: '/batches', label: 'Batches & FEFO', icon: Boxes },
  { to: '/substitutes', label: 'Substitute Finder', icon: ArrowLeftRight },
  { to: '/expiry-alerts', label: 'Expiry Alerts', icon: AlertTriangle },
];

const ROUTE_TITLES = {
  '/': 'Dashboard',
  '/medications': 'Medications',
  '/batches': 'Batches & FEFO',
  '/substitutes': 'Substitute Finder',
  '/expiry-alerts': 'Expiry Alerts',
};

function AppShell() {
  const location = useLocation();
  const [criticalCount, setCriticalCount] = useState(0);
  const [apiOnline, setApiOnline] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const upcomingRes = await api.get('/expiry/upcoming', { params: { days: 7 } });
        if (!cancelled) {
          setApiOnline(true);
          setCriticalCount(Array.isArray(upcomingRes.data) ? upcomingRes.data.length : 0);
        }
      } catch {
        if (!cancelled) {
          setApiOnline(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const currentTitle = ROUTE_TITLES[location.pathname] || 'Dashboard';

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] lg:flex-row">
      <aside className="z-20 flex w-full shrink-0 flex-col border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:border-b-0 lg:border-r">
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-violet-600 text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-slate-900">
              PharmaPulse
            </span>
          </div>
          <span
            className={`h-2 w-2 rounded-full lg:hidden ${
              apiOnline === false
                ? 'bg-red-500'
                : apiOnline === true
                  ? 'bg-emerald-500'
                  : 'bg-amber-400'
            }`}
          />
        </div>

        <nav className="flex gap-1 overflow-x-auto p-2.5 lg:flex-1 lg:flex-col lg:overflow-visible">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-w-max items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors lg:w-full ${
                  isActive
                    ? 'bg-violet-50 text-violet-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-violet-600' : 'text-slate-400'
                      }`}
                    />
                    <span>{label}</span>
                  </span>
                  {to === '/expiry-alerts' && criticalCount > 0 && (
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                        isActive
                          ? 'bg-violet-100 text-violet-800'
                          : 'border border-red-200/70 bg-red-50 text-red-700'
                      }`}
                    >
                      {criticalCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="hidden border-t border-slate-200 p-3.5 lg:block">
          <div className="flex items-center gap-2.5 text-xs">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                apiOnline === false
                  ? 'bg-red-500'
                  : apiOnline === true
                    ? 'bg-emerald-500'
                    : 'bg-amber-400'
              }`}
            />
            <div className="min-w-0">
              <p className="truncate font-medium text-slate-700">
                {apiOnline === false
                  ? 'Backend offline'
                  : apiOnline === true
                    ? 'Engine connected'
                    : 'Connecting...'}
              </p>
              <p className="truncate text-[11px] text-slate-400">
                {apiOnline === false ? 'Start FastAPI on :8000' : 'FastAPI · Min-Heap & Graph'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur-sm sm:px-8">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-400">Workspace</span>
            <span className="text-slate-300">/</span>
            <span className="font-medium text-slate-900">{currentTitle}</span>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline === false
                  ? 'bg-red-500'
                  : apiOnline === true
                    ? 'bg-emerald-500'
                    : 'bg-amber-400'
              }`}
            />
            <span className="hidden sm:inline">
              {apiOnline === false
                ? 'API Unreachable'
                : apiOnline === true
                  ? 'Live'
                  : 'Checking...'}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-6 sm:px-8">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/medications" element={<Medications />} />
            <Route path="/batches" element={<Batches />} />
            <Route path="/substitutes" element={<SubstituteFinder />} />
            <Route path="/expiry-alerts" element={<ExpiryAlerts />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}