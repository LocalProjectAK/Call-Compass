import React from 'react';
import {
  ArrowUpRight,
  Check,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import type { CallRecord, RecordingPresetId } from '../types';
import type { RelatedCallMatch } from '../utils/aiFeatures';
import { getPresetMeta, normalizeCallType } from '../utils/recordingPresets';

interface RecordingInsightsPanelProps {
  call: CallRecord;
  relatedCalls: RelatedCallMatch[];
  hasEmbeddings: boolean;
  isOnline: boolean;
  allowedSmartSearch: boolean;
  allowedDecisions: boolean;
  isScoring: boolean;
  isIndexing: boolean;
  onAnalyzeDecisions: () => void;
  onApplySuggestedType: (type: RecordingPresetId) => void;
  onApplySuggestedTag: (tag: string) => void;
  onIndexEmbeddings: () => void;
  onSelectCall: (callId: string) => void;
}

export const RecordingInsightsPanel: React.FC<RecordingInsightsPanelProps> = ({
  call,
  relatedCalls,
  hasEmbeddings,
  isOnline,
  allowedSmartSearch,
  allowedDecisions,
  isScoring,
  isIndexing,
  onAnalyzeDecisions,
  onApplySuggestedType,
  onApplySuggestedTag,
  onIndexEmbeddings,
  onSelectCall,
}) => {
  const decision = call.decisions;
  const currentType = normalizeCallType(call.callType);
  const existingTagsLower = new Set((call.tags || []).map((t) => t.trim().toLowerCase()));
  const unappliedTags = (decision?.suggestedTags || []).filter(
    (t) => !existingTagsLower.has(t.tag.toLowerCase())
  );
  const typeMismatch =
    decision &&
    decision.suggestedType !== currentType &&
    decision.suggestedTypeConfidence >= 0.55;

  return (
    <section className="rounded-xl border border-stone-200 bg-white px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-stone-900">
            Organize, Score &amp; Related
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onIndexEmbeddings}
            disabled={!isOnline || isIndexing || !allowedSmartSearch || Boolean(call.excludeFromLibraryAi)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            {isIndexing && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
            <span>{hasEmbeddings ? 'Refresh related' : 'Find related'}</span>
          </button>
          <button
            type="button"
            onClick={onAnalyzeDecisions}
            disabled={!isOnline || isScoring || !allowedDecisions || call.status !== 'ready'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:border-teal-300 hover:bg-teal-50/60 disabled:opacity-50"
          >
            {isScoring && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
            <span>{decision ? 'Re-score' : 'Analyze & organize'}</span>
          </button>
        </div>
      </div>

      {/* Rubric scores (unboxed inline typography) */}
      {decision ? (
        <div className="mt-3 space-y-2.5 border-t border-stone-100 pt-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
            <span>
              <strong className="font-semibold text-stone-800">Clarity:</strong>{' '}
              {decision.clarityLabel}{' '}
              <span className="font-mono tabular-nums text-stone-400">
                ({decision.clarityScore.toFixed(1)}/3)
              </span>
            </span>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span>
              <strong className="font-semibold text-stone-800">Actionability:</strong>{' '}
              {decision.actionabilityLabel}{' '}
              <span className="font-mono tabular-nums text-stone-400">
                ({decision.actionabilityScore.toFixed(1)}/3)
              </span>
            </span>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span>
              <strong className="font-semibold text-stone-800">Follow-up likely:</strong>{' '}
              <span className="font-mono tabular-nums">
                {Math.round(decision.followUpProbability * 100)}%
              </span>
            </span>
          </div>

          {/* One-click category & tag suggestions */}
          {(typeMismatch || unappliedTags.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-stone-500">Suggested:</span>
              {typeMismatch && (
                <button
                  type="button"
                  onClick={() => onApplySuggestedType(decision.suggestedType)}
                  className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50/70 px-2 py-0.5 font-medium text-teal-800 hover:bg-teal-100"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>
                    Type: {getPresetMeta(decision.suggestedType).shortLabel} (
                    {Math.round(decision.suggestedTypeConfidence * 100)}%)
                  </span>
                </button>
              )}
              {unappliedTags.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => onApplySuggestedTag(t.tag)}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 font-medium text-stone-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
                >
                  <span>+ #{t.tag}</span>
                  <span className="font-mono tabular-nums text-stone-400">
                    {Math.round(t.probability * 100)}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-stone-500">
          {isOnline
            ? 'Run Analyze & organize for calibrated clarity & actionability scores plus type and tag suggestions.'
            : 'Reconnect to run automatic quality scoring and smart folder suggestions.'}
        </p>
      )}

      {/* Related recordings from cached semantic embeddings */}
      {call.excludeFromLibraryAi ? (
        <p className="mt-3 border-t border-stone-100 pt-2.5 text-[11px] text-stone-500">
          Marked Private — excluded from Ask Your Library, Smart Search, and Related Recordings.
        </p>
      ) : relatedCalls.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-stone-100 pt-2.5 text-xs">
          <span className="font-medium text-stone-500">Related:</span>
          {relatedCalls.map(({ call: rel, similarity }) => (
            <button
              key={rel.id}
              type="button"
              onClick={() => onSelectCall(rel.id)}
              className="group inline-flex items-center gap-1 text-left font-medium text-stone-800 hover:text-teal-800"
            >
              <span className="max-w-[200px] truncate">{rel.title}</span>
              <span className="font-mono text-[11px] tabular-nums text-stone-400 group-hover:text-teal-700">
                {Math.round(similarity * 100)}%
              </span>
              <ArrowUpRight className="h-3 w-3 text-stone-400 group-hover:text-teal-700" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : hasEmbeddings ? (
        <p className="mt-3 border-t border-stone-100 pt-2.5 text-[11px] text-stone-400">
          No closely related recordings found yet.
        </p>
      ) : null}
    </section>
  );
};
