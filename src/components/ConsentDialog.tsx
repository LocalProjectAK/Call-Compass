import React, { useEffect, useState } from 'react';
import { Cloud, Cpu, ShieldCheck, X } from 'lucide-react';
import type { ProcessingMode, SummaryDepth } from '../types';

interface ConsentDialogProps {
  isOpen: boolean;
  callTitle: string;
  mode: ProcessingMode;
  depth: SummaryDepth;
  actionLabel?: string;
  isOnline: boolean;
  hasLocalModelNote?: string;
  onSwitchMode: (mode: ProcessingMode) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConsentDialog: React.FC<ConsentDialogProps> = ({
  isOpen,
  callTitle,
  mode,
  depth,
  actionLabel = 'summarize this recording',
  isOnline,
  hasLocalModelNote,
  onSwitchMode,
  onCancel,
  onConfirm,
}) => {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setChecked(false);
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const isCloud = mode === 'cloud';
  const blockedOffline = isCloud && !isOnline;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-dialog-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-stone-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              {isCloud ? (
                <Cloud className="h-5 w-5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 id="consent-dialog-title" className="text-base font-semibold text-stone-900">
                Confirm AI Processing Consent
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Before CallCompass runs AI to {actionLabel}, please review how your recording data is handled.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close consent dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs">
          <p className="font-medium text-stone-900">{callTitle}</p>
          <p className="mt-0.5 text-stone-500">
            Detail level: <span className="capitalize text-stone-700">{depth}</span>
          </p>
        </div>

        {/* Engine choice right inside consent prompt */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onSwitchMode('local')}
            className={`rounded-lg border p-3 text-left transition-colors ${
              !isCloud
                ? 'border-teal-700 bg-teal-50/60'
                : 'border-stone-200 bg-white hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
              <Cpu
                className={`h-4 w-4 ${!isCloud ? 'text-teal-700' : 'text-stone-500'}`}
                aria-hidden="true"
              />
              <span>Local AI (On-Device)</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
              100% private. Runs on your device with zero bytes leaving it.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSwitchMode('cloud')}
            className={`rounded-lg border p-3 text-left transition-colors ${
              isCloud
                ? 'border-teal-700 bg-teal-50/60'
                : 'border-stone-200 bg-white hover:bg-stone-50'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
              <Cloud
                className={`h-4 w-4 ${isCloud ? 'text-teal-700' : 'text-stone-500'}`}
                aria-hidden="true"
              />
              <span>Cloud AI (Online)</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
              Richer synthesis over HTTPS. Uses online AI tokens; not stored remotely.
            </p>
          </button>
        </div>

        {/* Plain-language data handling summary */}
        <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs leading-relaxed text-stone-700">
          {isCloud ? (
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <strong>What is sent:</strong> The transcript text is sent securely to the server-side Cloud AI model to generate your summary.
              </li>
              <li>
                <strong>Retention:</strong> Requests run statelessly and your saved recording stays stored only on this device.
              </li>
              <li>
                <strong>Control:</strong> You can question, edit, or undo every generated point, or change consent defaults in Settings.
              </li>
            </ul>
          ) : (
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <strong>What stays local:</strong> Zero bytes of your recording or transcript leave this device.
              </li>
              <li>
                <strong>How it runs:</strong> Summarization runs privately in your browser using your downloaded on-device summary model{hasLocalModelNote ? ` (${hasLocalModelNote})` : ''}.
              </li>
              <li>
                <strong>Control:</strong> You can question and refine every section afterward with full undo support.
              </li>
            </ul>
          )}
        </div>

        {blockedOffline && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            You are currently offline. Switch to <strong>Local AI (On-Device)</strong> above to summarize privately right now.
          </p>
        )}

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs text-stone-700">
          <input
            type="checkbox"
            checked={checked}
            disabled={blockedOffline}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-stone-300 text-teal-700 accent-teal-700"
          />
          <span>
            I consent to {actionLabel} for <strong>{callTitle}</strong> using{' '}
            <strong>{isCloud ? 'Cloud AI (Online)' : 'Local AI (On-Device)'}</strong>.
          </span>
        </label>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!checked || blockedOffline}
            onClick={onConfirm}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            {isCloud ? 'Consent & Summarize Online' : 'Consent & Summarize Locally'}
          </button>
        </div>
      </div>
    </div>
  );
};
