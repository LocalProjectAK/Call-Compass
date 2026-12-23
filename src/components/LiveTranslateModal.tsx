import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Languages,
  Loader2,
  Mic,
  Save,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  estimateLiveTranslateTokens,
  mergeCaptionText,
  pcm16Base64ToFloat32,
  pcmFloat32ToInt16Base64,
} from '../utils/aiFeatures';

interface LiveTranslateModalProps {
  isOpen: boolean;
  isOnline: boolean;
  allowedByPrivacy: boolean;
  onClose: () => void;
  onBeforeStartMic: () => void;
  onOpenSettings: () => void;
  onLogSessionUsage: (payload: {
    durationSec: number;
    targetLanguageLabel: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  }) => Promise<void>;
  onSaveSession: (payload: {
    targetLanguageLabel: string;
    durationSec: number;
    entries: Array<{ source: string; translated: string; offsetSec: number }>;
  }) => Promise<void>;
}

const TARGET_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'German' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'zh', label: 'Chinese' },
];

const VOICE_OPTIONS = [
  { id: 'mirror', label: 'Mirror speaker voice' },
  { id: 'Kore', label: 'Kore (warm)' },
  { id: 'Puck', label: 'Puck (bright)' },
  { id: 'Zephyr', label: 'Zephyr (calm)' },
  { id: 'Charon', label: 'Charon (deep)' },
];

interface CaptionLine {
  id: string;
  kind: 'input' | 'output';
  text: string;
  offsetSec: number;
}

export const LiveTranslateModal: React.FC<LiveTranslateModalProps> = ({
  isOpen,
  isOnline,
  allowedByPrivacy,
  onClose,
  onBeforeStartMic,
  onOpenSettings,
  onLogSessionUsage,
  onSaveSession,
}) => {
  const [targetCode, setTargetCode] = useState('en');
  const [voice, setVoice] = useState('mirror');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMutedOut, setIsMutedOut] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [saving, setSaving] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | AudioWorkletNode | null>(null);
  const sinkGainRef = useRef<GainNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const mutedOutRef = useRef<boolean>(false);
  const startedAtRef = useRef<number>(0);
  const sessionWasLiveRef = useRef<boolean>(false);
  const captionSeqRef = useRef<number>(0);
  const targetCodeRef = useRef<string>('en');
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const onLogSessionUsageRef = useRef(onLogSessionUsage);

  useEffect(() => {
    onLogSessionUsageRef.current = onLogSessionUsage;
  }, [onLogSessionUsage]);

  useEffect(() => {
    targetCodeRef.current = targetCode;
  }, [targetCode]);

  useEffect(() => {
    mutedOutRef.current = isMutedOut;
  }, [isMutedOut]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [captions.length]);

  const stopSession = useCallback(() => {
    if (sessionWasLiveRef.current && startedAtRef.current > 0) {
      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      sessionWasLiveRef.current = false;
      const targetLanguageLabel =
        TARGET_LANGUAGES.find((l) => l.code === targetCodeRef.current)?.label || 'English';
      const est = estimateLiveTranslateTokens(durationSec);
      void onLogSessionUsageRef.current({
        durationSec,
        targetLanguageLabel,
        ...est,
      });
    }

    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;
    try {
      sinkGainRef.current?.disconnect();
    } catch {
      // Ignore
    }
    sinkGainRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    }
    activeSourcesRef.current.clear();

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    nextStartTimeRef.current = 0;
    setMicLevel(0);
    setStatus((prev) => (prev === 'error' ? prev : 'idle'));
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopSession();
    }
    return () => {
      stopSession();
    };
  }, [isOpen, stopSession]);

  const playPcmChunk = useCallback((base64: string) => {
    if (mutedOutRef.current || !outputCtxRef.current) return;
    const ctx = outputCtxRef.current;
    const float32 = pcm16Base64ToFloat32(base64);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  }, []);

  const startSession = async () => {
    if (!allowedByPrivacy) {
      setErrorMsg(
        'Live Speech-to-Speech Translation is disabled in Settings > AI & Consent.'
      );
      setStatus('error');
      return;
    }
    if (!isOnline) {
      setErrorMsg('Live speech-to-speech translation requires an internet connection.');
      setStatus('error');
      return;
    }

    onBeforeStartMic();
    setErrorMsg(null);
    setCaptions([]);
    setStatus('connecting');
    startedAtRef.current = Date.now();
    sessionWasLiveRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await outputCtx.resume().catch(() => {});
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ targetLanguage: targetCode, voice });
      const ws = new WebSocket(`${proto}//${window.location.host}/api/live-translate?${qs.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            ready?: boolean;
            inputTranscript?: string;
            outputTranscript?: string;
            audio?: string;
            error?: string;
            closed?: boolean;
          };

          if (msg.error) {
            setErrorMsg(msg.error);
            setStatus('error');
            stopSession();
            return;
          }
          if (msg.ready) {
            sessionWasLiveRef.current = true;
            startedAtRef.current = Date.now();
            setStatus('live');
            return;
          }
          if (msg.closed) {
            stopSession();
            return;
          }
          const offsetSec = Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000));
          if (msg.inputTranscript) {
            const chunk = msg.inputTranscript;
            setCaptions((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.kind === 'input' && offsetSec - last.offsetSec <= 3) {
                return [
                  ...prev.slice(0, -1),
                  { ...last, text: mergeCaptionText(last.text, chunk) },
                ];
              }
              captionSeqRef.current += 1;
              return [
                ...prev,
                {
                  id: `in-${captionSeqRef.current}`,
                  kind: 'input',
                  text: chunk.trim(),
                  offsetSec,
                },
              ];
            });
          }
          if (msg.outputTranscript) {
            const chunk = msg.outputTranscript;
            setCaptions((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.kind === 'output' && offsetSec - last.offsetSec <= 3) {
                return [
                  ...prev.slice(0, -1),
                  { ...last, text: mergeCaptionText(last.text, chunk) },
                ];
              }
              captionSeqRef.current += 1;
              return [
                ...prev,
                {
                  id: `out-${captionSeqRef.current}`,
                  kind: 'output',
                  text: chunk.trim(),
                  offsetSec,
                },
              ];
            });
          }
          if (msg.audio) {
            playPcmChunk(msg.audio);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onerror = () => {
        setErrorMsg('WebSocket connection failed. Please try again.');
        setStatus('error');
        stopSession();
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'error' ? prev : 'idle'));
      };

      const handlePcmFrame = (samples: Float32Array) => {
        let peak = 0;
        for (let i = 0; i < samples.length; i += 8) {
          const v = Math.abs(samples[i]);
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(100, Math.round(peak * 220)));

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const base64 = pcmFloat32ToInt16Base64(samples);
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        }
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const silentSink = inputCtx.createGain();
      silentSink.gain.value = 0;
      sinkGainRef.current = silentSink;
      silentSink.connect(inputCtx.destination);

      let attachedWorklet = false;
      if (typeof AudioWorkletNode !== 'undefined' && inputCtx.audioWorklet) {
        let workletUrl = '';
        try {
          const workletCode = `
            class CallCompassPcmProcessor extends AudioWorkletProcessor {
              constructor() {
                super();
                this._buf = new Float32Array(2048);
                this._offset = 0;
              }
              process(inputs) {
                const input = inputs[0];
                if (!input || !input[0]) return true;
                const ch = input[0];
                for (let i = 0; i < ch.length; i++) {
                  this._buf[this._offset++] = ch[i];
                  if (this._offset >= this._buf.length) {
                    const out = this._buf.slice(0);
                    this.port.postMessage(out, [out.buffer]);
                    this._offset = 0;
                  }
                }
                return true;
              }
            }
            registerProcessor('callcompass-pcm-processor', CallCompassPcmProcessor);
          `;
          workletUrl = URL.createObjectURL(
            new Blob([workletCode], { type: 'application/javascript' })
          );
          await inputCtx.audioWorklet.addModule(workletUrl);
          const workletNode = new AudioWorkletNode(inputCtx, 'callcompass-pcm-processor');
          workletNode.port.onmessage = (evt: MessageEvent<Float32Array>) => {
            if (evt.data instanceof Float32Array) {
              handlePcmFrame(evt.data);
            }
          };
          processorRef.current = workletNode;
          source.connect(workletNode);
          workletNode.connect(silentSink);
          attachedWorklet = true;
        } catch {
          attachedWorklet = false;
        } finally {
          if (workletUrl) URL.revokeObjectURL(workletUrl);
        }
      }

      if (!attachedWorklet) {
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (e) => {
          handlePcmFrame(e.inputBuffer.getChannelData(0));
        };
        source.connect(processor);
        processor.connect(silentSink);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Microphone access was denied or unavailable.'
      );
      setStatus('error');
      stopSession();
    }
  };

  const handleSave = async () => {
    if (captions.length === 0) return;
    setSaving(true);
    try {
      const targetLabel =
        TARGET_LANGUAGES.find((l) => l.code === targetCode)?.label || 'English';
      const durationSec = Math.max(
        5,
        Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)
      );
      const entries: Array<{ source: string; translated: string; offsetSec: number }> = [];
      let pendingSource = '';
      let pendingOffset = 0;

      for (const line of captions) {
        if (line.kind === 'input') {
          if (pendingSource) {
            entries.push({ source: pendingSource, translated: '', offsetSec: pendingOffset });
          }
          pendingSource = line.text;
          pendingOffset = line.offsetSec;
        } else {
          entries.push({
            source: pendingSource || line.text,
            translated: line.text,
            offsetSec: pendingSource ? pendingOffset : line.offsetSec,
          });
          pendingSource = '';
        }
      }
      if (pendingSource) {
        entries.push({ source: pendingSource, translated: '', offsetSec: pendingOffset });
      }

      await onSaveSession({ targetLanguageLabel: targetLabel, durationSec, entries });
      stopSession();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Speech-to-Speech Interpreter"
      onClick={() => {
        stopSession();
        onClose();
      }}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-stone-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
          <div className="flex items-start gap-3">
            <Languages className="mt-0.5 h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-stone-900">
                Live Speech-to-Speech Interpreter
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Speak naturally in any language and hear real-time translated audio in your target language.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopSession();
              onClose();
            }}
            aria-label="Close live interpreter"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Settings bar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 bg-stone-50/60 px-5 py-3 text-xs">
          <label className="flex items-center gap-2 text-stone-600">
            <span className="font-medium">Translate into</span>
            <select
              value={targetCode}
              onChange={(e) => setTargetCode(e.target.value)}
              disabled={status === 'live' || status === 'connecting'}
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-medium text-stone-800 focus:border-teal-600 focus:outline-none disabled:opacity-60"
            >
              {TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-stone-600">
            <span className="font-medium">Voice</span>
            <select
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              disabled={status === 'live' || status === 'connecting'}
              className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-medium text-stone-800 focus:border-teal-600 focus:outline-none disabled:opacity-60"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setIsMutedOut((v) => !v)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 font-medium text-stone-700 hover:bg-stone-50"
          >
            {isMutedOut ? (
              <VolumeX className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            )}
            <span>{isMutedOut ? 'Muted' : 'Audio on'}</span>
          </button>
        </div>

        {/* Live Captions Stream */}
        <div className="cc-scroll min-h-[240px] flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {captions.length === 0 ? (
            <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center">
              <Mic className="h-7 w-7 text-stone-300" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-stone-700">
                {status === 'live'
                  ? 'Listening… speak into your microphone.'
                  : status === 'connecting'
                  ? 'Connecting to Live Interpreter…'
                  : 'Press Start interpreter to begin translating live speech.'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-stone-500">
                Incoming 16 kHz mic audio is translated in real time and played back at 24 kHz.
              </p>
            </div>
          ) : (
            captions.map((line) => (
              <div
                key={line.id}
                className={`rounded-lg px-3.5 py-2.5 text-sm ${
                  line.kind === 'output'
                    ? 'bg-teal-50/70 text-teal-950 border border-teal-200/70'
                    : 'bg-stone-50 text-stone-700 border border-stone-200'
                }`}
              >
                <p className="text-[10px] font-semibold text-stone-500">
                  {line.kind === 'output'
                    ? `Translated (${TARGET_LANGUAGES.find((l) => l.code === targetCode)?.label})`
                    : 'Original speech'}
                </p>
                <p className="mt-0.5 leading-relaxed">{line.text}</p>
              </div>
            ))
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Privacy disabled notice */}
        {!allowedByPrivacy && (
          <div className="mx-5 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <span>Live translation is turned off in Settings &gt; AI &amp; Consent.</span>
            <button
              type="button"
              onClick={() => {
                stopSession();
                onClose();
                onOpenSettings();
              }}
              className="font-semibold underline underline-offset-2"
            >
              Open Settings
            </button>
          </div>
        )}

        {/* Error */}
        {errorMsg && (
          <div className="mx-5 mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 px-5 py-3.5">
          <div className="flex items-center gap-3">
            {status === 'live' || status === 'connecting' ? (
              <button
                type="button"
                onClick={stopSession}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startSession}
                disabled={!isOnline || !allowedByPrivacy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start interpreter</span>
              </button>
            )}

            {status === 'connecting' && (
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
            )}

            {status === 'live' && (
              <div className="flex items-center gap-2 text-xs text-teal-800">
                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-stone-200">
                  <div
                    className="h-full bg-teal-600 transition-all duration-75"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
                <span className="font-medium">Live</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={captions.length === 0 || saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Save to library</span>
          </button>
        </div>
      </div>
    </div>
  );
};
