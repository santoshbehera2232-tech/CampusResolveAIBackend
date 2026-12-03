import React, { useState } from 'react';
import { Columns2, ImageOff, SlidersHorizontal } from 'lucide-react';

/**
 * Reusable Before & After Comparison component supporting both Side-by-Side
 * and Interactive Slider views. Never fakes completion evidence: displays
 * "Resolution image pending." when no real completion photo exists.
 */
export function BeforeAfterComparison({
  beforeUrl,
  afterUrl,
  resolutionDate,
  resolutionDescription,
  departmentName,
  verification,
  suggestedOutcomeNote
}) {
  const [mode, setMode] = useState('slider');
  const [splitPct, setSplitPct] = useState(50);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Before &amp; After Evidence Comparison</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Side-by-side and interactive comparison between original issue photo and real completion evidence.
          </p>
        </div>
        {beforeUrl && afterUrl && (
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('slider')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                mode === 'slider' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Slider
            </button>
            <button
              type="button"
              onClick={() => setMode('side-by-side')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                mode === 'side-by-side' ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" /> Side-by-Side
            </button>
          </div>
        )}
      </div>

      {beforeUrl && afterUrl && mode === 'slider' ? (
        <div className="space-y-2">
          <div className="relative w-full h-72 sm:h-80 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 select-none">
            <img
              src={afterUrl}
              alt="After repair completion"
              className="absolute inset-0 w-full h-full object-contain"
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            >
              <img
                src={beforeUrl}
                alt="Before complaint photo"
                className="w-full h-full object-contain bg-slate-950"
              />
            </div>
            <div
              className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
              style={{ left: `${splitPct}%` }}
            >
              <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white text-slate-900 text-xs font-bold flex items-center justify-center shadow-md">
                ↔
              </span>
            </div>
            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-slate-900/80 text-white text-[11px] font-semibold">
              Before (Reported)
            </span>
            <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-emerald-700/90 text-white text-[11px] font-semibold">
              After (Completed)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={splitPct}
            onChange={(e) => setSplitPct(Number(e.target.value))}
            aria-label="Before and after image comparison slider"
            className="w-full accent-brand-600 cursor-ew-resize"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Before (Student Photo)</p>
            {beforeUrl ? (
              <img src={beforeUrl} alt="Original complaint evidence" className="w-full h-56 object-contain rounded-lg bg-white dark:bg-slate-900" />
            ) : (
              <div className="h-56 flex flex-col items-center justify-center text-xs text-slate-400 gap-2">
                <ImageOff className="w-6 h-6" />
                <span>No original photograph uploaded.</span>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2">
              After (Authorized Maintenance Completion Photo)
            </p>
            {afterUrl ? (
              <img src={afterUrl} alt="Actual resolution evidence" className="w-full h-56 object-contain rounded-lg bg-white dark:bg-slate-900" />
            ) : (
              <div className="h-56 flex flex-col items-center justify-center text-xs text-slate-500 dark:text-slate-400 gap-2 text-center px-4">
                <ImageOff className="w-6 h-6 text-slate-400" />
                <span className="font-semibold">Resolution image pending.</span>
                <span className="text-[11px] text-slate-400">
                  Only real completion photographs uploaded by authorized maintenance staff or admins appear here.
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {(departmentName || resolutionDate || resolutionDescription) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
          <div>
            <p className="text-slate-400 uppercase font-semibold text-[10px]">Department Responsible</p>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{departmentName || 'Pending Assignment'}</p>
          </div>
          <div>
            <p className="text-slate-400 uppercase font-semibold text-[10px]">Resolution / Evidence Date</p>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {resolutionDate ? new Date(resolutionDate).toLocaleString() : 'Pending'}
            </p>
          </div>
          <div>
            <p className="text-slate-400 uppercase font-semibold text-[10px]">Resolution Description</p>
            <p className="text-slate-700 dark:text-slate-200 mt-0.5">{resolutionDescription || 'Pending final completion summary'}</p>
          </div>
        </div>
      )}

      {verification && (
        <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-xs space-y-1">
          <p className="font-bold text-indigo-800 dark:text-indigo-200">
            Gemini Visual Verification Suggestion: {verification.outcome}
          </p>
          <p className="text-indigo-900/90 dark:text-indigo-100/90">{verification.summary}</p>
          <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
            AI verification assists administrator review and does not independently declare a repair complete.
          </p>
        </div>
      )}

      {!afterUrl && suggestedOutcomeNote && (
        <div className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
          {suggestedOutcomeNote}
        </div>
      )}
    </div>
  );
}
