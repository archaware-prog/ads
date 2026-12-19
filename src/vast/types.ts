export type AdPlacement = 'preroll' | 'midroll' | 'postroll' | 'all';

export type VastQuartileEvent =
  | 'start'
  | 'firstQuartile'
  | 'midpoint'
  | 'thirdQuartile'
  | 'complete';

export type VastLifecycleEvent =
  | 'impression'
  | VastQuartileEvent
  | 'skip'
  | 'click'
  | 'mute'
  | 'unmute'
  | 'pause'
  | 'resume'
  | 'error'
  | 'loaded';

export interface VastMediaFile {
  url: string;
  delivery: string;
  type: string;
  bitrate: number | null;
  width: number | null;
  height: number | null;
  codec: string | null;
}

export interface VastTrackingEvent {
  event: string;
  url: string;
  offset: string | null;
}

export interface VastAd {
  id: string;
  kind: 'inline' | 'wrapper';
  adSystem: string;
  adSystemVersion: string | null;
  adTitle: string;
  advertiser: string | null;
  impressions: string[];
  errors: string[];
  vastAdTagUri: string | null;
  durationSeconds: number | null;
  durationRaw: string | null;
  skipOffsetSeconds: number | null;
  skipOffsetRaw: string | null;
  trackingEvents: VastTrackingEvent[];
  mediaFiles: VastMediaFile[];
  clickThrough: string | null;
  clickTrackings: string[];
}

export interface VastParseResult {
  version: string;
  ads: VastAd[];
  rootErrors: string[];
  isEmpty: boolean;
}

export interface AdLogEntry {
  id: string;
  timestamp: string;
  event: string;
  slot: string;
  status: 'fired' | 'resolved' | 'warning' | 'error';
  detail: string;
  url?: string;
}
