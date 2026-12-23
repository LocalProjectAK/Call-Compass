import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  ChevronDown,
  ChevronUp,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackEngine } from '../hooks/usePlaybackEngine';
import type { Speaker, TranscriptSegment } from '../types';
import { formatTime } from '../utils/format';
import { getLanguageMeta } from '../utils/languages';
import {
  MAX_PLAYBACK_SPEED,
  MIN_PLAYBACK_SPEED,
  PLAYBACK_SPEED_STEP,
  findSegmentAtTime,
  formatPlaybackSpeed,
  stepPlaybackSpeed,
} from '../utils/playback';

interface AudioPlayerBarProps {
  playback: PlaybackEngine;
  audioUrl: string | null;
  mediaMimeType?: string;
  isSample?: boolean;
  samplePlaybackMode?: 'studio' | 'browser_speech';
  onChangeSamplePlaybackMode?: (mode: 'studio' | 'browser_speech') => void;
  hasAudioBlob: boolean;
  language?: string;
  speakers?: Speaker[];
  segments?: TranscriptSegment[];
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  playback,
  audioUrl,
  mediaMimeType,
  isSample,
  samplePlaybackMode = 'studio',
  onChangeSamplePlaybackMode,
  hasAudioBlob,
  language,
  speakers = [],
  segments = [],
}) => {
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const speedWrapRef = useRef<HTMLDivElement | null>(null);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [showVideo, setShowVideo] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);

  const isVideoFile = Boolean(mediaMimeType?.startsWith('video/'));
  const langMeta = useMemo(() => getLanguageMeta(language), [language]);

  const {
    isPlaying,
    currentTimeSec,
    safeDuration,
    speed,
    isMuted,
    activeMediaUrl,
    audioLoadError,
    missingBrowserVoice,
    togglePlay,
    seekAndPlay,
    applySpeedChange,
    toggleMute,
  } = playback;

  // Keep muted visual <video> preview synchronized to the persistent <audio> engine
  useEffect(() => {
    const v = videoPreviewRef.current;
    if (!v || !isVideoFile) return;
    v.playbackRate = speed;
    if (Math.abs(v.currentTime - currentTimeSec) > 0.35) {
      try {
        v.currentTime = currentTimeSec;
      } catch {
        // Ignore before metadata
      }
    }
    if (isPlaying && v.paused) {
      v.play().catch(() => {});
    } else if (!isPlaying && !v.paused) {
      v.pause();
    }
  }, [isVideoFile, isPlaying, currentTimeSec, speed]);

  useEffect(() => {
    if (!speedMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (speedWrapRef.current && !speedWrapRef.current.contains(e.target as Node)) {
        setSpeedMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSpeedMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [speedMenuOpen]);

  const speedPct =
    ((speed - MIN_PLAYBACK_SPEED) / (MAX_PLAYBACK_SPEED - MIN_PLAYBACK_SPEED)) * 100;

  const activeSegment = findSegmentAtTime(segments, currentTimeSec);
  const activeSpeaker = activeSegment
    ? speakers.find((s) => s.id === activeSegment.speakerId)?.label
    : null;

  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      {activeMediaUrl && isVideoFile && (
        <div className={showVideo ? 'relative bg-stone-950' : 'hidden'}>
          <video
            ref={videoPreviewRef}
            src={activeMediaUrl}
            preload="metadata"
            playsInline
            muted
            onClick={togglePlay}
            className="mx-auto max-h-[380px] w-full cursor-pointer object-contain"
          />
          {showCaptions && activeSegment && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4">
              <div className="max-w-2xl rounded-lg bg-stone-950/80 px-3.5 py-2 text-center text-xs leading-relaxed text-white backdrop-blur-xs">
                {activeSpeaker && (
                  <span className="mr-1.5 font-semibold text-teal-300">
                    {activeSpeaker}:
                  </span>
                )}
                <span>{activeSegment.text}</span>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => seekAndPlay(currentTimeSec - 10, isPlaying)}
            className="rounded-lg p-2 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
            aria-label="Rewind 10 seconds"
            title="Back 10s"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-700 text-white transition-colors hover:bg-teal-800"
            aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-[1px]" />}
          </button>

          <button
            type="button"
            onClick={() => seekAndPlay(currentTimeSec + 10, isPlaying)}
            className="rounded-lg p-2 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900"
            aria-label="Forward 10 seconds"
            title="Forward 10s"
          >
            <RotateCw className="h-4 w-4" />
          </button>
        </div>

        <span className="w-12 text-right font-mono text-xs text-stone-600 tabular-nums shrink-0">
          {formatTime(currentTimeSec)}
        </span>

        <div className="relative flex min-w-[140px] flex-1 items-center">
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.5}
            value={Math.min(safeDuration, currentTimeSec)}
            onChange={(e) => seekAndPlay(Number(e.target.value), true)}
            className="cc-scrubber w-full"
            aria-label="Playback position"
          />
        </div>

        <span className="w-12 font-mono text-xs text-stone-500 tabular-nums shrink-0">
          {formatTime(safeDuration)}
        </span>

        {/* Playback speed button + fine-grained +/- 0.05 speed bar popover */}
        <div ref={speedWrapRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setSpeedMenuOpen((v) => !v)}
            aria-expanded={speedMenuOpen}
            aria-label={`Playback speed ${formatPlaybackSpeed(speed)}`}
            className={`rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition-colors tabular-nums whitespace-nowrap ${
              speedMenuOpen
                ? 'border-teal-700 bg-teal-50 text-teal-900'
                : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
            }`}
            title="Adjust playback speed"
          >
            {formatPlaybackSpeed(speed)}
          </button>

          {speedMenuOpen && (
            <div
              role="dialog"
              aria-label="Playback speed controls"
              className="absolute right-0 bottom-full z-40 mb-2 w-64 rounded-xl border border-stone-200 bg-white p-3 shadow-lg sm:bottom-auto sm:top-full sm:mb-0 sm:mt-2"
            >
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium text-stone-700">Playback speed</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-teal-800 tabular-nums">
                    {formatPlaybackSpeed(speed)}
                  </span>
                  {speed !== 1 && (
                    <button
                      type="button"
                      onClick={() => applySpeedChange(1)}
                      className="text-[11px] font-medium text-stone-500 hover:text-teal-700"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applySpeedChange(stepPlaybackSpeed(speed, -1))}
                  disabled={speed <= MIN_PLAYBACK_SPEED}
                  aria-label="Decrease playback speed by 0.05"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-stone-200 bg-stone-50 text-stone-700 transition-colors hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                  title="-0.05×"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <div className="relative flex flex-1 items-center">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                    <div
                      style={{ width: `${Math.max(0, Math.min(100, speedPct))}%` }}
                      className="h-full rounded-full bg-teal-700 transition-[width] duration-75"
                    />
                  </div>
                  <input
                    type="range"
                    min={MIN_PLAYBACK_SPEED}
                    max={MAX_PLAYBACK_SPEED}
                    step={PLAYBACK_SPEED_STEP}
                    value={speed}
                    onChange={(e) => applySpeedChange(Number(e.target.value))}
                    aria-label="Playback speed slider"
                    className="absolute inset-0 h-5 w-full cursor-pointer opacity-0"
                  />
                  <div
                    style={{ left: `${Math.max(0, Math.min(100, speedPct))}%` }}
                    className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-teal-700 shadow-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => applySpeedChange(stepPlaybackSpeed(speed, 1))}
                  disabled={speed >= MAX_PLAYBACK_SPEED}
                  aria-label="Increase playback speed by 0.05"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-stone-200 bg-stone-50 text-stone-700 transition-colors hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                  title="+0.05×"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-stone-400 tabular-nums">
                <span>0.25×</span>
                <span>step 0.05×</span>
                <span>3.00×</span>
              </div>
            </div>
          )}
        </div>

        {/* Sound / mute control for both real audio and browser speech */}
        <button
          type="button"
          onClick={toggleMute}
          className="rounded-lg p-1.5 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 shrink-0"
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          title={isMuted ? 'Unmute' : 'Mute'}
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4 text-rose-600" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {/* Playback source switch on sample recordings that include real studio audio */}
        {isSample && audioUrl && !audioLoadError && onChangeSamplePlaybackMode && (
          <div
            className="inline-flex shrink-0 items-center rounded-lg border border-stone-200 bg-stone-50 p-0.5 text-[11px]"
            role="group"
            aria-label="Sample playback engine"
          >
            <button
              type="button"
              onClick={() => onChangeSamplePlaybackMode('studio')}
              className={`rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                samplePlaybackMode === 'studio'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Studio audio
            </button>
            <button
              type="button"
              onClick={() => onChangeSamplePlaybackMode('browser_speech')}
              className={`rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                samplePlaybackMode === 'browser_speech'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              Browser voice
            </button>
          </div>
        )}

        {activeMediaUrl && isVideoFile && (
          <>
            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              aria-pressed={showCaptions}
              aria-label={showCaptions ? 'Hide synced captions' : 'Show synced captions'}
              title={showCaptions ? 'Hide captions' : 'Show captions'}
              className={`rounded-lg p-1.5 transition-colors shrink-0 ${
                showCaptions
                  ? 'bg-teal-50 text-teal-700 hover:bg-teal-100'
                  : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
              }`}
            >
              <Captions className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowVideo((v) => !v)}
              aria-expanded={showVideo}
              aria-label={showVideo ? 'Hide video preview' : 'Show video preview'}
              title={showVideo ? 'Hide video' : 'Show video'}
              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 shrink-0"
            >
              <span>Video</span>
              {showVideo ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          </>
        )}

        {!activeMediaUrl && !isSample && !hasAudioBlob && (
          <span className="hidden text-[11px] text-stone-500 xl:inline shrink-0">
            Audio file not in backup
          </span>
        )}
      </div>

      {/* Honest voice-availability notice whenever browser speech lacks a matching language voice */}
      {missingBrowserVoice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Your browser does not have a <strong>{langMeta.label}</strong> ({langMeta.speechLocale}) speech voice installed, so browser voice playback may sound garbled.
            </span>
          </span>
          {audioUrl && !audioLoadError && onChangeSamplePlaybackMode && (
            <button
              type="button"
              onClick={() => onChangeSamplePlaybackMode('studio')}
              className="font-semibold text-amber-900 underline hover:text-amber-950 whitespace-nowrap"
            >
              Switch to Studio audio
            </button>
          )}
        </div>
      )}

      {audioLoadError && isSample && (
        <div
          role="status"
          className="flex items-center gap-2 border-t border-stone-200 bg-stone-50 px-4 py-2 text-xs text-stone-600"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <span>Built-in studio audio could not load offline right now; using browser voice fallback.</span>
        </div>
      )}
    </div>
  );
};
