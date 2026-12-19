import type {
  AdPlacement,
  VastAd,
  VastMediaFile,
  VastParseResult,
  VastQuartileEvent,
  VastTrackingEvent,
} from './types';

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  text: string;
  children: XmlNode[];
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const key = match[1];
    const val = match[2] ?? match[3] ?? '';
    attrs[key] = decodeXmlEntities(val);
  }
  return attrs;
}

function parseXmlTree(xml: string): XmlNode | null {
  const root: XmlNode = { tag: '__root__', attrs: {}, text: '', children: [] };
  const stack: XmlNode[] = [root];

  // Replace CDATA blocks with placeholders so inner tags/entities don't break tag scanning
  const cdataChunks: string[] = [];
  const tokenized = xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_match, content: string) => {
    const idx = cdataChunks.length;
    cdataChunks.push(content);
    return `__CDATA_TOKEN_${idx}__`;
  });

  const restoreCdata = (raw: string, shouldDecode: boolean): string => {
    let out = raw;
    if (shouldDecode) {
      out = decodeXmlEntities(out);
    }
    return out.replace(/__CDATA_TOKEN_(\d+)__/g, (_m, i: string) => cdataChunks[Number(i)] ?? '');
  };

  // Strip XML prolog, DOCTYPE, comments
  const cleaned = tokenized
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const tokenRegex = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match[5] !== undefined) {
      const current = stack[stack.length - 1];
      const segment = restoreCdata(match[5], true);
      if (segment.trim().length > 0) {
        current.text += (current.text ? ' ' : '') + segment.trim();
      }
      continue;
    }

    const isClosing = match[1] === '/';
    const rawTag = match[2];
    // Normalize namespace prefix if present (e.g. vast:Ad -> Ad)
    const tag = rawTag.includes(':') ? rawTag.split(':').pop() || rawTag : rawTag;
    const attrRaw = match[3] || '';
    const isSelfClosing = match[4] === '/';

    if (isClosing) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const node: XmlNode = {
      tag,
      attrs: parseAttributes(attrRaw),
      text: '',
      children: [],
    };
    stack[stack.length - 1].children.push(node);
    if (!isSelfClosing) {
      stack.push(node);
    }
  }

  return root.children[0] ?? null;
}

function findChild(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((c) => c.tag.toLowerCase() === tag.toLowerCase());
}

function findChildren(node: XmlNode, tag: string): XmlNode[] {
  return node.children.filter((c) => c.tag.toLowerCase() === tag.toLowerCase());
}

function findAllDescendants(node: XmlNode, tag: string): XmlNode[] {
  const out: XmlNode[] = [];
  for (const child of node.children) {
    if (child.tag.toLowerCase() === tag.toLowerCase()) {
      out.push(child);
    }
    out.push(...findAllDescendants(child, tag));
  }
  return out;
}

export function parseVastTime(raw: string | null | undefined, totalDurationSeconds?: number): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.endsWith('%')) {
    const pct = Number(trimmed.slice(0, -1));
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100 && totalDurationSeconds && totalDurationSeconds > 0) {
      return (pct / 100) * totalDurationSeconds;
    }
    return null;
  }

  const parts = trimmed.split(':');
  if (parts.length === 3) {
    const [h, m, s] = parts.map(Number);
    if ([h, m, s].some((n) => !Number.isFinite(n) || n < 0)) return null;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const [m, s] = parts.map(Number);
    if ([m, s].some((n) => !Number.isFinite(n) || n < 0)) return null;
    return m * 60 + s;
  }
  const asSeconds = Number(trimmed);
  return Number.isFinite(asSeconds) && asSeconds >= 0 ? asSeconds : null;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const whole = Math.floor(seconds);
  const hrs = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function parseVastXml(xmlText: string): VastParseResult {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    return { version: 'unknown', ads: [], rootErrors: [], isEmpty: true };
  }

  const root = parseXmlTree(trimmed);
  if (!root || root.tag.toLowerCase() !== 'vast') {
    throw new Error('Response is not a valid VAST XML document.');
  }

  const version = root.attrs.version || '3.0';
  const rootErrors = findChildren(root, 'Error')
    .map((n) => n.text.trim())
    .filter(Boolean);

  const adNodes = findChildren(root, 'Ad');
  if (adNodes.length === 0) {
    return { version, ads: [], rootErrors, isEmpty: true };
  }

  const ads: VastAd[] = [];
  for (const adNode of adNodes) {
    const inlineNode = findChild(adNode, 'InLine');
    const wrapperNode = findChild(adNode, 'Wrapper');
    const container = inlineNode || wrapperNode;
    if (!container) continue;

    const kind = inlineNode ? 'inline' : 'wrapper';
    const adSystemNode = findChild(container, 'AdSystem');
    const adTitleNode = findChild(container, 'AdTitle');
    const advertiserNode = findChild(container, 'Advertiser');
    const vastTagUriNode = findChild(container, 'VASTAdTagURI');

    const impressions = findChildren(container, 'Impression')
      .map((n) => n.text.trim())
      .filter(Boolean);
    const errors = findChildren(container, 'Error')
      .map((n) => n.text.trim())
      .filter(Boolean);

    const linearNodes = findAllDescendants(container, 'Linear');
    const primaryLinear = linearNodes[0];

    let durationRaw: string | null = null;
    let durationSeconds: number | null = null;
    let skipOffsetRaw: string | null = null;
    let skipOffsetSeconds: number | null = null;
    const trackingEvents: VastTrackingEvent[] = [];
    const mediaFiles: VastMediaFile[] = [];
    let clickThrough: string | null = null;
    const clickTrackings: string[] = [];

    if (primaryLinear) {
      const durationNode = findChild(primaryLinear, 'Duration');
      if (durationNode?.text) {
        durationRaw = durationNode.text.trim();
        durationSeconds = parseVastTime(durationRaw);
      }

      if (primaryLinear.attrs.skipoffset) {
        skipOffsetRaw = primaryLinear.attrs.skipoffset.trim();
        skipOffsetSeconds = parseVastTime(skipOffsetRaw, durationSeconds ?? undefined);
      }

      const trackingContainer = findChild(primaryLinear, 'TrackingEvents');
      if (trackingContainer) {
        for (const tNode of findChildren(trackingContainer, 'Tracking')) {
          const event = (tNode.attrs.event || '').trim();
          const url = tNode.text.trim();
          if (event && url) {
            trackingEvents.push({
              event,
              url,
              offset: tNode.attrs.offset?.trim() || null,
            });
          }
        }
      }

      const videoClicks = findChild(primaryLinear, 'VideoClicks');
      if (videoClicks) {
        const ctNode = findChild(videoClicks, 'ClickThrough');
        if (ctNode?.text.trim()) {
          clickThrough = ctNode.text.trim();
        }
        for (const trackNode of findChildren(videoClicks, 'ClickTracking')) {
          const url = trackNode.text.trim();
          if (url) clickTrackings.push(url);
        }
      }

      const mediaFilesNode = findChild(primaryLinear, 'MediaFiles');
      if (mediaFilesNode) {
        for (const mfNode of findChildren(mediaFilesNode, 'MediaFile')) {
          const url = mfNode.text.trim();
          if (!url) continue;
          const width = mfNode.attrs.width ? Number(mfNode.attrs.width) : null;
          const height = mfNode.attrs.height ? Number(mfNode.attrs.height) : null;
          const bitrate = mfNode.attrs.bitrate ? Number(mfNode.attrs.bitrate) : null;
          mediaFiles.push({
            url,
            delivery: (mfNode.attrs.delivery || 'progressive').trim(),
            type: (mfNode.attrs.type || 'video/mp4').trim(),
            bitrate: bitrate !== null && Number.isFinite(bitrate) ? bitrate : null,
            width: width !== null && Number.isFinite(width) ? width : null,
            height: height !== null && Number.isFinite(height) ? height : null,
            codec: mfNode.attrs.codec?.trim() || null,
          });
        }
      }
    }

    ads.push({
      id: adNode.attrs.id || 'unnamed-ad',
      kind,
      adSystem: adSystemNode?.text.trim() || 'Unknown AdSystem',
      adSystemVersion: adSystemNode?.attrs.version || null,
      adTitle: adTitleNode?.text.trim() || `Ad ${adNode.attrs.id || ''}`.trim(),
      advertiser: advertiserNode?.text.trim() || null,
      impressions,
      errors,
      vastAdTagUri: vastTagUriNode?.text.trim() || null,
      durationSeconds,
      durationRaw,
      skipOffsetSeconds,
      skipOffsetRaw,
      trackingEvents,
      mediaFiles,
      clickThrough,
      clickTrackings,
    });
  }

  return {
    version,
    ads,
    rootErrors,
    isEmpty: ads.length === 0,
  };
}

export function mergeWrapperWithInline(wrapper: VastAd, inline: VastAd): VastAd {
  return {
    ...inline,
    impressions: [...wrapper.impressions, ...inline.impressions],
    errors: [...wrapper.errors, ...inline.errors],
    trackingEvents: [...wrapper.trackingEvents, ...inline.trackingEvents],
    clickTrackings: [...wrapper.clickTrackings, ...inline.clickTrackings],
    clickThrough: inline.clickThrough || wrapper.clickThrough,
    skipOffsetRaw: inline.skipOffsetRaw || wrapper.skipOffsetRaw,
    skipOffsetSeconds: inline.skipOffsetSeconds ?? wrapper.skipOffsetSeconds,
  };
}

export function selectBestMediaFile(
  mediaFiles: VastMediaFile[],
  canPlay?: (mimeType: string, codec?: string) => string,
  preferredHeight = 720,
): VastMediaFile | null {
  if (mediaFiles.length === 0) return null;

  const scored = mediaFiles.map((mf) => {
    const mime = mf.type.toLowerCase();
    const isVideoMime = mime.startsWith('video/mp4') || mime.startsWith('video/webm') || mime.startsWith('video/ogg');
    let playScore = isVideoMime ? 1 : 0;

    if (canPlay) {
      const support = canPlay(mf.type, mf.codec ?? undefined);
      if (support === 'probably') playScore = 3;
      else if (support === 'maybe') playScore = 2;
      else playScore = 0;
    }

    // Prefer MP4/H264 slightly when both are equally playable, or WebM VP9 if Chromium
    const formatBonus = mime.includes('mp4') ? 2 : mime.includes('webm') ? 1.5 : 0.5;
    const height = mf.height ?? 480;
    const resolutionPenalty = Math.abs(height - preferredHeight) / 1000;
    const bitrateBonus = (mf.bitrate ?? 0) / 10000;

    const totalScore = playScore * 100 + formatBonus - resolutionPenalty + bitrateBonus;
    return { mf, playScore, totalScore };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore);
  const playable = scored.find((s) => s.playScore > 0);
  return (playable ?? scored[0]).mf;
}

export function getNewlyTriggeredQuartiles(
  currentTime: number,
  duration: number,
  alreadyFired: ReadonlySet<VastQuartileEvent>,
): VastQuartileEvent[] {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) {
    return [];
  }
  const progress = currentTime / duration;
  const newlyTriggered: VastQuartileEvent[] = [];

  if (!alreadyFired.has('start') && currentTime >= 0) {
    newlyTriggered.push('start');
  }
  if (!alreadyFired.has('firstQuartile') && progress >= 0.25) {
    newlyTriggered.push('firstQuartile');
  }
  if (!alreadyFired.has('midpoint') && progress >= 0.5) {
    newlyTriggered.push('midpoint');
  }
  if (!alreadyFired.has('thirdQuartile') && progress >= 0.75) {
    newlyTriggered.push('thirdQuartile');
  }
  if (!alreadyFired.has('complete') && progress >= 0.99) {
    newlyTriggered.push('complete');
  }

  return newlyTriggered;
}

export function replaceVastErrorMacro(errorUrl: string, code: number): string {
  return errorUrl.replace(/\[ERRORCODE\]/gi, String(code));
}

export function buildVastEmbedCode(options: {
  vastUrl: string;
  videoUrl: string;
  placement: AdPlacement;
  midrollAtSeconds: number;
}): string {
  const safeVast = JSON.stringify(options.vastUrl);
  const safeVideo = JSON.stringify(options.videoUrl);
  const safePlacement = JSON.stringify(options.placement);
  const safeMidroll = Number.isFinite(options.midrollAtSeconds) ? options.midrollAtSeconds : 10;

  return `<!-- VASTframe HTML5 Video + VAST 3.0 Ad Player Embed -->
<div id="vast-player-wrap" style="position:relative;max-width:960px;aspect-ratio:16/9;background:#000;overflow:hidden;border-radius:10px;font-family:system-ui,sans-serif;">
  <video id="content-video" controls playsinline preload="metadata" style="width:100%;height:100%;object-fit:contain;" src=${safeVideo}></video>
  <video id="ad-video" playsinline preload="auto" style="display:none;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:20;"></video>
  <div id="ad-ui" style="display:none;position:absolute;inset:0;z-index:30;pointer-events:none;">
    <div style="position:absolute;top:14px;left:14px;background:rgba(15,23,42,0.85);color:#fff;padding:6px 10px;border-radius:6px;font-size:12px;font-weight:600;">
      Ad · <span id="ad-countdown">0:15</span>
    </div>
    <a id="ad-click" href="#" target="_blank" rel="noopener noreferrer" style="display:none;pointer-events:auto;position:absolute;top:14px;right:14px;background:#2563eb;color:#fff;padding:7px 12px;border-radius:6px;font-size:12px;font-weight:600;text-decoration:none;">
      Visit Advertiser
    </a>
    <button id="ad-skip" type="button" disabled style="pointer-events:auto;position:absolute;bottom:18px;right:18px;background:rgba(15,23,42,0.9);color:#e2e8f0;border:1px solid rgba(255,255,255,0.2);padding:8px 14px;border-radius:6px;font-size:13px;font-weight:600;cursor:pointer;">
      Skip Ad
    </button>
  </div>
</div>
<script>
(function () {
  const VAST_TAG = ${safeVast};
  const PLACEMENT = ${safePlacement};
  const MIDROLL_AT = ${safeMidroll};
  const contentVideo = document.getElementById('content-video');
  const adVideo = document.getElementById('ad-video');
  const adUi = document.getElementById('ad-ui');
  const adCountdown = document.getElementById('ad-countdown');
  const adClick = document.getElementById('ad-click');
  const adSkip = document.getElementById('ad-skip');
  const playedSlots = new Set();
  let adActive = false;

  function firePixels(urls) {
    urls.forEach(function (u) {
      try { fetch(u, { mode: 'no-cors', keepalive: true }); } catch (_) {}
    });
  }

  async function runVastBreak(slot) {
    if (adActive || playedSlots.has(slot)) return;
    playedSlots.add(slot);
    adActive = true;
    contentVideo.pause();
    try {
      const res = await fetch(VAST_TAG, { credentials: 'omit' });
      const xmlText = await res.text();
      const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
      const media = Array.from(doc.querySelectorAll('MediaFile')).find(function (m) {
        return adVideo.canPlayType(m.getAttribute('type') || 'video/mp4');
      }) || doc.querySelector('MediaFile');
      if (!media) throw new Error('No playable MediaFile');

      const impressions = Array.from(doc.querySelectorAll('Impression')).map((n) => n.textContent.trim()).filter(Boolean);
      const clickUrl = doc.querySelector('VideoClicks ClickThrough')?.textContent?.trim();
      const linear = doc.querySelector('Linear');
      const skipAttr = linear?.getAttribute('skipoffset');
      const skipAt = skipAttr ? skipAttr.split(':').reduce((a, b) => a * 60 + Number(b), 0) : null;

      adVideo.src = media.textContent.trim();
      adVideo.style.display = 'block';
      adUi.style.display = 'block';
      if (clickUrl) { adClick.href = clickUrl; adClick.style.display = 'inline-block'; }

      const fired = new Set();
      adVideo.ontimeupdate = function () {
        const rem = Math.max(0, Math.ceil((adVideo.duration || 0) - adVideo.currentTime));
        adCountdown.textContent = Math.floor(rem / 60) + ':' + String(rem % 60).padStart(2, '0');
        if (skipAt !== null) {
          const wait = Math.max(0, Math.ceil(skipAt - adVideo.currentTime));
          adSkip.disabled = wait > 0;
          adSkip.textContent = wait > 0 ? 'Skip in ' + wait + 's' : 'Skip Ad';
        } else {
          adSkip.style.display = 'none';
        }
        const pct = adVideo.duration ? adVideo.currentTime / adVideo.duration : 0;
        [['start', 0], ['firstQuartile', 0.25], ['midpoint', 0.5], ['thirdQuartile', 0.75]].forEach(function (q) {
          if (pct >= q[1] && !fired.has(q[0])) {
            fired.add(q[0]);
            firePixels(Array.from(doc.querySelectorAll('Tracking[event="' + q[0] + '"]')).map((n) => n.textContent.trim()));
          }
        });
      };

      function finishAd(skipped) {
        if (skipped) {
          firePixels(Array.from(doc.querySelectorAll('Tracking[event="skip"]')).map((n) => n.textContent.trim()));
        } else {
          firePixels(Array.from(doc.querySelectorAll('Tracking[event="complete"]')).map((n) => n.textContent.trim()));
        }
        adVideo.pause();
        adVideo.style.display = 'none';
        adUi.style.display = 'none';
        adActive = false;
        if (slot !== 'postroll') contentVideo.play().catch(function () {});
      }

      adSkip.onclick = function () { if (!adSkip.disabled) finishAd(true); };
      adVideo.onended = function () { finishAd(false); };
      adVideo.onerror = function () { finishAd(false); };
      firePixels(impressions);
      await adVideo.play();
    } catch (_) {
      adVideo.style.display = 'none';
      adUi.style.display = 'none';
      adActive = false;
      if (slot !== 'postroll') contentVideo.play().catch(function () {});
    }
  }

  contentVideo.addEventListener('play', function () {
    if ((PLACEMENT === 'preroll' || PLACEMENT === 'all') && !playedSlots.has('preroll')) {
      runVastBreak('preroll');
    }
  });
  contentVideo.addEventListener('timeupdate', function () {
    if ((PLACEMENT === 'midroll' || PLACEMENT === 'all') && contentVideo.currentTime >= MIDROLL_AT && !playedSlots.has('midroll')) {
      runVastBreak('midroll');
    }
  });
  contentVideo.addEventListener('ended', function () {
    if ((PLACEMENT === 'postroll' || PLACEMENT === 'all') && !playedSlots.has('postroll')) {
      runVastBreak('postroll');
    }
  });
})();
</script>`;
}
