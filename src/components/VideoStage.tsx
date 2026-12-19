import type React from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatTimecode } from '../vast/parser';
import type { AdPlacement, VastAd, VastMediaFile } from '../vast/types';

export type PlayerPhase = 'idle' | 'loading-ad' | 'playing-ad' | 'playing-content' | 'ended';

interface VideoStageProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  contentVideoRef: React.RefObject<HTMLVideoElement | null>;
  adVideoRef: React.RefObject<HTMLVideoElement | null>;
  videoSrc: string;
  phase: PlayerPhase;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  isFullscreen: boolean;
  contentCurrentTime: number;
  contentDuration: number;
  adCurrentTime: number;
  adDuration: number;
  activeAd: VastAd | null;
  activeSlotLabel: string;
  selectedMediaFile: VastMediaFile | null;
  placement: AdPlacement;
  midrollAtSeconds: number;
  playedSlots: ReadonlySet<string>;
  onTogglePlay: () => void;
  onSeekContent: (seconds: number) => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onToggleFullscreen: () => void;
  onSkipAd?: () => void;
  onAdClickThrough: () => void;
  onReplay: () => void;
  onContentTimeUpdate: () => void;
  onContentLoadedMetadata: () => void;
  onContentPlay: () => void;
  onContentPause: () => void;
  onContentEnded: () => void;
  onContentError: () => void;
  onAdTimeUpdate: () => void;
  onAdLoadedMetadata: () => void;
  onAdEnded: () => void;
  onAdError: () => void;
}

export function VideoStage({
  stageRef,
  contentVideoRef,
  adVideoRef,
  videoSrc,
  phase,
  isPlaying,
  isMuted,
  volume,
  isFullscreen,
  contentCurrentTime,
  contentDuration,
  adCurrentTime,
  adDuration,
  activeAd,
  activeSlotLabel,
  selectedMediaFile,
  placement,
  midrollAtSeconds,
  playedSlots,
  onTogglePlay,
  onSeekContent,
  onToggleMute,
  onVolumeChange,
  onToggleFullscreen,
  onSkipAd,
  onAdClickThrough,
  onReplay,
  onContentTimeUpdate,
  onContentLoadedMetadata,
  onContentPlay,
  onContentPause,
  onContentEnded,
  onContentError,
  onAdTimeUpdate,
  onAdLoadedMetadata,
  onAdEnded,
  onAdError,
}: VideoStageProps) {
  const isAdPhase = phase === 'playing-ad';
  const effectiveAdDuration = adDuration > 0 ? adDuration : activeAd?.durationSeconds ?? 0;
  const adRemaining = Math.max(0, Math.ceil(effectiveAdDuration - adCurrentTime));

  const contentPct = contentDuration > 0 ? Math.min(100, (contentCurrentTime / contentDuration) * 100) : 0;
  const adPct = effectiveAdDuration > 0 ? Math.min(100, (adCurrentTime / effectiveAdDuration) * 100) : 0;

  const showPrerollMarker = placement === 'preroll' || placement === 'all';
  const showMidrollMarker =
    (placement === 'midroll' || placement === 'all') && contentDuration > 0 && midrollAtSeconds < contentDuration;
  const showPostrollMarker = placement === 'postroll' || placement === 'all';
  const midrollPct =
    contentDuration > 0 ? Math.min(98, Math.max(2, (midrollAtSeconds / contentDuration) * 100)) : 50;

  return (
    <div
      ref={stageRef}
      data-testid="video-stage"
      data-playback-state={phase}
      className="relative w-full overflow-hidden rounded-xl border border-slate-800 bg-black shadow-2xl"
    >
      {/* 16:9 Viewport */}
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={contentVideoRef}
          data-testid="content-video"
          src={videoSrc}
          playsInline
          preload="metadata"
          onTimeUpdate={onContentTimeUpdate}
          onLoadedMetadata={onContentLoadedMetadata}
          onPlay={onContentPlay}
          onPause={onContentPause}
          onEnded={onContentEnded}
          onError={onContentError}
          className="h-full w-full object-contain"
        />

        <video
          ref={adVideoRef}
          data-testid="ad-video"
          playsInline
          preload="auto"
          onTimeUpdate={onAdTimeUpdate}
          onLoadedMetadata={onAdLoadedMetadata}
          onEnded={onAdEnded}
          onError={onAdError}
          className={`absolute inset-0 z-10 h-full w-full bg-black object-contain transition-opacity duration-200 ${
            isAdPhase ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        />

        {/* Loading VAST Overlay */}
        {phase === 'loading-ad' && (
          <div
            data-testid="ad-loading-overlay"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/85 backdrop-blur-xs"
          >
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-amber-400" />
            <p className="mt-3 text-sm font-medium text-slate-200">Resolving VAST ad tag...</p>
            <p className="mt-1 text-xs text-slate-400">Checking InLine and Wrapper creatives</p>
          </div>
        )}

        {/* Active Linear Ad HUD Overlay */}
        {isAdPhase && activeAd && (
          <div data-testid="ad-overlay" className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-4 bg-gradient-to-b from-black/80 via-black/35 to-transparent p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-100">
                <span className="font-semibold text-amber-400">Ad</span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="font-medium text-white">{activeSlotLabel}</span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-200" data-testid="ad-countdown">
                  {formatTimecode(adRemaining)} remaining
                </span>
                {selectedMediaFile?.width && selectedMediaFile?.height && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {selectedMediaFile.width}×{selectedMediaFile.height}
                    </span>
                  </>
                )}
              </div>

              {activeAd.clickThrough && (
                <a
                  href={activeAd.clickThrough}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onAdClickThrough}
                  data-testid="ad-clickthrough-link"
                  className="pointer-events-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 whitespace-nowrap shrink-0"
                >
                  <span>Visit Advertiser</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            <div className="flex items-end justify-between gap-4 bg-gradient-to-t from-black/85 via-black/30 to-transparent p-4">
              <div className="text-xs text-slate-300">
                <span>{activeAd.adSystem}</span>
                <span aria-hidden="true" className="mx-1.5 text-slate-500">
                  ·
                </span>
                <span className="font-mono tabular-nums">ID {activeAd.id}</span>
              </div>
            </div>
          </div>
        )}

        {/* Idle / Ended Center Overlay */}
        {(phase === 'idle' || phase === 'ended') && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/80 backdrop-blur-xs">
            {phase === 'idle' ? (
              <button
                type="button"
                onClick={onTogglePlay}
                data-testid="center-play-button"
                aria-label="Play video with VAST ads"
                className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>
                  {placement === 'preroll' || placement === 'all'
                    ? 'Play Video with VAST Ad'
                    : 'Play Video'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onReplay}
                data-testid="center-replay-button"
                aria-label="Replay video and reset ad breaks"
                className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-slate-900/95 border border-slate-700 px-6 py-3 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Replay Video &amp; Ad Breaks</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Custom Player Control Bar */}
      <div className="border-t border-slate-800 bg-[#0F1523] px-4 py-3">
        {/* Progress / Scrub Bar with Ad Cue Markers */}
        <div className="relative mb-3 flex items-center">
          <div className="relative h-2 w-full rounded-full bg-slate-800">
            {/* Active progress fill */}
            <div
              className={`h-full rounded-full transition-[width] duration-100 ${
                isAdPhase ? 'bg-amber-500' : 'bg-blue-500'
              }`}
              style={{ width: `${isAdPhase ? adPct : contentPct}%` }}
            />

            {/* Ad Cue Markers (only on main content timeline) */}
            {!isAdPhase && showPrerollMarker && (
              <span
                title={`Pre-roll ad (${playedSlots.has('preroll') ? 'played' : 'scheduled'})`}
                className={`pointer-events-none absolute top-1/2 left-0.5 h-3 w-1.5 -translate-y-1/2 rounded-xs ${
                  playedSlots.has('preroll') ? 'bg-slate-500' : 'bg-amber-400'
                }`}
              />
            )}
            {!isAdPhase && showMidrollMarker && (
              <span
                title={`Mid-roll ad at ${formatTimecode(midrollAtSeconds)} (${
                  playedSlots.has('midroll') ? 'played' : 'scheduled'
                })`}
                style={{ left: `${midrollPct}%` }}
                className={`pointer-events-none absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-xs ${
                  playedSlots.has('midroll') ? 'bg-slate-500' : 'bg-amber-400'
                }`}
              />
            )}
            {!isAdPhase && showPostrollMarker && (
              <span
                title={`Post-roll ad (${playedSlots.has('postroll') ? 'played' : 'scheduled'})`}
                className={`pointer-events-none absolute top-1/2 right-0.5 h-3 w-1.5 -translate-y-1/2 rounded-xs ${
                  playedSlots.has('postroll') ? 'bg-slate-500' : 'bg-amber-400'
                }`}
              />
            )}
          </div>

          <input
            type="range"
            aria-label={isAdPhase ? 'Ad progress' : 'Seek main video timeline'}
            min={0}
            max={isAdPhase ? Math.max(effectiveAdDuration, 1) : Math.max(contentDuration, 1)}
            step={0.1}
            value={isAdPhase ? adCurrentTime : contentCurrentTime}
            disabled={isAdPhase || phase === 'loading-ad'}
            onChange={(e) => onSeekContent(Number(e.target.value))}
            className={`absolute inset-0 h-5 w-full opacity-0 ${
              isAdPhase ? 'cursor-not-allowed' : 'cursor-pointer'
            }`}
          />
        </div>

        {/* Bottom Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={phase === 'loading-ad'}
              aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
              data-testid="play-pause-button"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-slate-800 px-3 text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              )}
            </button>

            <div className="font-mono text-xs text-slate-300 tabular-nums" data-testid="player-timecode">
              {isAdPhase ? (
                <span>
                  <span className="text-amber-400">AD</span> {formatTimecode(adCurrentTime)} /{' '}
                  {formatTimecode(effectiveAdDuration)}
                </span>
              ) : (
                <span>
                  {formatTimecode(contentCurrentTime)} / {formatTimecode(contentDuration)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              data-testid="mute-button"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="hidden w-20 accent-blue-500 sm:block"
            />

            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              data-testid="fullscreen-button"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 transition-colors hover:bg-slate-800"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
