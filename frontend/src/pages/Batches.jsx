import { useEffect, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  PackagePlus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../api';

function getDaysUntil(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${dateStr}T00:00:00`);
  return Math.round((exp - today) / 86400000);
}

function getDefaultExpiry() {
  const d = new Date();
  d.setDate(d.getDate() + 90);
  return d.toISOString().split('T')[0];
}

const labelCls = 'mb-1 block text-xs font-medium text-slate-600';

export default function Batches() {
  const [meds, setMeds] = useState([]);
  const [batches, setBatches] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const [batchForm, setBatchForm] = useState({
    medication_id: '',
    lot_number: '',
    quantity: '100',
    expiry_date: getDefaultExpiry(),
    shelf_location: '',
    storage_condition: 'Room temp',
  });
  const [addingBatch, setAddingBatch] = useState(false);

  const [dispenseForm, setDispenseForm] = useState({
    medication_id: '',
    quantity: '10',
  });
  const [dispensing, setDispensing] = useState(false);
  const [fefoReceipt, setFefoReceipt] = useState(null);

  const applyLoaded = (medList, batchList) => {
    setMeds(medList);
    setBatches(batchList);
    if (medList.length > 0) {
      setBatchForm((prev) => ({
        ...prev,
        medication_id: prev.medication_id || String(medList[0].id),
      }));
      setDispenseForm((prev) => ({
        ...prev,
        medication_id: prev.medication_id || String(medList[0].id),
      }));
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [medsRes, batchesRes] = await Promise.all([
        api.get('/medications'),
        api.get('/batches'),
      ]);
      applyLoaded(medsRes.data || [], batchesRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load stock batches.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [medsRes, batchesRes] = await Promise.all([
          api.get('/medications'),
          api.get('/batches'),
        ]);
        if (!cancelled) {
          applyLoaded(medsRes.data || [], batchesRes.data || []);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load stock batches.'));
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

  const medLookup = Object.fromEntries(meds.map((m) => [m.id, m.name]));

  const handleAddBatch = async (e) => {
    e.preventDefault();
    if (!batchForm.medication_id || !batchForm.lot_number.trim()) return;
    setAddingBatch(true);
    setError('');
    try {
      const res = await api.post('/batches', {
        medication_id: Number(batchForm.medication_id),
        lot_number: batchForm.lot_number.trim(),
        quantity: Number(batchForm.quantity),
        expiry_date: batchForm.expiry_date,
        shelf_location: batchForm.shelf_location.trim() || null,
        storage_condition: batchForm.storage_condition,
      });
      setBanner(`Added batch ${res.data.lot_number} (${res.data.quantity} units) to inventory.`);
      setBatchForm((prev) => ({
        ...prev,
        lot_number: '',
        quantity: '100',
        shelf_location: '',
      }));
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create batch.'));
    } finally {
      setAddingBatch(false);
    }
  };

  const handleDispense = async (e) => {
    e.preventDefault();
    if (!dispenseForm.medication_id) return;
    setDispensing(true);
    setError('');
    setFefoReceipt(null);
    try {
      const res = await api.post(`/batches/${dispenseForm.medication_id}/dispense`, {
        quantity: Number(dispenseForm.quantity),
      });
      setFefoReceipt({
        medName: medLookup[res.data.medication_id] || `Medication #${res.data.medication_id}`,
        lotNumber: res.data.lot_number,
        dispensedQty: Number(dispenseForm.quantity),
        remainingQty: res.data.quantity,
        expiryDate: res.data.expiry_date,
        shelfLocation: res.data.shelf_location,
      });
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'FEFO dispense failed.'));
    } finally {
      setDispensing(false);
    }
  };

  const handleDeleteBatch = async (batch) => {
    setError('');
    try {
      await api.delete(`/batches/${batch.id}`);
      setBanner(`Purged batch ${batch.lot_number}.`);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete batch.'));
    }
  };

  const filteredBatches = batches.filter(
    (b) => statusFilter === 'all' || b.status === statusFilter,
  );

  const statusStyles = {
    active: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    consumed: 'border-slate-200 bg-slate-100 text-slate-600',
    quarantined: 'border-red-200 bg-red-50 text-red-700',
    disposed: 'border-amber-200 bg-amber-50 text-amber-800',
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">
          Stock Batches &amp; FEFO Dispensing
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Ingest incoming lots into the Min-Heap tracker and dispense earliest-expiring stock first.
        </p>
      </div>

      {banner && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {banner}
          </span>
          <button type="button" onClick={() => setBanner('')} className="text-emerald-700 hover:text-emerald-900">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card-surface">
          <div className="flex items-center gap-2.5 border-b border-slate-200 px-5 py-3.5">
            <PackagePlus className="h-4 w-4 text-violet-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Add New Stock Batch</h3>
              <p className="text-xs text-slate-500">Pushes lot onto the Min-Heap expiry tracker</p>
            </div>
          </div>

          <form onSubmit={handleAddBatch} className="space-y-4 p-5">
            {meds.length === 0 ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
                Register at least one medication on the Medications page before adding batches.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Medication *</label>
                    <select
                      required
                      value={batchForm.medication_id}
                      onChange={(e) => setBatchForm({ ...batchForm, medication_id: e.target.value })}
                      className="input-field"
                    >
                      {meds.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.type})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>LOT Number *</label>
                    <input
                      type="text"
                      required
                      value={batchForm.lot_number}
                      onChange={(e) => setBatchForm({ ...batchForm, lot_number: e.target.value })}
                      placeholder="e.g., LOT-2026-041"
                      className="input-field font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className={labelCls}>Quantity</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={batchForm.quantity}
                      onChange={(e) => setBatchForm({ ...batchForm, quantity: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Expiry Date</label>
                    <input
                      type="date"
                      required
                      value={batchForm.expiry_date}
                      onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Storage</label>
                    <select
                      value={batchForm.storage_condition}
                      onChange={(e) => setBatchForm({ ...batchForm, storage_condition: e.target.value })}
                      className="input-field"
                    >
                      <option value="Room temp">Room temp</option>
                      <option value="Refrigerated">Refrigerated</option>
                      <option value="Frozen">Frozen</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label className={labelCls}>Shelf Location</label>
                    <input
                      type="text"
                      value={batchForm.shelf_location}
                      onChange={(e) => setBatchForm({ ...batchForm, shelf_location: e.target.value })}
                      placeholder="e.g., Aisle B-3"
                      className="input-field"
                    />
                  </div>
                  <button type="submit" disabled={addingBatch} className="btn-primary">
                    <PackagePlus className="h-4 w-4" />
                    {addingBatch ? 'Adding...' : 'Add Batch'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>

        <div className="card-surface flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 border-b border-slate-200 px-5 py-3.5">
              <Send className="h-4 w-4 text-slate-600" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Dispense Stock (FEFO)</h3>
                <p className="text-xs text-slate-500">
                  Automatically deducts from the soonest-expiring active lot
                </p>
              </div>
            </div>

            <form onSubmit={handleDispense} className="space-y-4 p-5">
              {meds.length === 0 ? (
                <p className="rounded-md border border-dashed border-slate-200 p-4 text-sm text-slate-500">
                  No medications available to dispense.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className={labelCls}>Medication to Dispense</label>
                      <select
                        required
                        value={dispenseForm.medication_id}
                        onChange={(e) => setDispenseForm({ ...dispenseForm, medication_id: e.target.value })}
                        className="input-field"
                      >
                        {meds.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.type})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Units</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={dispenseForm.quantity}
                        onChange={(e) => setDispenseForm({ ...dispenseForm, quantity: e.target.value })}
                        className="input-field"
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={dispensing} className="btn-teal w-full">
                    <Send className="h-4 w-4" />
                    {dispensing ? 'Dispensing...' : 'Dispense Earliest-Expiring Lot (FEFO)'}
                  </button>
                </>
              )}

              {fefoReceipt && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    FEFO Dispatch Confirmed
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                    Pulled <strong>{fefoReceipt.dispensedQty} units</strong> of{' '}
                    <strong>{fefoReceipt.medName}</strong> from lot{' '}
                    <span className="rounded border border-emerald-200 bg-white px-1.5 py-0.5 font-mono font-semibold">
                      {fefoReceipt.lotNumber}
                    </span>{' '}
                    {fefoReceipt.shelfLocation ? `(Shelf ${fefoReceipt.shelfLocation}) ` : ''}
                    expiring <strong>{fefoReceipt.expiryDate}</strong>. Remaining:{' '}
                    <strong>{fefoReceipt.remainingQty}</strong>.
                  </p>
                </div>
              )}
            </form>
          </div>
        </div>
      </div>

      <div className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-900">Inventory Stock Batches</h3>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              {filteredBatches.length}
            </span>
          </div>

          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
            {['all', 'active', 'consumed', 'quarantined', 'disposed'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition ${
                  statusFilter === s
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Medication</th>
                <th className="px-4 py-2.5">LOT Number</th>
                <th className="px-4 py-2.5">Quantity</th>
                <th className="px-4 py-2.5">Expiry Date</th>
                <th className="px-4 py-2.5">Shelf</th>
                <th className="px-4 py-2.5">Storage</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                    Loading stock batches...
                  </td>
                </tr>
              ) : filteredBatches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-500">
                    No batches found for this status filter.
                  </td>
                </tr>
              ) : (
                filteredBatches.map((batch) => {
                  const daysLeft = getDaysUntil(batch.expiry_date);
                  const isActive = batch.status === 'active';
                  const expiryBadge =
                    isActive && daysLeft < 7
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : isActive && daysLeft < 30
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700';

                  return (
                    <tr key={batch.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {medLookup[batch.medication_id] || `Medication #${batch.medication_id}`}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {batch.lot_number}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{batch.quantity}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-700">{batch.expiry_date}</span>
                          {isActive && (
                            <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${expiryBadge}`}>
                              {daysLeft < 0 ? 'Expired' : `${daysLeft}d`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{batch.shelf_location || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{batch.storage_condition || '—'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${
                            statusStyles[batch.status] || statusStyles.active
                          }`}
                        >
                          {batch.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteBatch(batch)}
                          className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                          title="Purge batch"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}