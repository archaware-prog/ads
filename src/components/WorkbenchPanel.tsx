import { useState } from 'react';
import { Check, Copy, Play, RefreshCw, Trash2, Upload } from 'lucide-react';
import { buildVastEmbedCode, formatTimecode } from '../vast/parser';
import type { AdLogEntry, AdPlacement, VastAd, VastMediaFile } from '../vast/types';

export type WorkbenchTab = 'configure' | 'inspector' | 'events' | 'embed';

interface WorkbenchPanelProps {
  activeTab: WorkbenchTab;
  onTabChange: (tab: WorkbenchTab) => void;
  vastSourceMode: 'url' | 'xml';
  onVastSourceModeChange: (mode: 'url' | 'xml') => void;
  vastUrlInput: string;
  onVastUrlInputChange: (val: string) => void;
  rawXmlInput: string;
  onRawXmlInputChange: (val: string) => void;
  onResolveVast: () => void;
  onLoadUserTagPreset: () => void;
  onLoadDemoPreset: () => void;
  isResolvingVast: boolean;
  vastFetchMethod: 'direct' | 'proxy' | 'inline-xml' | null;
  vastError: string | null;
  resolvedAd: VastAd | null;
  resolvedXml: string;
  selectedMediaFile: VastMediaFile | null;
  onSelectMediaFile: (mf: VastMediaFile) => void;
  placement: AdPlacement;
  onPlacementChange: (p: AdPlacement) => void;
  midrollAtSeconds: number;
  onMidrollAtSecondsChange: (sec: number) => void;
  videoUrlInput: string;
  onVideoUrlInputChange: (val: string) => void;
  onApplyVideoUrl: () => void;
  onUploadVideoFile: (file: File) => void;
  onResetSampleVideo: () => void;
  activeVideoLabel: string;
  onTriggerAdBreak: (slot: 'preroll' | 'midroll' | 'postroll') => void;
  logs: AdLogEntry[];
  onClearLogs: () => void;
}

export function WorkbenchPanel({
  activeTab,
  onTabChange,
  vastSourceMode,
  onVastSourceModeChange,
  vastUrlInput,
  onVastUrlInputChange,
  rawXmlInput,
  onRawXmlInputChange,
  onResolveVast,
  onLoadUserTagPreset,
  onLoadDemoPreset,
  isResolvingVast,
  vastFetchMethod,
  vastError,
  resolvedAd,
  resolvedXml,
  selectedMediaFile,
  onSelectMediaFile,
  placement,
  onPlacementChange,
  midrollAtSeconds,
  onMidrollAtSecondsChange,
  videoUrlInput,
  onVideoUrlInputChange,
  onApplyVideoUrl,
  onUploadVideoFile,
  onResetSampleVideo,
  activeVideoLabel,
  onTriggerAdBreak,
  logs,
  onClearLogs,
}: WorkbenchPanelProps) {
  const [logFilter, setLogFilter] = useState<'all' | 'beacons' | 'errors'>('all');
  const [copiedKey, setCopiedKey] = useState<'xml' | 'embed' | null>(null);

  const filteredLogs = logs.filter((entry) => {
    if (logFilter === 'beacons') return entry.status === 'fired';
    if (logFilter === 'errors') return entry.status === 'error' || entry.status === 'warning';
    return true;
  });

  const embedCode = buildVastEmbedCode({
    vastUrl: vastUrlInput.trim() || 'https://funny-tooth.com/...',
    videoUrl: activeVideoLabel.startsWith('Local file:') ? '/sample-video.mp4' : videoUrlInput.trim() || '/sample-video.mp4',
    placement,
    midrollAtSeconds,
  });

  const copyText = async (key: 'xml' | 'embed', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <aside
      aria-label="VAST Player Configuration and Inspector"
      className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#121826]"
    >
      {/* Segmented Tab Bar */}
      <div
        role="tablist"
        aria-label="Workbench sections"
        className="grid grid-cols-4 gap-1 border-b border-slate-800 bg-[#0F1523] p-1.5"
      >
        {(
          [
            { id: 'configure', label: 'Configure' },
            { id: 'inspector', label: 'VAST & Media' },
            { id: 'events', label: `Events (${logs.length})` },
            { id: 'embed', label: 'Embed' },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => onTabChange(tab.id)}
              data-testid={`tab-${tab.id}`}
              className={`min-h-[38px] rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 truncate ${
                selected
                  ? 'bg-slate-800 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-5">
        {activeTab === 'configure' && (
          <div className="space-y-6">
            {/* VAST Tag Configuration */}
            <section aria-labelledby="vast-source-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="vast-source-heading" className="text-sm font-semibold text-white">
                  VAST Ad Tag
                </h2>
                <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => onVastSourceModeChange('url')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      vastSourceMode === 'url' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Tag URL
                  </button>
                  <button
                    type="button"
                    onClick={() => onVastSourceModeChange('xml')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      vastSourceMode === 'xml' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Raw XML
                  </button>
                </div>
              </div>

              {vastSourceMode === 'url' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onResolveVast();
                  }}
                  className="space-y-2.5"
                >
                  <label htmlFor="vast-url-input" className="sr-only">
                    VAST XML Tag URL
                  </label>
                  <input
                    id="vast-url-input"
                    type="url"
                    value={vastUrlInput}
                    onChange={(e) => onVastUrlInputChange(e.target.value)}
                    placeholder="https://example.com/vast.xml"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={isResolvingVast}
                      data-testid="resolve-vast-button"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isResolvingVast ? 'animate-spin' : ''}`} aria-hidden="true" />
                      <span>{isResolvingVast ? 'Resolving...' : 'Fetch VAST'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onLoadUserTagPreset}
                      data-testid="preset-user-vast"
                      className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Your Tag
                    </button>
                    <button
                      type="button"
                      onClick={onLoadDemoPreset}
                      data-testid="preset-demo-vast"
                      className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      Local Demo Ad
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <label htmlFor="vast-raw-xml" className="sr-only">
                    Raw VAST XML Document
                  </label>
                  <textarea
                    id="vast-raw-xml"
                    rows={5}
                    value={rawXmlInput}
                    onChange={(e) => onRawXmlInputChange(e.target.value)}
                    placeholder="<VAST version=&quot;3.0&quot;>...</VAST>"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={onResolveVast}
                    disabled={isResolvingVast}
                    data-testid="parse-raw-xml-button"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <span>Parse VAST XML</span>
                  </button>
                </div>
              )}

              {vastError && (
                <p role="alert" className="text-xs font-medium text-red-400">
                  {vastError}
                </p>
              )}
              {!vastError && resolvedAd && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span className="font-semibold text-emerald-400">Ready</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>{resolvedAd.adSystem}</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums">
                    {resolvedAd.durationRaw || '00:00'}
                  </span>
                  {vastFetchMethod && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-400">via {vastFetchMethod}</span>
                    </>
                  )}
                </div>
              )}
            </section>

            <hr className="border-slate-800/80" />

            {/* Ad Placement Schedule */}
            <section aria-labelledby="ad-placement-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="ad-placement-heading" className="text-sm font-semibold text-white">
                  Ad Break Placement
                </h2>
                <span className="text-xs text-slate-400">Shown as markers on timeline</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {(
                  [
                    { id: 'preroll', label: 'Pre-roll' },
                    { id: 'midroll', label: 'Mid-roll' },
                    { id: 'postroll', label: 'Post-roll' },
                    { id: 'all', label: 'All Breaks' },
                  ] as const
                ).map((item) => {
                  const active = placement === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onPlacementChange(item.id)}
                      data-testid={`placement-${item.id}`}
                      className={`min-h-[40px] rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                          : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {(placement === 'midroll' || placement === 'all') && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="midroll-cue-input" className="text-xs text-slate-300">
                    Mid-roll cue offset (seconds)
                  </label>
                  <input
                    id="midroll-cue-input"
                    type="number"
                    min={1}
                    max={3600}
                    value={midrollAtSeconds}
                    onChange={(e) => onMidrollAtSecondsChange(Math.max(1, Number(e.target.value) || 1))}
                    className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-right font-mono text-xs text-slate-100 tabular-nums focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onTriggerAdBreak('preroll')}
                  data-testid="trigger-preroll-button"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  <span>Test Pre-roll</span>
                </button>
                <button
                  type="button"
                  onClick={() => onTriggerAdBreak('midroll')}
                  data-testid="trigger-midroll-button"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  <span>Test Mid-roll</span>
                </button>
                <button
                  type="button"
                  onClick={() => onTriggerAdBreak('postroll')}
                  data-testid="trigger-postroll-button"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  <span>Test Post-roll</span>
                </button>
              </div>
            </section>

            <hr className="border-slate-800/80" />

            {/* Main Video Source */}
            <section aria-labelledby="main-video-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="main-video-heading" className="text-sm font-semibold text-white">
                  Your Video Source
                </h2>
                <span className="truncate max-w-[180px] text-xs text-slate-400" title={activeVideoLabel}>
                  {activeVideoLabel}
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onApplyVideoUrl();
                }}
                className="flex gap-2"
              >
                <label htmlFor="video-url-input" className="sr-only">
                  Main video stream URL
                </label>
                <input
                  id="video-url-input"
                  type="text"
                  value={videoUrlInput}
                  onChange={(e) => onVideoUrlInputChange(e.target.value)}
                  placeholder="https://example.com/video.mp4"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  Load URL
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload Local Video</span>
                  <input
                    type="file"
                    accept="video/*"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onUploadVideoFile(file);
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={onResetSampleVideo}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-800 bg-transparent px-3 py-2 text-xs font-medium text-slate-400 transition-colors hover:text-slate-200 whitespace-nowrap shrink-0"
                >
                  Use Sample Stream
                </button>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'inspector' && (
          <div className="space-y-5">
            {!resolvedAd ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-200">No VAST creative parsed yet</p>
                <p className="mt-1 text-xs text-slate-400">
                  Fetch a VAST tag URL or switch to Raw XML in the Configure tab.
                </p>
                <button
                  type="button"
                  onClick={onResolveVast}
                  className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  Fetch VAST Now
                </button>
              </div>
            ) : (
              <>
                {/* Specification Rows */}
                <div>
                  <h2 className="mb-2.5 text-sm font-semibold text-white">Creative Metadata</h2>
                  <dl className="divide-y divide-slate-800/80 border-y border-slate-800/80 text-xs">
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-400">Ad System</dt>
                      <dd className="font-medium text-slate-100">
                        {resolvedAd.adSystem}
                        {resolvedAd.adSystemVersion ? ` (v${resolvedAd.adSystemVersion})` : ''}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-400">Ad ID / Title</dt>
                      <dd className="font-mono tabular-nums text-slate-100">
                        {resolvedAd.id} · {resolvedAd.adTitle}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-400">Duration</dt>
                      <dd className="font-mono tabular-nums text-slate-100">
                        {resolvedAd.durationRaw ||
                          (resolvedAd.durationSeconds !== null ? formatTimecode(resolvedAd.durationSeconds) : 'Unknown')}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-400">Skip Offset</dt>
                      <dd className="font-mono tabular-nums text-slate-100">
                        {resolvedAd.skipOffsetRaw || 'None'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <dt className="text-slate-400">Beacons Configured</dt>
                      <dd className="font-mono tabular-nums text-slate-100">
                        {resolvedAd.impressions.length} imp · {resolvedAd.trackingEvents.length} tracking ·{' '}
                        {resolvedAd.errors.length} err
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* MediaFiles Table */}
                <div>
                  <h3 className="mb-2 text-sm font-semibold text-white">
                    MediaFile Renditions ({resolvedAd.mediaFiles.length})
                  </h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                        <tr>
                          <th className="px-3 py-2 font-medium">Size</th>
                          <th className="px-3 py-2 font-medium">Format</th>
                          <th className="px-3 py-2 font-medium text-right">Bitrate</th>
                          <th className="px-3 py-2 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {resolvedAd.mediaFiles.map((mf, idx) => {
                          const isSelected = selectedMediaFile?.url === mf.url;
                          return (
                            <tr key={`${mf.url}-${idx}`} className="hover:bg-slate-900/40">
                              <td className="px-3 py-2 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                                {mf.width && mf.height ? `${mf.width}×${mf.height}` : 'Auto'}
                              </td>
                              <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                                {mf.type.replace('video/', '')}
                                {mf.codec ? ` (${mf.codec})` : ''}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                                {mf.bitrate ? `${mf.bitrate}k` : '—'}
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onSelectMediaFile(mf)}
                                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                                    isSelected
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                  }`}
                                >
                                  {isSelected ? 'Selected' : 'Use'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Raw XML Viewer */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">VAST XML Payload</h3>
                    <button
                      type="button"
                      onClick={() => copyText('xml', resolvedXml)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      {copiedKey === 'xml' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedKey === 'xml' ? 'Copied' : 'Copy XML'}</span>
                    </button>
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                    {resolvedXml}
                  </pre>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'beacons', label: 'Beacons' },
                    { id: 'errors', label: 'Errors' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLogFilter(item.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      logFilter === item.id
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onClearLogs}
                disabled={logs.length === 0}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-200">No VAST events recorded yet</p>
                <p className="mt-1 text-xs text-slate-400">
                  Play the video or trigger an ad break to see live impression, quartile, and click beacons.
                </p>
              </div>
            ) : (
              <ul data-testid="vast-event-log" className="divide-y divide-slate-800/80 border-y border-slate-800/80">
                {filteredLogs.map((entry) => (
                  <li key={entry.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold ${
                            entry.status === 'fired'
                              ? 'text-emerald-400'
                              : entry.status === 'error'
                                ? 'text-red-400'
                                : entry.status === 'warning'
                                  ? 'text-amber-400'
                                  : 'text-blue-400'
                          }`}
                        >
                          {entry.event}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-400">{entry.slot}</span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-500">{entry.timestamp}</span>
                    </div>
                    <p className="mt-1 text-slate-300">{entry.detail}</p>
                    {entry.url && (
                      <p className="mt-1 break-all font-mono text-[11px] text-slate-500">{entry.url}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {activeTab === 'embed' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">Standalone HTML5 Embed</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Drop this snippet into your page to play your VAST ad tag inside an HTML5 video element.
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText('embed', embedCode)}
                data-testid="copy-embed-button"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'embed' ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copiedKey === 'embed' ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>

            <pre
              data-testid="embed-code-preview"
              className="max-h-[420px] overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-300"
            >
              {embedCode}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
