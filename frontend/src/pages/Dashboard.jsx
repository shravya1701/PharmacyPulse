import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BellRing,
  Boxes,
  CheckCircle2,
  Clock,
  Pill,
  Plus,
  RefreshCw,
} from 'lucide-react';
import api, { getErrorMessage } from '../api';

export default function Dashboard() {
  const [meds, setMeds] = useState([]);
  const [batches, setBatches] = useState([]);
  const [upcoming7, setUpcoming7] = useState([]);
  const [upcoming30, setUpcoming30] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboardPayload = async () => {
    const [medsRes, batchesRes, up7Res, up30Res, alertsRes] = await Promise.all([
      api.get('/medications'),
      api.get('/batches', { params: { status: 'active' } }),
      api.get('/expiry/upcoming', { params: { days: 7 } }),
      api.get('/expiry/upcoming', { params: { days: 30 } }),
      api.get('/expiry/alerts'),
    ]);
    return {
      meds: medsRes.data || [],
      batches: batchesRes.data || [],
      upcoming7: up7Res.data || [],
      upcoming30: up30Res.data || [],
      alerts: alertsRes.data || [],
    };
  };

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchDashboardPayload();
      setMeds(data.meds);
      setBatches(data.batches);
      setUpcoming7(data.upcoming7);
      setUpcoming30(data.upcoming30);
      setAlerts(data.alerts);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load dashboard overview.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchDashboardPayload();
        if (!cancelled) {
          setMeds(data.meds);
          setBatches(data.batches);
          setUpcoming7(data.upcoming7);
          setUpcoming30(data.upcoming30);
          setAlerts(data.alerts);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load dashboard overview.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const totalUnits = batches.reduce((acc, b) => acc + (b.quantity || 0), 0);
  const medMap = Object.fromEntries(meds.map((m) => [m.id, m.name]));

  const classCounts = meds.reduce((acc, m) => {
    const cls = m.therapeutic_class?.trim() || 'Uncategorized';
    acc[cls] = (acc[cls] || 0) + 1;
    return acc;
  }, {});
  const classEntries = Object.entries(classCounts).sort((a, b) => b[1] - a[1]);
  const maxClassCount = Math.max(1, ...classEntries.map(([, c]) => c));

  const metricCards = [
    {
      label: 'Total Medications',
      value: meds.length,
      subtext: `${meds.filter((m) => m.type === 'brand').length} brand · ${meds.filter((m) => m.type === 'generic').length} generic`,
      icon: Pill,
      accent: 'text-slate-900',
      iconTone: 'text-slate-500 bg-slate-100',
    },
    {
      label: 'Active Stock Batches',
      value: batches.length,
      subtext: `${totalUnits.toLocaleString()} units on shelves`,
      icon: Boxes,
      accent: 'text-slate-900',
      iconTone: 'text-slate-500 bg-slate-100',
    },
    {
      label: 'Expiring < 7 Days',
      value: upcoming7.length,
      subtext: upcoming7.length > 0 ? 'Requires immediate FEFO' : 'No critical expiries',
      icon: AlertTriangle,
      accent: upcoming7.length > 0 ? 'text-red-600' : 'text-emerald-700',
      iconTone: upcoming7.length > 0 ? 'text-red-600 bg-red-50' : 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Open Heap Alerts',
      value: alerts.length,
      subtext: `${upcoming30.length} batches due within 30d`,
      icon: BellRing,
      accent: alerts.length > 0 ? 'text-amber-700' : 'text-slate-900',
      iconTone: alerts.length > 0 ? 'text-amber-700 bg-amber-50' : 'text-slate-500 bg-slate-100',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Operations Overview
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Monitor FEFO shelf priority, stock levels, and active expiry alerts.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={loadDashboard} className="btn-secondary">
            <RefreshCw className={`h-4 w-4 text-slate-400 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link to="/batches" className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Stock
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metricCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="card-surface p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-md ${card.iconTone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className={`mt-2.5 text-2xl font-semibold tracking-tight tabular-nums ${card.accent}`}>
                {loading ? '—' : card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.subtext}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card-surface overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <h3 className="text-sm font-semibold text-slate-900">
                Soonest-Expiring Watchlist
              </h3>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                30d FEFO
              </span>
            </div>
            <Link
              to="/expiry-alerts"
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-700"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Loading expiring batches...
              </div>
            ) : upcoming30.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-500" />
                <p className="mt-2 text-sm font-medium text-slate-900">
                  All active shelves are healthy
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  No batches expiring within the next 30 days.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-2.5">Medication</th>
                    <th className="px-4 py-2.5">LOT #</th>
                    <th className="px-4 py-2.5">Qty</th>
                    <th className="px-4 py-2.5">Shelf</th>
                    <th className="px-5 py-2.5 text-right">Time Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {upcoming30.slice(0, 7).map((item) => {
                    const isRed = item.days_remaining < 7;
                    return (
                      <tr key={item.batch_id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {medMap[item.medication_id] || `Medication #${item.medication_id}`}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {item.lot_number}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{item.quantity}</td>
                        <td className="px-4 py-3 text-slate-500">{item.shelf_location || '—'}</td>
                        <td className="px-5 py-3 text-right">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                              isRed
                                ? 'border-red-200 bg-red-50 text-red-700'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {item.days_remaining < 0
                              ? `Expired (${Math.abs(item.days_remaining)}d)`
                              : `${item.days_remaining}d left`}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="card-surface p-5">
            <h3 className="text-sm font-semibold text-slate-900">Therapeutic Classes</h3>
            <p className="mt-0.5 text-xs text-slate-500">Active catalog distribution</p>

            {classEntries.length === 0 ? (
              <p className="mt-4 rounded-md border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                Add medications to see class breakdown.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {classEntries.slice(0, 5).map(([cls, count]) => {
                  const pct = Math.round((count / maxClassCount) * 100);
                  return (
                    <div key={cls}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-slate-700">{cls}</span>
                        <span className="font-mono font-medium text-slate-900">{count}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-violet-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card-surface p-5">
            <h3 className="text-sm font-semibold text-slate-900">Quick Actions</h3>
            <p className="mt-0.5 text-xs text-slate-500">Common daily workflows</p>
            <div className="mt-3 divide-y divide-slate-100">
              <Link
                to="/batches"
                className="flex items-center justify-between py-2.5 text-sm font-medium text-slate-700 transition hover:text-violet-700"
              >
                <span className="flex items-center gap-2.5">
                  <Boxes className="h-4 w-4 text-slate-400" />
                  Dispense Stock (FEFO)
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
              <Link
                to="/substitutes"
                className="flex items-center justify-between py-2.5 text-sm font-medium text-slate-700 transition hover:text-violet-700"
              >
                <span className="flex items-center gap-2.5">
                  <ArrowLeftRight className="h-4 w-4 text-slate-400" />
                  Find Generic Substitute
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
              <Link
                to="/expiry-alerts"
                className="flex items-center justify-between py-2.5 text-sm font-medium text-slate-700 transition hover:text-violet-700"
              >
                <span className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-slate-400" />
                  Inspect Quarantine Queue
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}