import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  CheckCircle2,
  GitMerge,
  Search,
  Tag,
  XCircle,
} from 'lucide-react';
import api, { getErrorMessage } from '../api';

export default function SubstituteFinder() {
  const [searchParams] = useSearchParams();
  const [meds, setMeds] = useState([]);
  const [batches, setBatches] = useState([]);
  const [selectedMedId, setSelectedMedId] = useState('');
  const [queryFilter, setQueryFilter] = useState('');
  const [substitutes, setSubstitutes] = useState(null);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const runSubstituteSearch = async (medId) => {
    if (!medId) return;
    setSearching(true);
    setError('');
    try {
      const res = await api.get(`/substitutes/${medId}`);
      setSubstitutes(res.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Substitute graph lookup failed.'));
      setSubstitutes([]);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        const [medsRes, batchesRes] = await Promise.all([
          api.get('/medications'),
          api.get('/batches', { params: { status: 'active' } }),
        ]);
        const medList = medsRes.data || [];
        setMeds(medList);
        setBatches(batchesRes.data || []);

        const paramId = searchParams.get('medId');
        const initialId =
          paramId && medList.some((m) => String(m.id) === paramId)
            ? paramId
            : medList[0]
              ? String(medList[0].id)
              : '';
        setSelectedMedId(initialId);
        if (initialId) {
          await runSubstituteSearch(initialId);
        }
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load medications for substitute finder.'));
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [searchParams]);

  const stockByMed = batches.reduce((acc, b) => {
    acc[b.medication_id] = (acc[b.medication_id] || 0) + (b.quantity || 0);
    return acc;
  }, {});

  const visibleMeds = meds.filter(
    (m) => !queryFilter.trim() || m.name.toLowerCase().includes(queryFilter.trim().toLowerCase()),
  );

  const selectedMed = meds.find((m) => String(m.id) === String(selectedMedId));
  const selectedStock = selectedMed ? stockByMed[selectedMed.id] || 0 : 0;

  const handleSelectAndSearch = (medId) => {
    setSelectedMedId(String(medId));
    runSubstituteSearch(medId);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">
          Generic Substitute Finder
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          2-hop bipartite graph traversal to rank in-stock bio-equivalent alternatives.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="card-surface p-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Filter Catalog
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={queryFilter}
                onChange={(e) => setQueryFilter(e.target.value)}
                placeholder="Type brand name (e.g., Crocin)..."
                className="input-field pl-9"
              />
            </div>
          </div>

          <div className="lg:col-span-5">
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Target Medication
            </label>
            <select
              value={selectedMedId}
              onChange={(e) => handleSelectAndSearch(e.target.value)}
              className="input-field"
              disabled={loading || visibleMeds.length === 0}
            >
              {visibleMeds.length === 0 ? (
                <option value="">No matching medications</option>
              ) : (
                visibleMeds.map((m) => {
                  const qty = stockByMed[m.id] || 0;
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.type}) — {qty === 0 ? 'Out of stock' : `${qty} units`}
                    </option>
                  );
                })
              )}
            </select>
          </div>

          <div className="lg:col-span-3">
            <button
              type="button"
              onClick={() => runSubstituteSearch(selectedMedId)}
              disabled={!selectedMedId || searching}
              className="btn-primary w-full"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {searching ? 'Searching...' : 'Find Substitutes'}
            </button>
          </div>
        </div>

        {selectedMed && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-semibold text-slate-900">{selectedMed.name}</span>
              <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium capitalize text-slate-600">
                {selectedMed.type}
              </span>
              {selectedMed.dosage_unit && (
                <span className="text-xs text-slate-500">{selectedMed.dosage_unit}</span>
              )}
              {selectedMed.unit_cost != null && (
                <span className="font-mono text-xs font-medium text-slate-700">
                  ₹{Number(selectedMed.unit_cost).toFixed(2)} / unit
                </span>
              )}
            </div>

            {selectedStock === 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
                <XCircle className="h-3.5 w-3.5" /> Out of stock
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> {selectedStock} units in stock
              </span>
            )}
          </div>
        )}
      </div>

      {substitutes !== null && selectedMed && (
        <div className="space-y-4">
          {substitutes.length === 0 ? (
            <div className="card-surface p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                No in-stock bio-equivalent substitutes found
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Verify that <strong>{selectedMed.name}</strong> and candidate generics share an
                active ingredient on the Medications page, and that candidates have active batches.
              </p>
            </div>
          ) : (
            <>
              <div className="card-surface flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-500">2-Hop Path:</span>
                  <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-800">
                    {selectedMed.name}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-0.5 font-medium text-violet-700">
                    <GitMerge className="h-3 w-3" /> {substitutes[0].shared_ingredient}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                    {substitutes[0].name} (Top Match)
                  </span>
                </div>

                <Link to="/batches" className="btn-teal py-1.5 text-xs">
                  <Boxes className="h-3.5 w-3.5" /> Dispense Substitute
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {substitutes.map((sub, idx) => {
                  const scorePct = Math.round((sub.equivalence_score || 0) * 100);
                  const savings =
                    selectedMed.unit_cost && sub.unit_cost
                      ? Number(selectedMed.unit_cost) - Number(sub.unit_cost)
                      : 0;

                  const scoreBadge =
                    scorePct >= 90
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : scorePct >= 75
                        ? 'border-violet-200 bg-violet-50 text-violet-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800';

                  return (
                    <div
                      key={sub.medication_id}
                      className={`card-surface p-5 ${idx === 0 ? 'border-violet-300' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-400">
                              #{idx + 1}
                            </span>
                            <h4 className="text-base font-semibold text-slate-900">{sub.name}</h4>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
                              <GitMerge className="h-3 w-3 text-slate-400" />
                              {sub.shared_ingredient}
                            </span>
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {sub.total_quantity} units ({sub.available_batches}{' '}
                              {sub.available_batches === 1 ? 'batch' : 'batches'})
                            </span>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${scoreBadge}`}
                        >
                          {scorePct}%
                        </span>
                      </div>

                      <div className="mt-4">
                        <div className="mb-1 flex justify-between text-xs text-slate-500">
                          <span>Bio-Equivalence</span>
                          <span className="font-mono font-medium text-slate-700">
                            {Number(sub.equivalence_score).toFixed(3)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-violet-600"
                            style={{ width: `${scorePct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                          <Tag className="h-3.5 w-3.5 text-slate-400" />
                          <span className="font-mono">
                            {sub.unit_cost > 0 ? `₹${Number(sub.unit_cost).toFixed(2)}` : 'N/A'}
                          </span>
                          <span className="text-xs font-normal text-slate-500">/ unit</span>
                        </div>

                        {savings > 0 && (
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            Saves ₹{savings.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}