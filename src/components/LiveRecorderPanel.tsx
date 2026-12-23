import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Monitor, Pause, Play, Square, Trash2 } from 'lucide-react';
import { formatTime } from '../utils/format';

export type RecordingSource = 'microphone' | 'display';

interface LiveRecorderPanelProps {
  onRecordingReady: (file: File, suggestedTitle: string) => void;
  onRecordingActiveChange?: (active: boolean) => void;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function extFromMime(mime: string): string {
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

export const LiveRecorderPanel: React.FC<LiveRecorderPanelProps> = ({
  onRecordingReady,
  onRecordingActiveChange,
}) => {
  const [source, setSource] = useState<RecordingSource>('microphone');
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const discardRef = useRef<boolean>(false);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setLevel(0);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseTracks = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const cleanupAll = useCallback(() => {
    stopTimer();
    stopMeter();
    releaseTracks();
    mediaRecorderRef.current = null;
    setStatus('idle');
    onRecordingActiveChange?.(false);
  }, [stopTimer, stopMeter, releaseTracks, onRecordingActiveChange]);

  useEffect(() => {
    return () => {
      discardRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop failure on unmount
        }
      }
      stopTimer();
      stopMeter();
      releaseTracks();
    };
  }, [stopTimer, stopMeter, releaseTracks]);

  const startTimer = useCallback(() => {
    stopTimer();
    startedAtRef.current = performance.now();
    timerRef.current = window.setInterval(() => {
      const totalMs = accumulatedMsRef.current + (performance.now() - startedAtRef.current);
      setElapsedSec(Math.floor(totalMs / 1000));
    }, 200);
  }, [stopTimer]);

  const startMeter = useCallback(
    (stream: MediaStream) => {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        const src = ctx.createMediaStreamSource(stream);
        src.connect(analyser);
        audioCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            sum += data[i];
          }
          const avg = data.length > 0 ? sum / data.length : 0;
          setLevel(Math.min(1, avg / 90));
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Ignore meter failure if AudioContext blocked
      }
    },
    []
  );

  const handleStart = async () => {
    setError(null);
    discardRef.current = false;
    chunksRef.current = [];
    accumulatedMsRef.current = 0;
    setElapsedSec(0);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      setError('Live recording is not available in this browser.');
      return;
    }

    try {
      let fullStream: MediaStream;
      let recordStream: MediaStream;

      if (source === 'microphone') {
        fullStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recordStream = fullStream;
      } else {
        if (!navigator.mediaDevices.getDisplayMedia) {
          setError('Screen or tab audio capture is not supported in this browser.');
          return;
        }
        fullStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        const audioTracks = fullStream.getAudioTracks();
        if (audioTracks.length === 0) {
          for (const t of fullStream.getTracks()) t.stop();
          setError(
            'No audio track was shared. When choosing a tab or screen, make sure "Share tab audio" is checked.'
          );
          return;
        }
        recordStream = new MediaStream(audioTracks);

        // Stop gracefully if user clicks browser's native "Stop sharing" button
        const firstTrack = fullStream.getTracks()[0];
        if (firstTrack) {
          firstTrack.onended = () => {
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              mediaRecorderRef.current.stop();
            }
          };
        }
      }

      streamRef.current = fullStream;
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(recordStream, { mimeType })
        : new MediaRecorder(recordStream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        const wasDiscarded = discardRef.current;
        const resolvedMime = recorder.mimeType || mimeType || 'audio/webm';
        const chunks = [...chunksRef.current];
        cleanupAll();

        if (!wasDiscarded && chunks.length > 0) {
          const blob = new Blob(chunks, { type: resolvedMime });
          const stamp = new Date();
          const label =
            source === 'microphone' ? 'Voice recording' : 'Meeting audio';
          const shortDate = stamp.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          });
          const shortTime = stamp.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
          });
          const ext = extFromMime(resolvedMime);
          const fileName = `${source === 'microphone' ? 'mic' : 'tab'}-recording-${stamp.getTime()}.${ext}`;
          const file = new File([blob], fileName, { type: resolvedMime });
          onRecordingReady(file, `${label} — ${shortDate} ${shortTime}`);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(500);
      setStatus('recording');
      onRecordingActiveChange?.(true);
      startTimer();
      startMeter(recordStream);
    } catch (err) {
      cleanupAll();
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setError(
          source === 'microphone'
            ? 'Microphone permission was denied. Allow access in your browser bar and try again.'
            : 'Screen/tab capture was cancelled or blocked.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Unable to start recording.');
      }
    }
  };

  const handlePause = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    rec.pause();
    accumulatedMsRef.current += performance.now() - startedAtRef.current;
    stopTimer();
    setStatus('paused');
    setLevel(0);
  };

  const handleResume = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'paused') return;
    rec.resume();
    startTimer();
    setStatus('recording');
  };

  const handleStopAndSave = () => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') return;
    discardRef.current = false;
    rec.stop();
  };

  const handleDiscard = () => {
    const rec = mediaRecorderRef.current;
    discardRef.current = true;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupAll();
    }
    setElapsedSec(0);
  };

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
      {status === 'idle' ? (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setSource('microphone');
                setError(null);
              }}
              className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                source === 'microphone'
                  ? 'border-teal-700 bg-white text-stone-900'
                  : 'border-stone-200 bg-white/60 text-stone-700 hover:bg-white'
              }`}
            >
              <Mic
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  source === 'microphone' ? 'text-teal-700' : 'text-stone-400'
                }`}
                aria-hidden="true"
              />
              <div>
                <span className="block text-xs font-semibold">Microphone</span>
                <span className="block text-[11px] text-stone-500">
                  Voice notes, lectures, or in-person talks
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSource('display');
                setError(null);
              }}
              className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors ${
                source === 'display'
                  ? 'border-teal-700 bg-white text-stone-900'
                  : 'border-stone-200 bg-white/60 text-stone-700 hover:bg-white'
              }`}
            >
              <Monitor
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  source === 'display' ? 'text-teal-700' : 'text-stone-400'
                }`}
                aria-hidden="true"
              />
              <div>
                <span className="block text-xs font-semibold">Screen / Tab Audio</span>
                <span className="block text-[11px] text-stone-500">
                  Online meetings, calls, or browser tabs
                </span>
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-stone-500">
              {source === 'display'
                ? 'Enable "Share tab audio" in the browser prompt to capture meeting sound.'
                : 'Audio stays on your device until you choose how to transcribe it.'}
            </p>
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
            >
              {source === 'microphone' ? (
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Start Recording</span>
            </button>
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  status === 'recording' ? 'animate-pulse bg-rose-600' : 'bg-amber-500'
                }`}
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-stone-900">
                {status === 'recording'
                  ? source === 'microphone'
                    ? 'Recording microphone'
                    : 'Capturing tab audio'
                  : 'Recording paused'}
              </span>
            </div>
            <span className="font-mono text-sm font-semibold text-stone-900 tabular-nums">
              {formatTime(elapsedSec)}
            </span>
          </div>

          {/* Gentle live audio level bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200">
            <div
              style={{
                width: `${status === 'recording' ? Math.max(4, Math.round(level * 100)) : 0}%`,
              }}
              className="h-full rounded-full bg-teal-700 transition-[width] duration-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleDiscard}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-200 hover:text-stone-900"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Discard</span>
            </button>

            <div className="flex items-center gap-2">
              {status === 'recording' ? (
                <button
                  type="button"
                  onClick={handlePause}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
                >
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleResume}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleStopAndSave}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Square className="h-3 w-3 fill-white" aria-hidden="true" />
                <span>Stop &amp; Use</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </p>
      )}
    </div>
  );
};
