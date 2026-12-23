import React, { useState } from 'react';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import type { CallType, CoachingCard as CoachingCardType } from '../types';
import { formatTime } from '../utils/format';
import { copyTextToClipboard } from '../utils/organization';
import { getPresetMeta, isSalesCallType } from '../utils/recordingPresets';

interface CoachingCardProps {
  callTitle?: string;
  callType?: CallType;
  coaching: CoachingCardType;
  onSeek: (sec: number) => void;
  onOpenSummarize?: () => void;
  onCopied?: (message: string) => void;
}

export const CoachingCard: React.FC<CoachingCardProps> = ({
  callTitle,
  callType,
  coaching,
  onSeek,
  onOpenSummarize,
  onCopied,
}) => {
  const [copied, setCopied] = useState(false);
  const salesMode = isSalesCallType(callType);
  const preset = getPresetMeta(callType);

  const handleCopyHighlights = async () => {
    const lines: string[] = [];
    if (callTitle) lines.push(`${callTitle} — ${salesMode ? 'Coaching Recap' : preset.highlightsTitle}`);
    if (coaching.summary) lines.push('', coaching.summary);

    const wins = coaching.wins.slice(0, 3);
    if (wins.length > 0) {
      lines.push('', salesMode ? 'Wins:' : 'Key Highlights:');
      wins.forEach((w, idx) => {
        lines.push(`${idx + 1}. ${w.title}: ${w.explanation}`);
        if (w.suggestedAction) lines.push(`   - ${w.suggestedAction}`);
      });
    }

    if (salesMode && coaching.opportunities.length > 0) {
      lines.push('', 'Opportunities:');
      coaching.opportunities.slice(0, 3).forEach((o, idx) => {
        lines.push(`${idx + 1}. ${o.title}: ${o.explanation}`);
        if (o.suggestedAction) lines.push(`   - Try next time: ${o.suggestedAction}`);
      });
    }

    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      setCopied(true);
      onCopied?.('Copied highlights to clipboard.');
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  // Everyday recordings show a concise, non-overlapping Quick Highlights strip
  // so they never compete with the full Summarize tab or force sales coaching jargon.
  if (!salesMode) {
    const items = coaching.wins.slice(0, 3);
    return (
      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <div className="flex flex-col gap-2.5 border-b border-stone-100 pb-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-stone-900">
              {preset.highlightsTitle}
            </h2>
            {coaching.summary && (
              <p className="mt-1 max-w-3xl text-xs leading-relaxed text-stone-600">
                {coaching.summary}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCopyHighlights}
              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <span className="text-teal-800">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
            {onOpenSummarize && (
              <button
                type="button"
                onClick={onOpenSummarize}
                className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline whitespace-nowrap"
              >
                Open full summary →
              </button>
            )}
          </div>
        </div>

        {items.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3">
            {items.map((item, idx) => (
              <article key={item.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-semibold text-stone-900">
                    {idx + 1}. {item.title}
                  </h3>
                  {item.timestamps?.[0] !== undefined && (
                    <button
                      type="button"
                      onClick={() => onSeek(item.timestamps[0])}
                      className="inline-flex items-center gap-0.5 font-mono text-[11px] font-medium text-teal-700 hover:underline tabular-nums shrink-0"
                    >
                      <span>{formatTime(item.timestamps[0])}</span>
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-stone-600">{item.explanation}</p>
                {item.suggestedAction && (
                  <p className="text-[11px] leading-relaxed text-stone-500">
                    {item.suggestedAction}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    );
  }

  // Sales & Discovery recordings keep the concise 3-Wins / 3-Opportunities coaching recap
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <div className="flex flex-col gap-2.5 border-b border-stone-100 pb-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1 max-w-3xl">
          <h2 className="text-sm font-semibold text-stone-900">
            Sales &amp; Discovery Coaching Recap
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-stone-600">
            {coaching.summary || 'Balanced recap of what worked well and what to sharpen next.'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopyHighlights}
            className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                <span className="text-teal-800">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
          {onOpenSummarize && (
            <button
              type="button"
              onClick={onOpenSummarize}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline whitespace-nowrap"
            >
              Open full summary →
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold text-teal-900">3 Wins on this call</h3>
          <div className="mt-2.5 divide-y divide-stone-100">
            {coaching.wins.slice(0, 3).map((win, idx) => (
              <article key={win.id} className="py-3 first:pt-1 last:pb-0">
                <h4 className="text-xs font-semibold text-stone-900">
                  {idx + 1}. {win.title}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">{win.explanation}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-700">
                  <span className="font-medium text-teal-800">Keep doing: </span>
                  {win.suggestedAction}
                </p>
                {win.timestamps && win.timestamps.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-stone-400">Jump to:</span>
                    {win.timestamps.map((ts, tIdx) => (
                      <button
                        key={`${win.id}-ts-${tIdx}`}
                        type="button"
                        onClick={() => onSeek(ts)}
                        className="inline-flex items-center gap-0.5 font-mono font-medium text-teal-700 hover:underline tabular-nums"
                      >
                        <span>{formatTime(ts)}</span>
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>

        <div className="border-t border-stone-100 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <h3 className="text-xs font-semibold text-stone-800">3 Opportunities to sharpen</h3>
          <div className="mt-2.5 divide-y divide-stone-100">
            {coaching.opportunities.slice(0, 3).map((opp, idx) => (
              <article key={opp.id} className="py-3 first:pt-1 last:pb-0">
                <h4 className="text-xs font-semibold text-stone-900">
                  {idx + 1}. {opp.title}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">{opp.explanation}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-700">
                  <span className="font-medium text-amber-800">Try next time: </span>
                  {opp.suggestedAction}
                </p>
                {opp.timestamps && opp.timestamps.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="text-stone-400">Jump to:</span>
                    {opp.timestamps.map((ts, tIdx) => (
                      <button
                        key={`${opp.id}-ts-${tIdx}`}
                        type="button"
                        onClick={() => onSeek(ts)}
                        className="inline-flex items-center gap-0.5 font-mono font-medium text-teal-700 hover:underline tabular-nums"
                      >
                        <span>{formatTime(ts)}</span>
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
