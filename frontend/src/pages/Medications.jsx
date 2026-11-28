import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  GitFork,
  Pill,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../api';

const INITIAL_MED_FORM = {
  name: '',
  type: 'brand',
  dosage_unit: '',
  unit_cost: '',
  therapeutic_class: '',
  ingredient_name: '',
  strength: '',
  equivalence_score: '1.0',
};

const labelCls = 'mb-1 block text-xs font-medium text-slate-600';

export default function Medications() {
  const [meds, setMeds] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [medToArchive, setMedToArchive] = useState(null);
  const [medForm, setMedForm] = useState(INITIAL_MED_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkForm, setLinkForm] = useState({
    medication_id: '',
    ingredient_name: '',
    strength: '',
    equivalence_score: '1.0',
  });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [medsRes, ingRes] = await Promise.all([
        api.get('/medications'),
        api.get('/ingredients'),
      ]);
      setMeds(medsRes.data || []);
      setIngredients(ingRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to fetch medication catalog.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [medsRes, ingRes] = await Promise.all([
          api.get('/medications'),
          api.get('/ingredients'),
        ]);
        if (!cancelled) {
          setMeds(medsRes.data || []);
          setIngredients(ingRes.data || []);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to fetch medication catalog.'));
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

  const ensureIngredientAndLink = async (medId, ingredientName, strength, eqScore) => {
    const cleanName = ingredientName.trim();
    if (!cleanName) return;

    let ing = ingredients.find((i) => i.name.toLowerCase() === cleanName.toLowerCase());
    if (!ing) {
      const ingRes = await api.post('/ingredients', { name: cleanName });
      ing = ingRes.data;
    }
    await api.post(`/medications/${medId}/ingredients`, {
      ingredient_id: ing.id,
      strength: strength?.trim() || null,
      equivalence_score: Number(eqScore) || 1.0,
    });
  };

  const handleAddMedication = async (e) => {
    e.preventDefault();
    if (!medForm.name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name: medForm.name.trim(),
        type: medForm.type,
        dosage_unit: medForm.dosage_unit.trim() || null,
        unit_cost: medForm.unit_cost ? Number(medForm.unit_cost) : null,
        therapeutic_class: medForm.therapeutic_class.trim() || null,
      };
      const res = await api.post('/medications', payload);
      if (medForm.ingredient_name.trim()) {
        await ensureIngredientAndLink(
          res.data.id,
          medForm.ingredient_name,
          medForm.strength,
          medForm.equivalence_score,
        );
      }
      setBanner(`Added "${res.data.name}" to the medication catalog.`);
      setMedForm(INITIAL_MED_FORM);
      setShowAddModal(false);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create medication.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkIngredient = async (e) => {
    e.preventDefault();
    if (!linkForm.medication_id || !linkForm.ingredient_name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await ensureIngredientAndLink(
        Number(linkForm.medication_id),
        linkForm.ingredient_name,
        linkForm.strength,
        linkForm.equivalence_score,
      );
      setBanner(`Linked active ingredient "${linkForm.ingredient_name.trim()}" into substitute graph.`);
      setLinkForm({ medication_id: '', ingredient_name: '', strength: '', equivalence_score: '1.0' });
      setShowLinkModal(false);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not link ingredient (it may already be linked).'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSoftDelete = async (med) => {
    setError('');
    setArchiving(true);
    try {
      await api.delete(`/medications/${med.id}`);
      setBanner(`Archived "${med.name}" from active catalog.`);
      setMedToArchive(null);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to archive medication.'));
    } finally {
      setArchiving(false);
    }
  };

  const filteredMeds = meds.filter((m) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      (m.therapeutic_class || '').toLowerCase().includes(q) ||
      (m.dosage_unit || '').toLowerCase().includes(q);
    const matchesType = typeFilter === 'all' || m.type?.toLowerCase() === typeFilter;
    return matchesSearch && matchesType;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Medication Catalog
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Manage brand and generic formulations, pricing, and active ingredient links.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {meds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setLinkForm((prev) => ({ ...prev, medication_id: String(meds[0].id) }));
                setShowLinkModal(true);
              }}
              className="btn-secondary"
            >
              <GitFork className="h-4 w-4 text-slate-500" />
              Link Ingredient
            </button>
          )}
          <button type="button" onClick={() => setShowAddModal(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            Add Medication
          </button>
        </div>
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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medication, dosage, or class..."
            className="input-field pl-9"
          />
        </div>

        <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
          {['all', 'brand', 'generic'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded px-3 py-1 text-xs font-medium capitalize transition ${
                typeFilter === t
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="card-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Medication Name</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Dosage Unit</th>
                <th className="px-4 py-2.5">Unit Cost</th>
                <th className="px-4 py-2.5">Therapeutic Class</th>
                <th className="px-5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    Loading medication catalog...
                  </td>
                </tr>
              ) : filteredMeds.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <Pill className="h-7 w-7 text-slate-300" />
                      <p className="mt-2 text-sm font-medium text-slate-900">No medications found</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Add a drug formulation using the &ldquo;Add Medication&rdquo; button above.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredMeds.map((med) => (
                  <tr key={med.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{med.name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${
                          med.type === 'brand'
                            ? 'border-violet-200 bg-violet-50 text-violet-700'
                            : 'border-slate-200 bg-slate-100 text-slate-700'
                        }`}
                      >
                        {med.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{med.dosage_unit || '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {med.unit_cost != null ? `₹${Number(med.unit_cost).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {med.therapeutic_class || '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/substitutes?medId=${med.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-violet-700"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5 text-slate-400" />
                          Substitutes
                        </Link>
                        <button
                          type="button"
                          onClick={() => setMedToArchive(med)}
                          className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                          title="Archive medication"
                          aria-label={`Archive ${med.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Medication Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">Add New Medication</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddMedication} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Medication Name *</label>
                  <input
                    type="text"
                    required
                    value={medForm.name}
                    onChange={(e) => setMedForm({ ...medForm, name: e.target.value })}
                    placeholder="e.g., Crocin Advance"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className={labelCls}>Category</label>
                  <select
                    value={medForm.type}
                    onChange={(e) => setMedForm({ ...medForm, type: e.target.value })}
                    className="input-field"
                  >
                    <option value="brand">Brand</option>
                    <option value="generic">Generic</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelCls}>Dosage Unit</label>
                  <input
                    type="text"
                    value={medForm.dosage_unit}
                    onChange={(e) => setMedForm({ ...medForm, dosage_unit: e.target.value })}
                    placeholder="e.g., 500mg tablet"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className={labelCls}>Unit Cost (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={medForm.unit_cost}
                    onChange={(e) => setMedForm({ ...medForm, unit_cost: e.target.value })}
                    placeholder="25.00"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className={labelCls}>Therapeutic Class</label>
                  <input
                    type="text"
                    value={medForm.therapeutic_class}
                    onChange={(e) => setMedForm({ ...medForm, therapeutic_class: e.target.value })}
                    placeholder="e.g., Analgesic"
                    className="input-field"
                  />
                </div>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                <p className="mb-2.5 text-xs font-semibold text-slate-700">
                  Optional: Link Active Ingredient (Substitute Graph)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className={labelCls}>Active Ingredient</label>
                    <input
                      type="text"
                      value={medForm.ingredient_name}
                      onChange={(e) => setMedForm({ ...medForm, ingredient_name: e.target.value })}
                      placeholder="e.g., Paracetamol"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Strength</label>
                    <input
                      type="text"
                      value={medForm.strength}
                      onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })}
                      placeholder="500mg"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Equivalence</label>
                    <input
                      type="number"
                      min="0.1"
                      max="1.0"
                      step="0.05"
                      value={medForm.equivalence_score}
                      onChange={(e) => setMedForm({ ...medForm, equivalence_score: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setShowAddModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  {submitting ? 'Saving...' : 'Save Medication'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link Ingredient Modal */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">Link Active Ingredient</h3>
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleLinkIngredient} className="space-y-4 p-5">
              <div>
                <label className={labelCls}>Target Medication</label>
                <select
                  required
                  value={linkForm.medication_id}
                  onChange={(e) => setLinkForm({ ...linkForm, medication_id: e.target.value })}
                  className="input-field"
                >
                  {meds.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Active Ingredient *</label>
                  <input
                    type="text"
                    required
                    list="known-ingredients"
                    value={linkForm.ingredient_name}
                    onChange={(e) => setLinkForm({ ...linkForm, ingredient_name: e.target.value })}
                    placeholder="e.g., Paracetamol"
                    className="input-field"
                  />
                  <datalist id="known-ingredients">
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className={labelCls}>Equivalence</label>
                  <input
                    type="number"
                    min="0.1"
                    max="1.0"
                    step="0.05"
                    value={linkForm.equivalence_score}
                    onChange={(e) => setLinkForm({ ...linkForm, equivalence_score: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Strength</label>
                <input
                  type="text"
                  value={linkForm.strength}
                  onChange={(e) => setLinkForm({ ...linkForm, strength: e.target.value })}
                  placeholder="e.g., 500mg"
                  className="input-field"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setShowLinkModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  Link Ingredient
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Confirmation Modal */}
      {medToArchive && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => !archiving && setMedToArchive(null)}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="archive-medication-title"
            aria-describedby="archive-medication-description"
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-red-50 text-red-600">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <h3 id="archive-medication-title" className="text-sm font-semibold text-slate-900">
                  Archive medication?
                </h3>
                <p id="archive-medication-description" className="mt-1 text-sm text-slate-600">
                  <span className="font-medium text-slate-900">{medToArchive.name}</span> will be
                  removed from the active catalog.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMedToArchive(null)}
                disabled={archiving}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSoftDelete(medToArchive)}
                disabled={archiving}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {archiving ? 'Archiving…' : 'Archive'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}