export const USER_VAST_TAG_URL =
  'https://funny-tooth.com/d.mjF/ztdMGLNivGZVGeUg/mermU9/uyZ/UJl/kWPUTuct3BMtjBcVwJMuzScVtDNJz-cwy/NszMAs0LM_SFZrs/a/Wt1Cp/ddDw0nxj';

export function getDefaultSampleVideoUrl(): string {
  if (typeof document !== 'undefined') {
    const probe = document.createElement('video');
    if (probe.canPlayType('video/webm; codecs="vp9, opus"') !== '') {
      return '/sample-video.webm';
    }
  }
  return '/sample-video.mp4';
}

export const DEMO_INLINE_VAST_XML = `<VAST version="3.0">
  <Ad id="demo-local-301">
    <InLine>
      <AdSystem version="3.0">LocalDemo</AdSystem>
      <AdTitle>Sample Skippable Creative</AdTitle>
      <Impression><![CDATA[/api/health?vast=impression]]></Impression>
      <Error><![CDATA[/api/health?vast=error&code=[ERRORCODE]]]></Error>
      <Creatives>
        <Creative>
          <Linear skipoffset="00:00:03">
            <Duration>00:00:06</Duration>
            <TrackingEvents>
              <Tracking event="start"><![CDATA[/api/health?vast=start]]></Tracking>
              <Tracking event="firstQuartile"><![CDATA[/api/health?vast=firstQuartile]]></Tracking>
              <Tracking event="midpoint"><![CDATA[/api/health?vast=midpoint]]></Tracking>
              <Tracking event="thirdQuartile"><![CDATA[/api/health?vast=thirdQuartile]]></Tracking>
              <Tracking event="complete"><![CDATA[/api/health?vast=complete]]></Tracking>
              <Tracking event="skip"><![CDATA[/api/health?vast=skip]]></Tracking>
            </TrackingEvents>
            <VideoClicks>
              <ClickThrough><![CDATA[https://example.com/advertiser-landing]]></ClickThrough>
            </VideoClicks>
            <MediaFiles>
              <MediaFile delivery="progressive" type="video/webm" bitrate="220" width="1280" height="720" codec="vp9"><![CDATA[/sample-ad.webm]]></MediaFile>
              <MediaFile delivery="progressive" type="video/mp4" bitrate="260" width="1280" height="720" codec="h264"><![CDATA[/sample-ad.mp4]]></MediaFile>
            </MediaFiles>
          </Linear>
        </Creative>
      </Creatives>
    </InLine>
  </Ad>
</VAST>`;
