import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Speaker, TranscriptSegment } from '../types';
import { getLanguageMeta } from '../utils/languages';
import {
  clampPlaybackSpeed,
  findMatchingVoicesForLocale,
  findSegmentAtTime,
  sliceSegmentTextFromTime,
} from '../utils/playback';

interface UsePlaybackEngineParams {
  callId: string | null;
  audioUrl: string | null;
  durationSec: number;
  isSample?: boolean;
  samplePlaybackMode: 'studio' | 'browser_speech';
  language?: string;
  speakers: Speaker[];
  segments: TranscriptSegment[];
}

export interface PlaybackEngine {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  isPlaying: boolean;
  currentTimeSec: number;
  safeDuration: number;
  speed: number;
  isMuted: boolean;
  useBrowserSpeech: boolean;
  activeMediaUrl: string | null;
  audioLoadError: boolean;
  missingBrowserVoice: boolean;
  langLocaleLabel: string;
  togglePlay: () => void;
  pausePlayback: () => void;
  seekAndPlay: (targetSec: number, autoResume?: boolean) => void;
  applySpeedChange: (nextRaw: number) => void;
  toggleMute: () => void;
  handleAudioLoadedMetadata: (duration: number) => void;
  handleAudioTimeUpdate: (sec: number) => void;
  handleAudioPlay: () => void;
  handleAudioPause: () => void;
  handleAudioEnded: () => void;
  handleAudioError: () => void;
}

export function usePlaybackEngine({
  callId,
  audioUrl,
  durationSec,
  isSample,
  samplePlaybackMode,
  language,
  speakers,
  segments,
}: UsePlaybackEngineParams): PlaybackEngine {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [realDurationSec, setRealDurationSec] = useState<number | null>(null);
  const [speed, setSpeed] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [audioLoadError, setAudioLoadError] = useState(false);
  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);

  const simTimerRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);
  const cursorRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const speedRef = useRef<number>(1);
  const mutedRef = useRef<boolean>(false);
  const spokenSegIdRef = useRef<string | null>(null);
  const speechTokenRef = useRef<number>(0);
  const segmentsRef = useRef<TranscriptSegment[]>(segments);
  const speakersRef = useRef<Speaker[]>(speakers);
  const durationRef = useRef<number>(Math.max(1, durationSec || 1));
  const languageRef = useRef<string | undefined>(language);

  const safeDuration = Math.max(1, realDurationSec || durationSec || 1);
  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const useBrowserSpeech = Boolean(
    !audioUrl || audioLoadError || (isSample && samplePlaybackMode === 'browser_speech')
  );
  const activeMediaUrl = useBrowserSpeech ? null : audioUrl;

  const langMeta = useMemo(() => getLanguageMeta(language), [language]);
  const matchingVoices = useMemo(
    () => findMatchingVoicesForLocale(speechVoices, langMeta.speechLocale),
    [speechVoices, langMeta.speechLocale]
  );
  const missingBrowserVoice =
    useBrowserSpeech && speechSupported && speechVoices.length > 0 && matchingVoices.length === 0;

  useEffect(() => {
    if (!speechSupported) return;
    const refreshVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list.length > 0) setSpeechVoices(list);
      } catch {
        // Ignore browser voice query errors
      }
    };
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, [speechSupported]);

  useEffect(() => {
    segmentsRef.current = segments;
    speakersRef.current = speakers;
    durationRef.current = safeDuration;
    languageRef.current = language;
  }, [segments, speakers, safeDuration, language]);

  useEffect(() => {
    setAudioLoadError(false);
    setRealDurationSec(null);
  }, [callId, audioUrl]);

  const stopSampleTimer = useCallback(() => {
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  }, []);

  const cancelSpeech = useCallback(() => {
    speechTokenRef.current += 1;
    spokenSegIdRef.current = null;
    if (speechSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
  }, [speechSupported]);

  const pickVoice = useCallback(
    (speakerId: string, locale: string): { voice: SpeechSynthesisVoice | null; pitch: number } => {
      const spIdx = Math.max(
        0,
        speakersRef.current.findIndex((s) => s.id === speakerId)
      );
      const fallbackPitch = spIdx % 2 === 0 ? 0.96 : 1.08;
      if (!speechSupported) return { voice: null, pitch: fallbackPitch };
      const voices = speechVoices.length > 0 ? speechVoices : window.speechSynthesis.getVoices();
      const matching = findMatchingVoicesForLocale(voices, locale);
      if (matching.length === 0) return { voice: null, pitch: fallbackPitch };
      const chosen = matching[spIdx % matching.length] || matching[0];
      return { voice: chosen, pitch: matching.length > 1 ? 1.0 : fallbackPitch };
    },
    [speechSupported, speechVoices]
  );

  const speakSegmentAt = useCallback(
    (sec: number) => {
      if (!speechSupported || mutedRef.current || !isPlayingRef.current) return;
      const seg = findSegmentAtTime(segmentsRef.current, sec);
      if (!seg) {
        cancelSpeech();
        return;
      }
      const textToSpeak = sliceSegmentTextFromTime(seg, sec);
      if (!textToSpeak) return;

      const locale = getLanguageMeta(languageRef.current).speechLocale;
      const { voice, pitch } = pickVoice(seg.speakerId, locale);

      cancelSpeech();
      spokenSegIdRef.current = seg.id;
      const token = speechTokenRef.current;

      const utter = new SpeechSynthesisUtterance(textToSpeak);
      utter.lang = voice?.lang || locale;
      if (voice) utter.voice = voice;
      utter.pitch = pitch;
      utter.rate = Math.max(0.25, Math.min(3.0, speedRef.current));
      utter.volume = 1;

      utter.onend = () => {
        if (speechTokenRef.current !== token || !isPlayingRef.current) return;
        spokenSegIdRef.current = null;
        const idx = segmentsRef.current.findIndex((s) => s.id === seg.id);
        const nextSeg = idx >= 0 ? segmentsRef.current[idx + 1] : undefined;
        if (nextSeg) {
          cursorRef.current = nextSeg.startSec;
          setCurrentTimeSec(nextSeg.startSec);
          speakSegmentAt(nextSeg.startSec);
        } else {
          cursorRef.current = durationRef.current;
          setCurrentTimeSec(durationRef.current);
          isPlayingRef.current = false;
          setIsPlaying(false);
          stopSampleTimer();
        }
      };
      utter.onerror = () => {
        if (speechTokenRef.current !== token) return;
        spokenSegIdRef.current = null;
      };

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore autoplay restrictions
      }
    },
    [speechSupported, cancelSpeech, pickVoice, stopSampleTimer]
  );

  const startBrowserSpeechPlayback = useCallback(
    (startAtSec: number, respeak = true) => {
      stopSampleTimer();
      const dur = durationRef.current;
      const clamped = Math.max(0, Math.min(dur, startAtSec >= dur - 0.1 ? 0 : startAtSec));
      cursorRef.current = clamped;
      isPlayingRef.current = true;
      setIsPlaying(true);
      setCurrentTimeSec(clamped);

      if (respeak) speakSegmentAt(clamped);

      lastTickRef.current = performance.now();
      simTimerRef.current = window.setInterval(() => {
        if (!isPlayingRef.current) {
          stopSampleTimer();
          return;
        }
        const now = performance.now();
        const elapsedSec = Math.max(0, (now - lastTickRef.current) / 1000);
        lastTickRef.current = now;

        const nextSec = Math.min(
          durationRef.current,
          cursorRef.current + elapsedSec * speedRef.current
        );
        const activeSeg = segmentsRef.current.find((s) => s.id === spokenSegIdRef.current);
        if (activeSeg && speechSupported && !mutedRef.current) {
          cursorRef.current = Math.max(cursorRef.current, Math.min(activeSeg.endSec - 0.05, nextSec));
        } else {
          cursorRef.current = nextSec;
        }
        setCurrentTimeSec(cursorRef.current);

        if (cursorRef.current >= durationRef.current) {
          isPlayingRef.current = false;
          setIsPlaying(false);
          stopSampleTimer();
          cancelSpeech();
        }
      }, 120);
    },
    [stopSampleTimer, cancelSpeech, speakSegmentAt, speechSupported]
  );

  const pausePlayback = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    stopSampleTimer();
    cancelSpeech();
    if (audioRef.current) audioRef.current.pause();
  }, [stopSampleTimer, cancelSpeech]);

  const seekAndPlay = useCallback(
    (targetSec: number, autoResume = true) => {
      const clamped = Math.max(0, Math.min(durationRef.current, targetSec));
      cursorRef.current = clamped;
      setCurrentTimeSec(clamped);

      if (activeMediaUrl && audioRef.current) {
        const el = audioRef.current;
        el.playbackRate = speedRef.current;
        el.muted = mutedRef.current;
        try {
          el.currentTime = clamped;
        } catch {
          // Ignore before metadata
        }
        if (autoResume) {
          el.play()
            .then(() => {
              isPlayingRef.current = true;
              setIsPlaying(true);
            })
            .catch(() => {
              isPlayingRef.current = false;
              setIsPlaying(false);
            });
        }
        return;
      }

      if (autoResume) {
        startBrowserSpeechPlayback(clamped, true);
      } else {
        cancelSpeech();
      }
    },
    [activeMediaUrl, startBrowserSpeechPlayback, cancelSpeech]
  );

  // Stop & reset only when switching recordings or playback source (NOT when switching tabs!)
  useEffect(() => {
    pausePlayback();
    cursorRef.current = 0;
    setCurrentTimeSec(0);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore reset error
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, activeMediaUrl]);

  useEffect(() => {
    return () => {
      stopSampleTimer();
      cancelSpeech();
    };
  }, [stopSampleTimer, cancelSpeech]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      pausePlayback();
      return;
    }

    if (activeMediaUrl && audioRef.current) {
      const el = audioRef.current;
      el.playbackRate = speedRef.current;
      el.muted = mutedRef.current;
      if (cursorRef.current >= safeDuration - 0.1) {
        el.currentTime = 0;
        cursorRef.current = 0;
      }
      el.play()
        .then(() => {
          isPlayingRef.current = true;
          setIsPlaying(true);
        })
        .catch(() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
        });
      return;
    }

    startBrowserSpeechPlayback(cursorRef.current, true);
  }, [activeMediaUrl, pausePlayback, safeDuration, startBrowserSpeechPlayback]);

  const applySpeedChange = useCallback(
    (nextRaw: number) => {
      const next = clampPlaybackSpeed(nextRaw);
      setSpeed(next);
      speedRef.current = next;
      if (activeMediaUrl && audioRef.current) {
        audioRef.current.playbackRate = next;
      } else if (isPlayingRef.current && speechSupported && !mutedRef.current) {
        speakSegmentAt(cursorRef.current);
      }
    },
    [activeMediaUrl, speechSupported, speakSegmentAt]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (audioRef.current) audioRef.current.muted = next;
      if (!activeMediaUrl && isPlayingRef.current) {
        if (next) cancelSpeech();
        else speakSegmentAt(cursorRef.current);
      }
      return next;
    });
  }, [activeMediaUrl, cancelSpeech, speakSegmentAt]);

  const handleAudioLoadedMetadata = useCallback((dur: number) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speedRef.current;
      audioRef.current.muted = mutedRef.current;
    }
    if (Number.isFinite(dur) && dur > 0) setRealDurationSec(dur);
  }, []);

  const handleAudioTimeUpdate = useCallback((sec: number) => {
    cursorRef.current = sec;
    setCurrentTimeSec(sec);
  }, []);

  const handleAudioPlay = useCallback(() => {
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, []);

  const handleAudioPause = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const handleAudioEnded = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const handleAudioError = useCallback(() => {
    setAudioLoadError(true);
  }, []);

  return {
    audioRef,
    isPlaying,
    currentTimeSec,
    safeDuration,
    speed,
    isMuted,
    useBrowserSpeech,
    activeMediaUrl,
    audioLoadError,
    missingBrowserVoice,
    langLocaleLabel: langMeta.label,
    togglePlay,
    pausePlayback,
    seekAndPlay,
    applySpeedChange,
    toggleMute,
    handleAudioLoadedMetadata,
    handleAudioTimeUpdate,
    handleAudioPlay,
    handleAudioPause,
    handleAudioEnded,
    handleAudioError,
  };
}
