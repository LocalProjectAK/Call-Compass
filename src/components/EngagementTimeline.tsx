import React, { useEffect, useMemo, useState } from 'react';
import type {
  CallType,
  EngagementEvent,
  EngagementEventType,
  Speaker,
  TranscriptSegment,
} from '../types';
import { computeTalkRatios, formatTime } from '../utils/format';
import { getEventMeta, getPresetMeta } from '../utils/recordingPresets';

interface EngagementTimelineProps {
  callType?: CallType;
  speakers: Speaker[];
  segments: TranscriptSegment[];
  events: EngagementEvent[];
  durationSec: number;
  currentTimeSec: number;
  onSeek: (sec: number) => void;
}

const SPEAKER_BAR_COLORS = ['bg-teal-700', 'bg-stone-500', 'bg-sky-700', 'bg-amber-700'];

export const EngagementTimeline: React.FC<EngagementTimelineProps> = ({
  callType,
  speakers,
  segments,
  events,
  durationSec,
  currentTimeSec,
  onSeek,
}) => {
  const [filterType, setFilterType] = useState<'all' | EngagementEventType>('all');
  const [hoverSec, setHoverSec] = useState<number | null>(null);
  const safeDuration = Math.max(1, durationSec);
  const preset = getPresetMeta(callType);

  useEffect(() => {
    setFilterType('all');
  }, [callType, events.length]);

  const talkRatios = useMemo(
    () => computeTalkRatios(speakers, segments),
    [speakers, segments]
  );

  const speakerColorMap = useMemo(() => {
    const map = new Map<string, string>();
    speakers.forEach((sp, i) => {
      map.set(sp.id, SPEAKER_BAR_COLORS[i % SPEAKER_BAR_COLORS.length]);
    });
    return map;
  }, [speakers]);

  const filteredEvents = useMemo(() => {
    if (filterType === 'all') return events;
    return events.filter((e) => e.type === filterType);
  }, [events, filterType]);

  const presentTypes = useMemo(() => {
    const set = new Set<EngagementEventType>();
    events.forEach((e) => set.add(e.type));
    return Array.from(set);
  }, [events]);

  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / safeDuration) * 100));
  const hoverPct =
    hoverSec !== null ? Math.max(0, Math.min(100, (hoverSec / safeDuration) * 100)) : null;

  const getPointerSec = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    onSeek(getPointerSec(e));
  };

  const handleTrackMove = (e: React.MouseEvent<HTMLDivElement>) => {
    setHoverSec(getPointerSec(e));
  };

  const handleTrackLeave = () => {
    setHoverSec(null);
  };

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">{preset.timelineTitle}</h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Click any speaker lane or marker to jump playback to that moment.
          </p>
        </div>

        {/* Talk balance as unboxed text metadata */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
          {talkRatios.map((entry, i) => (
            <span key={entry.speaker.id} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-block h-2 w-2 rounded-xs ${
                  SPEAKER_BAR_COLORS[i % SPEAKER_BAR_COLORS.length]
                }`}
                aria-hidden="true"
              />
              <span className="font-medium text-stone-800">{entry.speaker.label}:</span>
              <span className="font-mono tabular-nums">{entry.percentage}%</span>
              <span className="text-stone-400">({formatTime(entry.seconds)})</span>
            </span>
          ))}
        </div>
      </div>

      {/* Multi-speaker swimlane timeline */}
      <div className="mt-4 space-y-2.5">
        {speakers.map((speaker, idx) => {
          const spSegs = segments.filter((s) => s.speakerId === speaker.id);
          const color =
            speakerColorMap.get(speaker.id) ||
            SPEAKER_BAR_COLORS[idx % SPEAKER_BAR_COLORS.length];

          return (
            <div key={speaker.id} className="grid grid-cols-[90px_1fr] items-center gap-3 sm:grid-cols-[120px_1fr]">
              <div className="truncate text-xs font-medium text-stone-700" title={speaker.label}>
                {speaker.label}
              </div>
              <div
                onClick={handleTrackClick}
                onMouseMove={handleTrackMove}
                onMouseLeave={handleTrackLeave}
                className="relative h-6 cursor-pointer overflow-hidden rounded-md bg-stone-100"
                title="Click anywhere to play from that point"
              >
                {spSegs.map((seg) => {
                  const left = Math.max(0, Math.min(100, (seg.startSec / safeDuration) * 100));
                  const width = Math.max(0.8, ((seg.endSec - seg.startSec) / safeDuration) * 100);
                  const isCurrent =
                    currentTimeSec >= seg.startSec && currentTimeSec <= seg.endSec;
                  return (
                    <div
                      key={seg.id}
                      style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }}
                      className={`absolute top-1 bottom-1 rounded-xs transition-opacity ${color} ${
                        isCurrent
                          ? 'opacity-100 ring-1 ring-stone-900/40'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      title={`${formatTime(seg.startSec)}–${formatTime(seg.endSec)}: ${seg.text.slice(0, 80)}`}
                    />
                  );
                })}
                {hoverPct !== null && (
                  <div
                    style={{ left: `${hoverPct}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 w-px -translate-x-1/2 bg-teal-700/60"
                  />
                )}
                <div
                  style={{ left: `${playheadPct}%` }}
                  className="pointer-events-none absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-stone-900"
                />
              </div>
            </div>
          );
        })}

        {/* Key moments marker track */}
        <div className="grid grid-cols-[90px_1fr] items-center gap-3 pt-1 sm:grid-cols-[120px_1fr]">
          <div className="text-xs font-medium text-stone-500">Moments</div>
          <div
            onClick={handleTrackClick}
            onMouseMove={handleTrackMove}
            onMouseLeave={handleTrackLeave}
            className="relative h-7 cursor-pointer rounded-md border border-dashed border-stone-200 bg-stone-50/80"
          >
            {filteredEvents.map((ev) => {
              const left = Math.max(1, Math.min(99, (ev.timestampSec / safeDuration) * 100));
              const meta = getEventMeta(ev.type, callType);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(ev.timestampSec);
                  }}
                  style={{ left: `${left}%` }}
                  className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm transition-transform hover:scale-125 ${meta.dotClass}`}
                  title={`${formatTime(ev.timestampSec)} · ${meta.label}: ${ev.label}`}
                  aria-label={`${meta.label} at ${formatTime(ev.timestampSec)}`}
                />
              );
            })}
            {hoverPct !== null && hoverSec !== null && (
              <>
                <div
                  style={{ left: `${hoverPct}%` }}
                  className="pointer-events-none absolute top-0 bottom-0 w-px -translate-x-1/2 bg-teal-700/60"
                />
                <span
                  style={{ left: `${Math.max(5, Math.min(95, hoverPct))}%` }}
                  className="pointer-events-none absolute -top-5 -translate-x-1/2 rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums"
                >
                  {formatTime(hoverSec)}
                </span>
              </>
            )}
            <div
              style={{ left: `${playheadPct}%` }}
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-stone-900"
            />
          </div>
        </div>

        {/* Time ticks */}
        <div className="grid grid-cols-[90px_1fr] gap-3 sm:grid-cols-[120px_1fr]">
          <div />
          <div className="flex items-center justify-between font-mono text-[11px] text-stone-400 tabular-nums">
            <span>00:00</span>
            <span className="hidden sm:inline">{formatTime(safeDuration * 0.25)}</span>
            <span>{formatTime(safeDuration * 0.5)}</span>
            <span className="hidden sm:inline">{formatTime(safeDuration * 0.75)}</span>
            <span>{formatTime(safeDuration)}</span>
          </div>
        </div>
      </div>

      {/* Restrained underline filter bar & clean moment list */}
      {events.length > 0 && (
        <div className="mt-5 border-t border-stone-100 pt-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-stone-100">
            <button
              type="button"
              onClick={() => setFilterType('all')}
              className={`border-b-2 pb-2 text-xs font-medium transition-colors whitespace-nowrap ${
                filterType === 'all'
                  ? 'border-teal-700 text-stone-900'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
              }`}
            >
              All ({events.length})
            </button>
            {presentTypes.map((type) => {
              const meta = getEventMeta(type, callType);
              const count = events.filter((e) => e.type === type).length;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFilterType(type)}
                  className={`border-b-2 pb-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    filterType === type
                      ? 'border-teal-700 text-stone-900'
                      : 'border-transparent text-stone-500 hover:text-stone-900'
                  }`}
                >
                  {meta.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2">
            {filteredEvents.map((ev) => {
              const meta = getEventMeta(ev.type, callType);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onSeek(ev.timestampSec)}
                  className="flex items-baseline gap-2.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-stone-50"
                >
                  <span className="font-mono text-[11px] font-medium text-teal-700 tabular-nums shrink-0">
                    {formatTime(ev.timestampSec)}
                  </span>
                  <span className={`font-medium shrink-0 ${meta.textClass}`}>
                    {meta.label}
                  </span>
                  <span className="truncate text-stone-600">{ev.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
