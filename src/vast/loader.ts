import { mergeWrapperWithInline, parseVastXml } from './parser';
import type { VastAd, VastParseResult } from './types';

export interface VastLoadResult {
  ad: VastAd | null;
  parseResult: VastParseResult;
  rawXml: string;
  hops: string[];
  fetchMethod: 'direct' | 'proxy' | 'inline-xml';
}

const MAX_WRAPPER_DEPTH = 5;

async function fetchXmlText(url: string): Promise<{ xml: string; method: 'direct' | 'proxy' }> {
  const proxyRes = await fetch(`/api/vast?url=${encodeURIComponent(url)}`, {
    method: 'GET',
    signal: AbortSignal.timeout(10000),
  });

  const payload = (await proxyRes.json()) as {
    ok: boolean;
    status?: number;
    xml?: string;
    error?: string;
  };

  if (!proxyRes.ok || (!payload.ok && !payload.xml)) {
    throw new Error(
      payload.error || `VAST endpoint returned HTTP ${payload.status ?? proxyRes.status}`,
    );
  }

  return { xml: payload.xml || '', method: 'proxy' };
}

export async function resolveVastFromUrl(initialUrl: string): Promise<VastLoadResult> {
  let currentUrl = initialUrl.trim();
  const hops: string[] = [];
  let mergedWrapper: VastAd | null = null;
  let lastRawXml = '';
  let lastParseResult: VastParseResult = {
    version: '3.0',
    ads: [],
    rootErrors: [],
    isEmpty: true,
  };
  let lastMethod: 'direct' | 'proxy' = 'direct';

  for (let depth = 0; depth <= MAX_WRAPPER_DEPTH; depth++) {
    hops.push(currentUrl);
    const { xml, method } = await fetchXmlText(currentUrl);
    lastRawXml = xml;
    lastMethod = method;

    const parsed = parseVastXml(xml);
    lastParseResult = parsed;

    if (parsed.isEmpty || parsed.ads.length === 0) {
      return {
        ad: null,
        parseResult: parsed,
        rawXml: xml,
        hops,
        fetchMethod: method,
      };
    }

    const ad = parsed.ads[0];
    if (ad.kind === 'inline') {
      const finalAd = mergedWrapper ? mergeWrapperWithInline(mergedWrapper, ad) : ad;
      return {
        ad: finalAd,
        parseResult: parsed,
        rawXml: xml,
        hops,
        fetchMethod: method,
      };
    }

    // Wrapper ad: merge tracking and follow VASTAdTagURI
    mergedWrapper = mergedWrapper ? mergeWrapperWithInline(mergedWrapper, ad) : ad;
    if (!ad.vastAdTagUri) {
      throw new Error('VAST Wrapper is missing <VASTAdTagURI>.');
    }
    currentUrl = ad.vastAdTagUri;
  }

  throw new Error(`Exceeded maximum VAST Wrapper redirect limit (${MAX_WRAPPER_DEPTH}).`);
}

export async function resolveVastFromRawXml(rawXml: string): Promise<VastLoadResult> {
  const parsed = parseVastXml(rawXml);
  if (parsed.isEmpty || parsed.ads.length === 0) {
    return {
      ad: null,
      parseResult: parsed,
      rawXml,
      hops: ['raw-xml'],
      fetchMethod: 'inline-xml',
    };
  }

  const first = parsed.ads[0];
  if (first.kind === 'inline') {
    return {
      ad: first,
      parseResult: parsed,
      rawXml,
      hops: ['raw-xml'],
      fetchMethod: 'inline-xml',
    };
  }

  if (!first.vastAdTagUri) {
    throw new Error('Pasted VAST Wrapper is missing <VASTAdTagURI>.');
  }

  const downstream = await resolveVastFromUrl(first.vastAdTagUri);
  return {
    ...downstream,
    ad: downstream.ad ? mergeWrapperWithInline(first, downstream.ad) : null,
    hops: ['raw-xml', ...downstream.hops],
  };
}

export function fireVastBeacon(url: string): void {
  const trimmed = url.trim();
  if (!trimmed) return;
  try {
    fetch(trimmed, {
      method: 'GET',
      mode: 'no-cors',
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer-when-downgrade';
      img.src = trimmed;
    });
  } catch {
    const img = new Image();
    img.referrerPolicy = 'no-referrer-when-downgrade';
    img.src = trimmed;
  }
}
