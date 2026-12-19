import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVastEmbedCode,
  formatTimecode,
  getNewlyTriggeredQuartiles,
  mergeWrapperWithInline,
  parseVastTime,
  parseVastXml,
  replaceVastErrorMacro,
  selectBestMediaFile,
} from './parser';
import type { VastQuartileEvent } from './types';

const SAMPLE_HILLTOP_VAST = `<VAST version="3.0" xmlns="http://www.w3.org/2001/XMLSchema">
  <Ad id="567601">
    <InLine>
      <AdSystem version="3.0">HilltopAds</AdSystem>
      <Error><![CDATA[https://funny-tooth.com/err?code=[ERRORCODE]]]></Error>
      <Impression><![CDATA[https://funny-tooth.com/imp]]></Impression>
      <AdTitle>567601</AdTitle>
      <Creatives>
        <Creative>
          <Linear skipoffset="00:00:15">
            <TrackingEvents>
              <Tracking event="start"><![CDATA[https://funny-tooth.com/start]]></Tracking>
              <Tracking event="complete"><![CDATA[https://funny-tooth.com/complete]]></Tracking>
            </TrackingEvents>
            <Duration>00:00:14</Duration>
            <MediaFiles>
              <MediaFile delivery="progressive" type="video/mp4" bitrate="545" width="1280" height="720" codec="h264"><![CDATA[https://www.dismal-library.pro/559492.mp4]]></MediaFile>
              <MediaFile delivery="progressive" type="video/webm" bitrate="419" width="1280" height="720" codec="vp9"><![CDATA[https://www.dismal-library.pro/559492.webm]]></MediaFile>
              <MediaFile delivery="progressive" type="video/mp4" bitrate="329" width="854" height="480" codec="h264"><![CDATA[https://www.dismal-library.pro/559492_480.mp4]]></MediaFile>
            </MediaFiles>
            <VideoClicks>
              <ClickThrough><![CDATA[https://funny-tooth.com/click]]></ClickThrough>
            </VideoClicks>
          </Linear>
        </Creative>
      </Creatives>
    </InLine>
  </Ad>
  <Error><![CDATA[https://funny-tooth.com/root-err?code=[ERRORCODE]]]></Error>
</VAST>`;

test('parseVastTime handles HH:MM:SS, fractional seconds, percentages, and invalid values', () => {
  assert.equal(parseVastTime('00:00:15'), 15);
  assert.equal(parseVastTime('00:01:05.5'), 65.5);
  assert.equal(parseVastTime('02:30'), 150);
  assert.equal(parseVastTime('25%', 40), 10);
  assert.equal(parseVastTime('50%', undefined), null);
  assert.equal(parseVastTime(''), null);
  assert.equal(parseVastTime('invalid'), null);
});

test('formatTimecode formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatTimecode(0), '00:00');
  assert.equal(formatTimecode(14.8), '00:14');
  assert.equal(formatTimecode(75), '01:15');
  assert.equal(formatTimecode(3661), '01:01:01');
});

test('parseVastXml parses HilltopAds VAST 3.0 InLine response accurately', () => {
  const result = parseVastXml(SAMPLE_HILLTOP_VAST);
  assert.equal(result.version, '3.0');
  assert.equal(result.isEmpty, false);
  assert.equal(result.rootErrors.length, 1);
  assert.equal(result.ads.length, 1);

  const ad = result.ads[0];
  assert.equal(ad.id, '567601');
  assert.equal(ad.kind, 'inline');
  assert.equal(ad.adSystem, 'HilltopAds');
  assert.equal(ad.adSystemVersion, '3.0');
  assert.equal(ad.durationSeconds, 14);
  assert.equal(ad.skipOffsetSeconds, 15);
  assert.deepEqual(ad.impressions, ['https://funny-tooth.com/imp']);
  assert.equal(ad.trackingEvents.length, 2);
  assert.equal(ad.trackingEvents[0].event, 'start');
  assert.equal(ad.mediaFiles.length, 3);
  assert.equal(ad.mediaFiles[1].type, 'video/webm');
  assert.equal(ad.mediaFiles[1].codec, 'vp9');
  assert.equal(ad.clickThrough, 'https://funny-tooth.com/click');
});

test('parseVastXml handles empty no-fill VAST document', () => {
  const empty = parseVastXml('<VAST version="3.0"></VAST>');
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.ads.length, 0);
});

test('parseVastXml and mergeWrapperWithInline combine wrapper and inline tracking', () => {
  const wrapperXml = `<VAST version="3.0">
    <Ad id="w-1">
      <Wrapper>
        <AdSystem>WrapperNet</AdSystem>
        <VASTAdTagURI><![CDATA[https://example.com/inline.xml]]></VASTAdTagURI>
        <Impression><![CDATA[https://wrapper.example/imp]]></Impression>
        <Creatives>
          <Creative>
            <Linear>
              <TrackingEvents>
                <Tracking event="start"><![CDATA[https://wrapper.example/start]]></Tracking>
              </TrackingEvents>
              <VideoClicks>
                <ClickTracking><![CDATA[https://wrapper.example/clicktrack]]></ClickTracking>
              </VideoClicks>
            </Linear>
          </Creative>
        </Creatives>
      </Wrapper>
    </Ad>
  </VAST>`;

  const wrapperParsed = parseVastXml(wrapperXml);
  assert.equal(wrapperParsed.ads[0].kind, 'wrapper');
  assert.equal(wrapperParsed.ads[0].vastAdTagUri, 'https://example.com/inline.xml');

  const inlineParsed = parseVastXml(SAMPLE_HILLTOP_VAST);
  const merged = mergeWrapperWithInline(wrapperParsed.ads[0], inlineParsed.ads[0]);

  assert.equal(merged.impressions.length, 2);
  assert.equal(merged.trackingEvents.length, 3);
  assert.deepEqual(merged.clickTrackings, ['https://wrapper.example/clicktrack']);
  assert.equal(merged.clickThrough, 'https://funny-tooth.com/click');
});

test('selectBestMediaFile prioritizes playable formats and target resolution', () => {
  const parsed = parseVastXml(SAMPLE_HILLTOP_VAST);
  const files = parsed.ads[0].mediaFiles;

  const webmOnly = selectBestMediaFile(files, (type) => (type.includes('webm') ? 'probably' : ''));
  assert.equal(webmOnly?.type, 'video/webm');
  assert.equal(webmOnly?.height, 720);

  const mp4Preferred = selectBestMediaFile(files, () => 'probably', 720);
  assert.equal(mp4Preferred?.type, 'video/mp4');
  assert.equal(mp4Preferred?.height, 720);
});

test('getNewlyTriggeredQuartiles fires each milestone once in order', () => {
  const fired = new Set<VastQuartileEvent>();
  const t0 = getNewlyTriggeredQuartiles(0.2, 20, fired);
  assert.deepEqual(t0, ['start']);
  t0.forEach((e) => fired.add(e));

  const t25 = getNewlyTriggeredQuartiles(5, 20, fired);
  assert.deepEqual(t25, ['firstQuartile']);
  t25.forEach((e) => fired.add(e));

  const t75 = getNewlyTriggeredQuartiles(16, 20, fired);
  assert.deepEqual(t75, ['midpoint', 'thirdQuartile']);
  t75.forEach((e) => fired.add(e));

  const tEnd = getNewlyTriggeredQuartiles(19.9, 20, fired);
  assert.deepEqual(tEnd, ['complete']);
  tEnd.forEach((e) => fired.add(e));

  assert.deepEqual(getNewlyTriggeredQuartiles(20, 20, fired), []);
});

test('replaceVastErrorMacro and buildVastEmbedCode produce valid output', () => {
  assert.equal(replaceVastErrorMacro('https://err.test/?c=[ERRORCODE]', 303), 'https://err.test/?c=303');
  const snippet = buildVastEmbedCode({
    vastUrl: 'https://funny-tooth.com/test',
    videoUrl: '/sample-video.mp4',
    placement: 'preroll',
    midrollAtSeconds: 10,
  });
  assert.ok(snippet.includes('https://funny-tooth.com/test'));
  assert.ok(snippet.includes('/sample-video.mp4'));
  assert.ok(snippet.includes('<video id="ad-video"'));
});
