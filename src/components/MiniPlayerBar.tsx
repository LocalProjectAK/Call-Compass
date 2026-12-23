import React from 'react';
import {
  ArrowUpRight,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackEngine } from '../hooks/usePlaybackEngine';
import { formatTime } from '../utils/format';
import { formatPlaybackSpeed } from '../utils/playback';

interface MiniPlayerBarProps {
  title: string;
  language: string;
  playback: PlaybackEngine;
  onOpenRecording: () => void;
}

export const MiniPlayerBar: React.FC<MiniPlayerBarProps> = ({
  title,
  language,
  playback,
  onOpenRecording,
}) => {
  return (
    <div className="shrink-0 border-t border-stone-200 bg-white px-4 py-2.5 lg:px-6">
      <div className="mx-auto flex max-w-6xl items-center gap-3">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => playback.seekAndPlay(playback.currentTimeSec - 10, playback.isPlaying)}
            aria-label="Rewind 10 seconds"
            className="hidden rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 sm:inline-flex"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={playback.togglePlay}
            aria-label={playback.isPlaying ? 'Pause recording' : 'Play recording'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-700 text-white transition-colors hover:bg-teal-800"
          >
            {playback.isPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px]" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => playback.seekAndPlay(playback.currentTimeSec + 10, playback.isPlaying)}
            aria-label="Forward 10 seconds"
            className="hidden rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 sm:inline-flex"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenRecording}
          className="group min-w-0 max-w-[200px] text-left sm:max-w-[240px]"
          title="Return to recording"
        >
          <p className="truncate text-xs font-semibold text-stone-900 group-hover:text-teal-800">
            {title}
          </p>
          <p className="truncate text-[10px] text-stone-500">
            {language} · {playback.isPlaying ? 'Playing' : 'Paused'}
          </p>
        </button>

        <div className="hidden flex-1 items-center gap-2 md:flex">
          <span className="w-10 text-right font-mono text-[11px] text-stone-500 tabular-nums">
            {formatTime(playback.currentTimeSec)}
          </span>
          <input
            type="range"
            min={0}
            max={playback.safeDuration}
            step={0.5}
            value={Math.min(playback.currentTimeSec, playback.safeDuration)}
            onChange={(e) => playback.seekAndPlay(Number(e.target.value), playback.isPlaying)}
            aria-label="Seek audio position"
            className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-stone-200 accent-teal-700"
          />
          <span className="w-10 font-mono text-[11px] text-stone-500 tabular-nums">
            {formatTime(playback.safeDuration)}
          </span>
        </div>

        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <span className="hidden font-mono text-[11px] text-stone-500 tabular-nums sm:inline">
            {formatPlaybackSpeed(playback.speed)}
          </span>
          <button
            type="button"
            onClick={playback.toggleMute}
            aria-label={playback.isMuted ? 'Unmute audio' : 'Mute audio'}
            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            {playback.isMuted ? (
              <VolumeX className="h-4 w-4 text-rose-600" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenRecording}
            className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:border-teal-600 hover:text-teal-800 whitespace-nowrap"
          >
            <span>Open</span>
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
