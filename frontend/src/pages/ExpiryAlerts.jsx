import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  CheckCircle2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import api, { getErrorMessage } from '../api';

export default function ExpiryAlerts() {
  const [horizon, setHorizon] = useState(30);
  const [meds, setMeds] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingHeap, setCheckingHeap] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const loadData = async (days = horizon) => {
    setLoading(true);
    setError('');
    try {
      const [medsRes, upRes, alertsRes] = await Promise.all([
        api.get('/medications'),
        api.get('/expiry/upcoming', { params: { days } }),
        api.get('/expiry/alerts'),
      ]);
      setMeds(medsRes.data || []);
      setUpcoming(upRes.data || []);
      setAlerts(alertsRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load expiry alert data.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [medsRes, upRes, alertsRes] = await Promise.all([
          api.get('/medications'),
          api.get('/expiry/upcoming', { params: { days: horizon } }),
          api.get('/expiry/alerts'),
        ]);
        if (!cancelled) {
          setMeds(medsRes.data || []);
          setUpcoming(upRes.data || []);
          setAlerts(alertsRes.data || []);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load expiry alert data.'));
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
  }, [horizon]);

  const handleRunHeapCheck = async () => {
    setCheckingHeap(true);
    setError('');
    try {
      const res = await api.post('/expiry/check', {});
      setToast(`Min-Heap scan finished: ${res.data.alerts_created} new alert(s) logged.`);
      await loadData(horizon);
    } catch (err) {
      setError(getErrorMessage(err, 'Heap expiry check failed.'));
    } finally {
      setCheckingHeap(false);
    }
  };

  const handleDisposeBatch = async (batchId, lotNumber) => {
    setError('');
    try {
      await api.delete(`/batches/${batchId}`);
      setToast(`Quarantined and disposed batch ${lotNumber}.`);
      await loadData(horizon);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to dispose batch.'));
    }
  };

  const medLookup = Object.fromEntries(meds.map((m) => [m.id, m.name]));

  const redItems = upcoming.filter((u) => u.days_remaining < 7);
  const yellowItems = upcoming.filter((u) => u.days_remaining >= 7 && u.days_remaining < 30);
  const greenItems = upcoming.filter((u) => u.days_remaining >= 30);

  const redUnits = redItems.reduce((acc, i) => acc + (i.quantity || 0), 0);
  const yellowUnits = yellowItems.reduce((acc, i) => acc + (i.quantity || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Expiry Alerts &amp; Priority Queue
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Min-Heap ordered shelf monitoring for urgent FEFO rotation and quarantine.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
            {[7, 30, 60, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setHorizon(d)}
                className={`rounded px-3 py-1 text-xs font-medium transition ${
                  horizon === d
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRunHeapCheck}
            disabled={checkingHeap}
            className="btn-primary"
          >
            <RefreshCw className={`h-4 w-4 ${checkingHeap ? 'animate-spin' : ''}`} />
            {checkingHeap ? 'Scanning...' : 'Run Heap Scan'}
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center justify-between rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-medium text-violet-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-violet-600" />
            {toast}
          </span>
          <button type="button" onClick={() => setToast('')} className="text-xs font-medium underline">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="card-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Critical (&lt; 7 Days)</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-red-50 text-red-600">
              <AlertOctagon className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-red-600">
            {redItems.length} <span className="text-sm font-normal text-slate-500">batches</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {redUnits.toLocaleString()} units require immediate quarantine or FEFO
          </p>
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Warning (7–29 Days)</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-amber-50 text-amber-700">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-amber-700">
            {yellowItems.length} <span className="text-sm font-normal text-slate-500">batches</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {yellowUnits.toLocaleString()} units — prioritize FEFO rotation
          </p>
        </div>

        <div className="card-surface p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Healthy (&ge; 30 Days)</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-600">
              <BellRing className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
            {greenItems.length} <span className="text-sm font-normal text-slate-500">lots</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {alerts.length} persisted Min-Heap alert{alerts.length !== 1 ? 's' : ''} in queue
          </p>
        </div>
      </div>

      <div className="card-surface overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Expiring Stock Queue (Next {horizon} Days)
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-4 py-2.5">Medication</th>
                <th className="px-4 py-2.5">LOT Number</th>
                <th className="px-4 py-2.5">Quantity</th>
                <th className="px-4 py-2.5">Expiry Date</th>
                <th className="px-4 py-2.5">Shelf</th>
                <th className="px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                    Loading expiry queue...
                  </td>
                </tr>
              ) : upcoming.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center">
                    <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
                    <p className="mt-2 text-sm font-medium text-slate-900">
                      No batches expiring within {horizon} days
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Expand the lookahead window above to inspect further ahead.
                    </p>
                  </td>
                </tr>
              ) : (
                upcoming.map((item) => {
                  const days = item.days_remaining;
                  const isRed = days < 7;
                  const isYellow = days >= 7 && days < 30;

                  const badgeClass = isRed
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : isYellow
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700';

                  const label =
                    days < 0
                      ? `Expired (${Math.abs(days)}d)`
                      : isRed
                        ? `Critical · ${days}d`
                        : isYellow
                          ? `Warning · ${days}d`
                          : `Safe · ${days}d`;

                  return (
                    <tr key={item.batch_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${badgeClass}`}
                        >
                          {label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {medLookup[item.medication_id] || `Medication #${item.medication_id}`}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {item.lot_number}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{item.quantity}</td>
                      <td className="px-4 py-3 text-slate-700">{item.expiry_date}</td>
                      <td className="px-4 py-3 text-slate-500">{item.shelf_location || '—'}</td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/substitutes?medId=${item.medication_id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-violet-700"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5 text-slate-400" />
                            Substitute
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDisposeBatch(item.batch_id, item.lot_number)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100"
                            title="Quarantine & dispose lot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Quarantine
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card-surface p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Persisted Min-Heap Alerts</h3>
            <p className="text-xs text-slate-500">Logged by background or manual heap scans</p>
          </div>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
            {alerts.length} active
          </span>
        </div>

        {alerts.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No unacknowledged heap alerts yet. Click &ldquo;Run Heap Scan&rdquo; above to check for
            expiring lots.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {alerts.map((al) => {
              const dotColor =
                al.urgency === 'red'
                  ? 'bg-red-500'
                  : al.urgency === 'yellow'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
              return (
                <div
                  key={al.id}
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50/50 px-3.5 py-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`h-2 w-2 rounded-full ${dotColor}`} />
                    <div>
                      <p className="text-xs font-semibold capitalize text-slate-900">
                        {al.urgency} · Batch #{al.batch_id}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {al.triggered_at ? new Date(al.triggered_at).toLocaleString() : 'Just now'}
                      </p>
                    </div>
                  </div>
                  <BellRing className="h-4 w-4 text-slate-400" />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}