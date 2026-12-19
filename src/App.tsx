import { useCallback, useEffect, useRef, useState } from 'react';
import { VideoStage, type PlayerPhase } from './components/VideoStage';
import { WorkbenchPanel, type WorkbenchTab } from './components/WorkbenchPanel';
import { fireVastBeacon, resolveVastFromRawXml, resolveVastFromUrl } from './vast/loader';
import {
  formatTimecode,
  getNewlyTriggeredQuartiles,
  replaceVastErrorMacro,
  selectBestMediaFile,
} from './vast/parser';
import {
  DEMO_INLINE_VAST_XML,
  getDefaultSampleVideoUrl,
  USER_VAST_TAG_URL,
} from './vast/presets';
import type {
  AdLogEntry,
  AdPlacement,
  VastAd,
  VastMediaFile,
  VastQuartileEvent,
} from './vast/types';

function nowTimestamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentVideoRef = useRef<HTMLVideoElement | null>(null);
  const adVideoRef = useRef<HTMLVideoElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkbenchTab>('configure');
  const [vastSourceMode, setVastSourceMode] = useState<'url' | 'xml'>('url');
  const [vastUrlInput, setVastUrlInput] = useState<string>(USER_VAST_TAG_URL);
  const [rawXmlInput, setRawXmlInput] = useState<string>(DEMO_INLINE_VAST_XML);

  const [isResolvingVast, setIsResolvingVast] = useState<boolean>(false);
  const [vastFetchMethod, setVastFetchMethod] = useState<'direct' | 'proxy' | 'inline-xml' | null>(null);
  const [vastError, setVastError] = useState<string | null>(null);
  const [resolvedAd, setResolvedAd] = useState<VastAd | null>(null);
  const [resolvedXml, setResolvedXml] = useState<string>('');
  const [selectedMediaFile, setSelectedMediaFile] = useState<VastMediaFile | null>(null);

  const [placement, setPlacement] = useState<AdPlacement>('preroll');
  const [midrollAtSeconds, setMidrollAtSeconds] = useState<number>(8);

  const [videoSrc, setVideoSrc] = useState<string>(() => getDefaultSampleVideoUrl());
  const [videoUrlInput, setVideoUrlInput] = useState<string>(() => getDefaultSampleVideoUrl());
  const [activeVideoLabel, setActiveVideoLabel] = useState<string>('Sample Feature Stream');

  const [phase, setPhase] = useState<PlayerPhase>('idle');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.85);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const [contentCurrentTime, setContentCurrentTime] = useState<number>(0);
  const [contentDuration, setContentDuration] = useState<number>(0);
  const [adCurrentTime, setAdCurrentTime] = useState<number>(0);
  const [adDuration, setAdDuration] = useState<number>(0);

  const [activeAd, setActiveAd] = useState<VastAd | null>(null);
  const [activeSlot, setActiveSlot] = useState<'preroll' | 'midroll' | 'postroll'>('preroll');
  const [playedSlots, setPlayedSlots] = useState<Set<string>>(() => new Set());
  const [logs, setLogs] = useState<AdLogEntry[]>([]);

  const firedQuartilesRef = useRef<Set<VastQuartileEvent>>(new Set());
  const phaseRef = useRef<PlayerPhase>('idle');
  const playedSlotsRef = useRef<Set<string>>(new Set());
  const activeSlotRef = useRef<'preroll' | 'midroll' | 'postroll'>('preroll');

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    playedSlotsRef.current = playedSlots;
  }, [playedSlots]);

  useEffect(() => {
    activeSlotRef.current = activeSlot;
  }, [activeSlot]);

  const appendLog = useCallback(
    (entry: Omit<AdLogEntry, 'id' | 'timestamp'>) => {
      setLogs((prev) => [
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowTimestamp(),
        },
        ...prev.slice(0, 149),
      ]);
    },
    [],
  );

  const pickPlayableMedia = useCallback((ad: VastAd): VastMediaFile | null => {
    const probe = adVideoRef.current ?? document.createElement('video');
    return selectBestMediaFile(
      ad.mediaFiles,
      (type, codec) => {
        const query = codec ? `${type}; codecs="${codec}"` : type;
        const withCodec = probe.canPlayType(query);
        if (withCodec) return withCodec;
        return probe.canPlayType(type);
      },
      720,
    );
  }, []);

  const resolveCurrentVast = useCallback(
    async (
      modeOverride?: 'url' | 'xml',
      urlOverride?: string,
      xmlOverride?: string,
    ): Promise<{ ad: VastAd | null; media: VastMediaFile | null }> => {
      const mode = modeOverride ?? vastSourceMode;
      const targetUrl = (urlOverride ?? vastUrlInput).trim();
      const targetXml = (xmlOverride ?? rawXmlInput).trim();

      setIsResolvingVast(true);
      setVastError(null);

      try {
        const result =
          mode === 'url'
            ? await resolveVastFromUrl(targetUrl)
            : await resolveVastFromRawXml(targetXml);

        setResolvedXml(result.rawXml);
        setVastFetchMethod(result.fetchMethod);

        if (!result.ad) {
          setResolvedAd(null);
          setSelectedMediaFile(null);
          const msg = 'VAST endpoint returned an empty response (no-fill).';
          setVastError(msg);
          appendLog({
            event: 'vast-empty',
            slot: 'resolver',
            status: 'warning',
            detail: msg,
            url: mode === 'url' ? targetUrl : undefined,
          });
          return { ad: null, media: null };
        }

        const media = pickPlayableMedia(result.ad);
        setResolvedAd(result.ad);
        setSelectedMediaFile(media);

        appendLog({
          event: 'vast-resolved',
          slot: 'resolver',
          status: 'resolved',
          detail: `Parsed ${result.ad.adSystem} (Ad ${result.ad.id}, ${result.ad.mediaFiles.length} media renditions via ${result.fetchMethod}).`,
          url: mode === 'url' ? targetUrl : undefined,
        });

        return { ad: result.ad, media };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to fetch VAST tag.';
        setVastError(message);
        appendLog({
          event: 'vast-error',
          slot: 'resolver',
          status: 'error',
          detail: message,
          url: mode === 'url' ? targetUrl : undefined,
        });
        return { ad: null, media: null };
      } finally {
        setIsResolvingVast(false);
      }
    },
    [appendLog, pickPlayableMedia, rawXmlInput, vastSourceMode, vastUrlInput],
  );

  // Resolve the user's pre-loaded VAST tag on first mount
  useEffect(() => {
    void resolveCurrentVast('url', USER_VAST_TAG_URL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync volume & mute across both video elements
  useEffect(() => {
    const contentEl = contentVideoRef.current;
    const adEl = adVideoRef.current;
    if (contentEl) {
      contentEl.muted = isMuted;
      contentEl.volume = volume;
    }
    if (adEl) {
      adEl.muted = isMuted;
      adEl.volume = volume;
    }
  }, [isMuted, volume]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Clean up local file object URLs on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const fireBeaconsForEvent = useCallback(
    (ad: VastAd, eventName: string, slot: string) => {
      if (eventName === 'impression') {
        ad.impressions.forEach((url) => {
          fireVastBeacon(url);
          appendLog({
            event: 'impression',
            slot,
            status: 'fired',
            detail: 'Fired VAST Impression beacon.',
            url,
          });
        });
        return;
      }

      if (eventName === 'click') {
        ad.clickTrackings.forEach((url) => {
          fireVastBeacon(url);
          appendLog({
            event: 'clickTracking',
            slot,
            status: 'fired',
            detail: 'Fired VAST ClickTracking beacon.',
            url,
          });
        });
        return;
      }

      const matching = ad.trackingEvents.filter(
        (t) => t.event.toLowerCase() === eventName.toLowerCase(),
      );
      matching.forEach((t) => {
        fireVastBeacon(t.url);
        appendLog({
          event: t.event,
          slot,
          status: 'fired',
          detail: `Fired linear "${t.event}" tracking beacon.`,
          url: t.url,
        });
      });

      if (matching.length === 0) {
        appendLog({
          event: eventName,
          slot,
          status: 'resolved',
          detail: `Reached "${eventName}" milestone (no tracking URL defined in VAST XML for this event).`,
        });
      }
    },
    [appendLog],
  );

  const resumeMainContent = useCallback(
    async (fromStart = false) => {
      const contentEl = contentVideoRef.current;
      const adEl = adVideoRef.current;
      if (adEl) {
        adEl.pause();
        adEl.removeAttribute('src');
        adEl.load();
      }
      setActiveAd(null);
      setAdCurrentTime(0);
      setAdDuration(0);

      if (!contentEl) {
        setPhase('idle');
        setIsPlaying(false);
        return;
      }

      if (fromStart) {
        contentEl.currentTime = 0;
      }

      setPhase('playing-content');
      try {
        await contentEl.play();
        setIsPlaying(true);
      } catch {
        // Autoplay with audio might be blocked if not triggered by direct click; retry muted
        contentEl.muted = true;
        setIsMuted(true);
        try {
          await contentEl.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
    },
    [],
  );

  const finishAdPlayback = useCallback(
    (skipped: boolean) => {
      const currentAd = activeAd;
      const slot = activeSlotRef.current;
      if (currentAd) {
        if (skipped) {
          fireBeaconsForEvent(currentAd, 'skip', slot);
        } else if (!firedQuartilesRef.current.has('complete')) {
          firedQuartilesRef.current.add('complete');
          fireBeaconsForEvent(currentAd, 'complete', slot);
        }
      }

      if (slot === 'postroll') {
        const adEl = adVideoRef.current;
        if (adEl) {
          adEl.pause();
          adEl.removeAttribute('src');
          adEl.load();
        }
        setActiveAd(null);
        setPhase('ended');
        setIsPlaying(false);
        return;
      }

      void resumeMainContent(false);
    },
    [activeAd, fireBeaconsForEvent, resumeMainContent],
  );

  const startAdBreak = useCallback(
    async (slot: 'preroll' | 'midroll' | 'postroll', forceReplay = false) => {
      if (!forceReplay && playedSlotsRef.current.has(slot)) {
        return;
      }

      const contentEl = contentVideoRef.current;
      if (contentEl && !contentEl.paused) {
        contentEl.pause();
      }

      setPlayedSlots((prev) => {
        const next = new Set(prev);
        next.add(slot);
        return next;
      });
      setActiveSlot(slot);
      activeSlotRef.current = slot;
      setPhase('loading-ad');
      phaseRef.current = 'loading-ad';

      let adToPlay = resolvedAd;
      let mediaToPlay = selectedMediaFile;

      if (!adToPlay || !mediaToPlay) {
        const resolved = await resolveCurrentVast();
        adToPlay = resolved.ad;
        mediaToPlay = resolved.media;
      }

      if (!adToPlay || !mediaToPlay) {
        appendLog({
          event: 'fallback',
          slot,
          status: 'warning',
          detail: 'No playable VAST creative available; continuing directly to main video.',
        });
        if (slot === 'postroll') {
          setPhase('ended');
          setIsPlaying(false);
        } else {
          await resumeMainContent(false);
        }
        return;
      }

      const adEl = adVideoRef.current;
      if (!adEl) {
        await resumeMainContent(false);
        return;
      }

      firedQuartilesRef.current = new Set();
      setActiveAd(adToPlay);
      setAdCurrentTime(0);
      setAdDuration(adToPlay.durationSeconds ?? 0);

      adEl.src = mediaToPlay.url;
      adEl.muted = isMuted;
      adEl.volume = volume;

      setPhase('playing-ad');
      phaseRef.current = 'playing-ad';

      try {
        await adEl.play();
        setIsPlaying(true);
        fireBeaconsForEvent(adToPlay, 'impression', slot);
      } catch {
        // Try muted playback if unmuted autoplay was rejected
        adEl.muted = true;
        setIsMuted(true);
        try {
          await adEl.play();
          setIsPlaying(true);
          fireBeaconsForEvent(adToPlay, 'impression', slot);
          appendLog({
            event: 'autoplay-muted',
            slot,
            status: 'warning',
            detail: 'Browser autoplay policy muted audio to start linear ad playback.',
          });
        } catch (playErr) {
          const msg = playErr instanceof Error ? playErr.message : 'Ad media playback failed';
          adToPlay.errors.forEach((errUrl) => fireVastBeacon(replaceVastErrorMacro(errUrl, 400)));
          appendLog({
            event: 'ad-media-error',
            slot,
            status: 'error',
            detail: `${msg}. Falling back to main video.`,
            url: mediaToPlay.url,
          });
          if (slot === 'postroll') {
            setActiveAd(null);
            setPhase('ended');
            setIsPlaying(false);
          } else {
            await resumeMainContent(false);
          }
        }
      }
    },
    [
      appendLog,
      fireBeaconsForEvent,
      isMuted,
      resolveCurrentVast,
      resolvedAd,
      resumeMainContent,
      selectedMediaFile,
      volume,
    ],
  );

  const handleTogglePlay = useCallback(() => {
    if (phase === 'loading-ad') return;

    if (phase === 'playing-ad') {
      const adEl = adVideoRef.current;
      if (!adEl) return;
      if (adEl.paused) {
        void adEl.play();
        setIsPlaying(true);
        if (activeAd) fireBeaconsForEvent(activeAd, 'resume', activeSlot);
      } else {
        adEl.pause();
        setIsPlaying(false);
        if (activeAd) fireBeaconsForEvent(activeAd, 'pause', activeSlot);
      }
      return;
    }

    if (phase === 'idle') {
      if ((placement === 'preroll' || placement === 'all') && !playedSlots.has('preroll')) {
        void startAdBreak('preroll');
      } else {
        void resumeMainContent(false);
      }
      return;
    }

    if (phase === 'ended') {
      setPlayedSlots(new Set());
      if (placement === 'preroll' || placement === 'all') {
        void startAdBreak('preroll', true);
      } else {
        void resumeMainContent(true);
      }
      return;
    }

    const contentEl = contentVideoRef.current;
    if (!contentEl) return;
    if (contentEl.paused) {
      void contentEl.play();
      setIsPlaying(true);
    } else {
      contentEl.pause();
      setIsPlaying(false);
    }
  }, [
    activeAd,
    activeSlot,
    fireBeaconsForEvent,
    phase,
    placement,
    playedSlots,
    resumeMainContent,
    startAdBreak,
  ]);

  const handleReplay = useCallback(() => {
    const contentEl = contentVideoRef.current;
    if (contentEl) {
      contentEl.currentTime = 0;
    }
    setContentCurrentTime(0);
    setPlayedSlots(new Set());
    playedSlotsRef.current = new Set();

    if (placement === 'preroll' || placement === 'all') {
      void startAdBreak('preroll', true);
    } else {
      void resumeMainContent(true);
    }
  }, [placement, resumeMainContent, startAdBreak]);

  const handleContentTimeUpdate = () => {
    const contentEl = contentVideoRef.current;
    if (!contentEl) return;
    setContentCurrentTime(contentEl.currentTime);

    if (
      phaseRef.current === 'playing-content' &&
      (placement === 'midroll' || placement === 'all') &&
      !playedSlotsRef.current.has('midroll') &&
      contentEl.currentTime >= midrollAtSeconds
    ) {
      void startAdBreak('midroll');
    }
  };

  const handleContentEnded = () => {
    if (
      (placement === 'postroll' || placement === 'all') &&
      !playedSlotsRef.current.has('postroll')
    ) {
      void startAdBreak('postroll');
      return;
    }
    setPhase('ended');
    setIsPlaying(false);
  };

  const handleAdTimeUpdate = () => {
    const adEl = adVideoRef.current;
    if (!adEl || phaseRef.current !== 'playing-ad') return;
    const cur = adEl.currentTime;
    const dur =
      Number.isFinite(adEl.duration) && adEl.duration > 0
        ? adEl.duration
        : activeAd?.durationSeconds ?? 0;

    setAdCurrentTime(cur);
    if (dur > 0) setAdDuration(dur);

    if (activeAd && dur > 0) {
      const newlyTriggered = getNewlyTriggeredQuartiles(cur, dur, firedQuartilesRef.current);
      newlyTriggered.forEach((evt) => {
        firedQuartilesRef.current.add(evt);
        fireBeaconsForEvent(activeAd, evt, activeSlotRef.current);
      });
    }
  };

  const handleAdError = () => {
    if (phaseRef.current !== 'playing-ad') return;
    if (activeAd) {
      activeAd.errors.forEach((url) => fireVastBeacon(replaceVastErrorMacro(url, 400)));
      appendLog({
        event: 'ad-playback-error',
        slot: activeSlotRef.current,
        status: 'error',
        detail: 'Selected MediaFile failed to decode or load; resuming main video.',
        url: selectedMediaFile?.url,
      });
    }
    if (activeSlotRef.current === 'postroll') {
      setActiveAd(null);
      setPhase('ended');
      setIsPlaying(false);
    } else {
      void resumeMainContent(false);
    }
  };

  const handleToggleFullscreen = () => {
    const stage = stageRef.current;
    if (!stage) return;
    if (!document.fullscreenElement) {
      void stage.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleApplyVideoUrl = () => {
    const cleaned = videoUrlInput.trim();
    if (!cleaned) return;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setVideoSrc(cleaned);
    setActiveVideoLabel(cleaned.replace(/^https?:\/\//, '').slice(0, 36));
    setPlayedSlots(new Set());
    setPhase('idle');
    setIsPlaying(false);
    setContentCurrentTime(0);
    appendLog({
      event: 'video-loaded',
      slot: 'player',
      status: 'resolved',
      detail: 'Loaded custom main video source URL.',
      url: cleaned,
    });
  };

  const handleUploadVideoFile = (file: File) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const objUrl = URL.createObjectURL(file);
    objectUrlRef.current = objUrl;
    setVideoSrc(objUrl);
    setVideoUrlInput('');
    setActiveVideoLabel(`Local file: ${file.name}`);
    setPlayedSlots(new Set());
    setPhase('idle');
    setIsPlaying(false);
    setContentCurrentTime(0);
    appendLog({
      event: 'video-loaded',
      slot: 'player',
      status: 'resolved',
      detail: `Loaded local video file "${file.name}" (${Math.round(file.size / 1024)} KB).`,
    });
  };

  const handleResetSampleVideo = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    const sample = getDefaultSampleVideoUrl();
    setVideoSrc(sample);
    setVideoUrlInput(sample);
    setActiveVideoLabel('Sample Feature Stream');
    setPlayedSlots(new Set());
    setPhase('idle');
    setIsPlaying(false);
    setContentCurrentTime(0);
  };

  const slotSummaryText =
    placement === 'preroll'
      ? 'Pre-roll at 00:00'
      : placement === 'midroll'
        ? `Mid-roll at ${formatTimecode(midrollAtSeconds)}`
        : placement === 'postroll'
          ? 'Post-roll on end'
          : `Pre-roll · Mid-roll (${formatTimecode(midrollAtSeconds)}) · Post-roll`;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-slate-800/80 bg-[#0B0F17]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            VASTframe
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => setActiveTab('configure')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'configure' ? 'text-white' : 'hover:text-slate-200'
              }`}
            >
              Setup
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('inspector')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'inspector' ? 'text-white' : 'hover:text-slate-200'
              }`}
            >
              VAST Inspector
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'events' ? 'text-white' : 'hover:text-slate-200'
              }`}
            >
              Event Log
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('embed')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'embed' ? 'text-white' : 'hover:text-slate-200'
              }`}
            >
              Embed Code
            </button>
          </nav>

          <button
            type="button"
            onClick={() => void startAdBreak('preroll', true)}
            data-testid="header-play-vast-button"
            className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            Play VAST Ad
          </button>
        </div>
      </header>

      {/* Main 1440px Workspace */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl text-balance">
              VAST Video Ad Player &amp; Tag Workbench
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Test pre-roll, mid-roll, and post-roll VAST 3.0 creatives inside your video stream with live beacon tracking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{slotSummaryText}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {selectedMediaFile
                ? `${selectedMediaFile.width ?? '?'}×${selectedMediaFile.height ?? '?'} ${selectedMediaFile.type.replace('video/', '')}`
                : 'No media selected'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Dominant Left Column: Video Player Stage + Summary */}
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            <VideoStage
              stageRef={stageRef}
              contentVideoRef={contentVideoRef}
              adVideoRef={adVideoRef}
              videoSrc={videoSrc}
              phase={phase}
              isPlaying={isPlaying}
              isMuted={isMuted}
              volume={volume}
              isFullscreen={isFullscreen}
              contentCurrentTime={contentCurrentTime}
              contentDuration={contentDuration}
              adCurrentTime={adCurrentTime}
              adDuration={adDuration}
              activeAd={activeAd}
              activeSlotLabel={
                activeSlot === 'preroll'
                  ? 'Pre-roll'
                  : activeSlot === 'midroll'
                    ? 'Mid-roll'
                    : 'Post-roll'
              }
              selectedMediaFile={selectedMediaFile}
              placement={placement}
              midrollAtSeconds={midrollAtSeconds}
              playedSlots={playedSlots}
              onTogglePlay={handleTogglePlay}
              onSeekContent={(seconds) => {
                if (contentVideoRef.current && phase !== 'playing-ad') {
                  contentVideoRef.current.currentTime = seconds;
                  setContentCurrentTime(seconds);
                }
              }}
              onToggleMute={() => setIsMuted((prev) => !prev)}
              onVolumeChange={(val) => {
                setVolume(val);
                if (val > 0 && isMuted) setIsMuted(false);
                if (val === 0) setIsMuted(true);
              }}
              onToggleFullscreen={handleToggleFullscreen}
              onSkipAd={() => finishAdPlayback(true)}
              onAdClickThrough={() => {
                if (activeAd) {
                  fireBeaconsForEvent(activeAd, 'click', activeSlot);
                }
              }}
              onReplay={handleReplay}
              onContentTimeUpdate={handleContentTimeUpdate}
              onContentLoadedMetadata={() => {
                if (contentVideoRef.current) {
                  setContentDuration(contentVideoRef.current.duration || 0);
                }
              }}
              onContentPlay={() => {
                if (phaseRef.current === 'idle') {
                  setPhase('playing-content');
                }
                setIsPlaying(true);
              }}
              onContentPause={() => {
                if (phaseRef.current === 'playing-content') {
                  setIsPlaying(false);
                }
              }}
              onContentEnded={handleContentEnded}
              onContentError={() => {
                appendLog({
                  event: 'content-error',
                  slot: 'player',
                  status: 'error',
                  detail: 'Main video source failed to load or decode.',
                  url: videoSrc,
                });
              }}
              onAdTimeUpdate={handleAdTimeUpdate}
              onAdLoadedMetadata={() => {
                if (adVideoRef.current && Number.isFinite(adVideoRef.current.duration)) {
                  setAdDuration(adVideoRef.current.duration);
                }
              }}
              onAdEnded={() => finishAdPlayback(false)}
              onAdError={handleAdError}
            />

            {/* Clean Strip Under Player */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#121826] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-300">
                <span className="font-medium text-white">Playback Status:</span>
                <span data-testid="status-summary-text">
                  {phase === 'idle' && 'Ready to play'}
                  {phase === 'loading-ad' && 'Resolving VAST tag'}
                  {phase === 'playing-ad' && `Playing ${activeSlot} ad`}
                  {phase === 'playing-content' && 'Playing main video'}
                  {phase === 'ended' && 'Playback finished'}
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="text-slate-400">
                  {resolvedAd
                    ? `VAST ${resolvedAd.adSystem} (${resolvedAd.durationRaw || 'Linear'})`
                    : vastError
                      ? 'VAST unavailable'
                      : 'Loading VAST tag'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {phase === 'playing-ad' && (
                  <button
                    type="button"
                    onClick={() => finishAdPlayback(true)}
                    data-testid="force-skip-test-button"
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
                  >
                    Skip to Video (Test)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleReplay}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Reset Timeline
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Workbench Panel */}
          <div className="lg:col-span-5 xl:col-span-4">
            <WorkbenchPanel
              activeTab={activeTab}
              onTabChange={setActiveTab}
              vastSourceMode={vastSourceMode}
              onVastSourceModeChange={setVastSourceMode}
              vastUrlInput={vastUrlInput}
              onVastUrlInputChange={setVastUrlInput}
              rawXmlInput={rawXmlInput}
              onRawXmlInputChange={setRawXmlInput}
              onResolveVast={() => void resolveCurrentVast()}
              onLoadUserTagPreset={() => {
                setVastSourceMode('url');
                setVastUrlInput(USER_VAST_TAG_URL);
                void resolveCurrentVast('url', USER_VAST_TAG_URL);
              }}
              onLoadDemoPreset={() => {
                setVastSourceMode('xml');
                setRawXmlInput(DEMO_INLINE_VAST_XML);
                void resolveCurrentVast('xml', undefined, DEMO_INLINE_VAST_XML);
              }}
              isResolvingVast={isResolvingVast}
              vastFetchMethod={vastFetchMethod}
              vastError={vastError}
              resolvedAd={resolvedAd}
              resolvedXml={resolvedXml}
              selectedMediaFile={selectedMediaFile}
              onSelectMediaFile={(mf) => {
                setSelectedMediaFile(mf);
                appendLog({
                  event: 'media-override',
                  slot: 'inspector',
                  status: 'resolved',
                  detail: `Selected ${mf.width ?? '?'}×${mf.height ?? '?'} ${mf.type} rendition.`,
                  url: mf.url,
                });
              }}
              placement={placement}
              onPlacementChange={setPlacement}
              midrollAtSeconds={midrollAtSeconds}
              onMidrollAtSecondsChange={setMidrollAtSeconds}
              videoUrlInput={videoUrlInput}
              onVideoUrlInputChange={setVideoUrlInput}
              onApplyVideoUrl={handleApplyVideoUrl}
              onUploadVideoFile={handleUploadVideoFile}
              onResetSampleVideo={handleResetSampleVideo}
              activeVideoLabel={activeVideoLabel}
              onTriggerAdBreak={(slot) => void startAdBreak(slot, true)}
              logs={logs}
              onClearLogs={() => setLogs([])}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
