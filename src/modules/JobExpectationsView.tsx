import React, { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { JobExpectations, WorkMode } from '../types';

interface JobExpectationsViewProps {
  expectations: JobExpectations;
  onUpdateExpectations: (next: JobExpectations) => void;
  onResetExpectations: () => void;
  onNextStep: () => void;
}

const WORK_MODES: WorkMode[] = ['Onsite', 'Hybrid', 'Remote'];

export function JobExpectationsView({
  expectations,
  onUpdateExpectations,
  onResetExpectations,
  onNextStep,
}: JobExpectationsViewProps) {
  const [primaryInput, setPrimaryInput] = useState(
    expectations.primaryTitles.join(', ')
  );
  const [relatedInput, setRelatedInput] = useState(
    expectations.relatedTitles.join(', ')
  );
  const [locationsInput, setLocationsInput] = useState(
    expectations.preferredLocations.join(', ')
  );
  const [workModes, setWorkModes] = useState<WorkMode[]>(
    expectations.workModes
  );
  const [targetMinYears, setTargetMinYears] = useState(
    expectations.targetMinYears
  );
  const [targetMaxYears, setTargetMaxYears] = useState(
    expectations.targetMaxYears
  );
  const [currentCtcLpa, setCurrentCtcLpa] = useState(
    expectations.currentCtcLpa
  );
  const [expectedCtcLpa, setExpectedCtcLpa] = useState(
    expectations.expectedCtcLpa
  );
  const [preferredMinLpa, setPreferredMinLpa] = useState(
    expectations.preferredMinLpa
  );
  const [preferredMaxLpa, setPreferredMaxLpa] = useState(
    expectations.preferredMaxLpa
  );
  const [includeUndisclosedSalary, setIncludeUndisclosedSalary] = useState(
    expectations.includeUndisclosedSalary
  );
  const [notes, setNotes] = useState(expectations.notes);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const toggleMode = (mode: WorkMode) => {
    setWorkModes((prev) => {
      if (prev.includes(mode)) {
        return prev.length > 1 ? prev.filter((m) => m !== mode) : prev;
      }
      return [...prev, mode];
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrimary = primaryInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const parsedRelated = relatedInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const parsedLocations = locationsInput
      .split(',')
      .map((l) => l.trim())
      .filter(Boolean);

    if (parsedPrimary.length === 0) {
      setError('Specify at least one primary job title.');
      return;
    }
    if (parsedLocations.length === 0) {
      setError('Specify at least one preferred location.');
      return;
    }
    if (targetMinYears < 0 || targetMaxYears < targetMinYears) {
      setError('Experience range min must be less than or equal to max.');
      return;
    }
    if (preferredMaxLpa < preferredMinLpa) {
      setError('Preferred LPA maximum must be greater than or equal to minimum.');
      return;
    }

    setError('');
    onUpdateExpectations({
      ...expectations,
      primaryTitles: parsedPrimary,
      relatedTitles: parsedRelated,
      preferredLocations: parsedLocations,
      workModes,
      targetMinYears,
      targetMaxYears,
      currentCtcLpa,
      expectedCtcLpa,
      preferredMinLpa,
      preferredMaxLpa,
      includeUndisclosedSalary,
      notes: notes.trim(),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">
              Job Expectations &amp; India CTC Rules
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Editable preferences stored in your browser and sent with every AI
              Job Hunt run.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetExpectations}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-transparent px-3 py-2 text-xs text-slate-400 hover:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Defaults
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap"
            >
              {saved ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Saved
                </>
              ) : (
                'Save Preferences'
              )}
            </button>
            <button
              type="button"
              onClick={onNextStep}
              className="rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 whitespace-nowrap"
            >
              Next: Job Sources
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Primary Target Titles (comma-separated) *
          </label>
          <input
            type="text"
            value={primaryInput}
            onChange={(e) => setPrimaryInput(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Related Titles Considered When Genuinely Relevant
          </label>
          <input
            type="text"
            value={relatedInput}
            onChange={(e) => setRelatedInput(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {/* Compensation Block (INR LPA) */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Current CTC (₹ LPA)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={currentCtcLpa}
              onChange={(e) => setCurrentCtcLpa(Number(e.target.value))}
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Expected CTC (₹ LPA)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={expectedCtcLpa}
              onChange={(e) => setExpectedCtcLpa(Number(e.target.value))}
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Preferred Band Min (LPA)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={preferredMinLpa}
              onChange={(e) => setPreferredMinLpa(Number(e.target.value))}
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Preferred Band Max (LPA)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={preferredMaxLpa}
              onChange={(e) => setPreferredMaxLpa(Number(e.target.value))}
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Experience + Locations + Work Mode */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Target Experience Range (Years)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={targetMinYears}
                onChange={(e) => setTargetMinYears(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
              <span className="text-xs text-slate-500">to</span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={targetMaxYears}
                onChange={(e) => setTargetMaxYears(Number(e.target.value))}
                className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Preferred India Locations (priority order, comma-separated) *
            </label>
            <input
              type="text"
              value={locationsInput}
              onChange={(e) => setLocationsInput(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-lg border border-slate-800 bg-[#0B1120] p-4 sm:flex-row sm:items-center">
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Work Modes ({expectations.employmentType} ·{' '}
              {expectations.availability})
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {WORK_MODES.map((mode) => {
                const active = workModes.includes(mode);
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => toggleMode(mode)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                        : 'border-slate-700 bg-[#090D16] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeUndisclosedSalary}
              onChange={(e) => setIncludeUndisclosedSalary(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-[#090D16] text-blue-600 focus:ring-0"
            />
            <span>
              Include jobs with undisclosed salary when technical match is strong
            </span>
          </label>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Filtering &amp; Compensation Notes
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </section>
    </form>
  );
}
