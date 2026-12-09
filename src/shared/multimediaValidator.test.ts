import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAllowedExternalThumbnailUrl,
  parseSocialMediaUrl,
  parseYouTubeUrl,
  SOCIAL_PLATFORM_PROVIDERS,
} from './multimediaValidator';
import { previewSocialMediaUrl, previewYouTubeUrl } from '../server/services/multimediaService';

test('YouTube URL parser supports watch, youtu.be, shorts, and embed and outputs youtube-nocookie.com', () => {
  const cases = [
    {
      input: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=shared',
      expectedId: 'dQw4w9WgXcQ',
      expectedType: 'VIDEO',
    },
    {
      input: 'https://youtu.be/M7lc1UVf-VE?t=12',
      expectedId: 'M7lc1UVf-VE',
      expectedType: 'VIDEO',
    },
    {
      input: 'https://www.youtube.com/shorts/abcDEF123_-',
      expectedId: 'abcDEF123_-',
      expectedType: 'SHORT',
    },
    {
      input: 'https://www.youtube-nocookie.com/embed/9bZkp7q19f0',
      expectedId: '9bZkp7q19f0',
      expectedType: 'VIDEO',
    },
  ];

  for (const c of cases) {
    const res = parseYouTubeUrl(c.input);
    assert.equal(res.ok, true, `Expected valid YouTube URL for ${c.input}`);
    if (res.ok) {
      assert.equal(res.data.videoId, c.expectedId);
      assert.equal(res.data.contentType, c.expectedType);
      assert.ok(
        res.data.embedUrl.startsWith(`https://www.youtube-nocookie.com/embed/${c.expectedId}`),
        `Expected privacy-enhanced embed URL, got ${res.data.embedUrl}`
      );
      assert.ok(res.data.defaultThumbnailUrl.startsWith('https://i.ytimg.com/vi/'));
    }
  }
});

test('YouTube URL parser strictly rejects unknown domains, lookalikes, XSS, iframe HTML, IPs, and credentials', () => {
  const malicious = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>',
    'https://evil-youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.attacker.test/watch?v=dQw4w9WgXcQ',
    'https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://127.0.0.1/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short',
    'https://vimeo.com/12345678',
  ];

  for (const bad of malicious) {
    const res = parseYouTubeUrl(bad);
    assert.equal(res.ok, false, `Expected rejection for: ${bad}`);
  }
});

test('Social Media provider registry detects Instagram, Facebook, TikTok, and X accurately', () => {
  assert.equal(SOCIAL_PLATFORM_PROVIDERS.length, 4);

  const igPost = parseSocialMediaUrl('https://www.instagram.com/p/C8aBcDeFgHi/?utm_source=ig_web');
  assert.equal(igPost.ok, true);
  if (igPost.ok) {
    assert.equal(igPost.data.platform, 'INSTAGRAM');
    assert.equal(igPost.data.contentType, 'POST');
    assert.equal(igPost.data.embedUrl, 'https://www.instagram.com/p/C8aBcDeFgHi/embed/captioned/');
    assert.equal(igPost.data.supportsIframeEmbed, true);
  }

  const igReel = parseSocialMediaUrl('https://instagram.com/reel/CxYz1234567/');
  assert.equal(igReel.ok, true);
  if (igReel.ok) {
    assert.equal(igReel.data.platform, 'INSTAGRAM');
    assert.equal(igReel.data.contentType, 'REEL');
    assert.equal(igReel.data.embedUrl, 'https://www.instagram.com/reel/CxYz1234567/embed/captioned/');
  }

  const fbPost = parseSocialMediaUrl('https://www.facebook.com/smkalihsan/posts/1234567890');
  assert.equal(fbPost.ok, true);
  if (fbPost.ok) {
    assert.equal(fbPost.data.platform, 'FACEBOOK');
    assert.equal(fbPost.data.contentType, 'POST');
    assert.ok(fbPost.data.embedUrl?.startsWith('https://www.facebook.com/plugins/post.php?href='));
    assert.equal(fbPost.data.supportsIframeEmbed, true);
  }

  const fbWatch = parseSocialMediaUrl('https://fb.watch/abc123XYZ/');
  assert.equal(fbWatch.ok, true);
  if (fbWatch.ok) {
    assert.equal(fbWatch.data.platform, 'FACEBOOK');
    assert.equal(fbWatch.data.contentType, 'VIDEO');
    assert.ok(fbWatch.data.embedUrl?.startsWith('https://www.facebook.com/plugins/video.php?href='));
    assert.equal(fbWatch.data.supportsIframeEmbed, true);
  }

  const ttVideo = parseSocialMediaUrl('https://www.tiktok.com/@smkalihsan/video/7351234567890123456');
  assert.equal(ttVideo.ok, true);
  if (ttVideo.ok) {
    assert.equal(ttVideo.data.platform, 'TIKTOK');
    assert.equal(ttVideo.data.contentType, 'VIDEO');
    assert.equal(ttVideo.data.externalId, '7351234567890123456');
    assert.equal(ttVideo.data.embedUrl, 'https://www.tiktok.com/embed/v2/7351234567890123456');
    assert.equal(ttVideo.data.supportsIframeEmbed, true);
  }

  const xPost = parseSocialMediaUrl('https://x.com/kemdikbud_ri/status/1800123456789012345');
  assert.equal(xPost.ok, true);
  if (xPost.ok) {
    assert.equal(xPost.data.platform, 'X');
    assert.equal(xPost.data.contentType, 'POST');
    assert.equal(xPost.data.externalId, '1800123456789012345');
    assert.ok(xPost.data.embedUrl?.includes('platform.twitter.com/embed/Tweet.html?id=1800123456789012345'));
  }
});

test('Social Media parser rejects unsupported domains, arbitrary embeds, and SSRF/XSS vectors', () => {
  const badUrls = [
    'https://evil.example.com/p/123456',
    'https://instagram.com.evil.test/p/123456',
    'javascript:alert(document.domain)',
    'data:text/html,<h1>phish</h1>',
    '<script>alert(1)</script>',
    'http://169.254.169.254/latest/meta-data/',
    'https://localhost/p/12345',
    'https://user:secret@x.com/test/status/1234567890',
    'https://www.instagram.com/explore/',
    'https://x.com/home',
  ];

  for (const url of badUrls) {
    const res = parseSocialMediaUrl(url);
    assert.equal(res.ok, false, `Expected social parser to reject: ${url}`);
  }
});

test('Thumbnail allowlist only permits trusted HTTPS CDN hosts', () => {
  assert.equal(isAllowedExternalThumbnailUrl('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'), true);
  assert.equal(isAllowedExternalThumbnailUrl('https://p16-sign.tiktokcdn.com/obj/thumb.jpg'), true);
  assert.equal(isAllowedExternalThumbnailUrl('http://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'), false);
  assert.equal(isAllowedExternalThumbnailUrl('https://attacker.example/track.png'), false);
  assert.equal(isAllowedExternalThumbnailUrl('javascript:alert(1)'), false);
});

test('SSRF-safe preview services handle official oEmbed success and graceful fallback when blocked', async () => {
  // 1. Mock verified YouTube oEmbed response
  const okFetch = (async () =>
    new Response(
      JSON.stringify({
        title: 'Profil Resmi Sekolah Kejuruan 2026',
        author_name: 'Kanal Resmi Sekolah',
        thumbnail_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as unknown as typeof fetch;

  const ytOk = await previewYouTubeUrl('https://youtu.be/dQw4w9WgXcQ', { fetchImpl: okFetch });
  assert.equal(ytOk.ok, true);
  if (ytOk.ok) {
    assert.equal(ytOk.data.metadataStatus, 'OEMBED_VERIFIED');
    assert.equal(ytOk.data.embedAvailable, true);
    assert.equal(ytOk.data.suggestedTitle, 'Profil Resmi Sekolah Kejuruan 2026');
    assert.equal(ytOk.data.authorName, 'Kanal Resmi Sekolah');
    assert.equal(ytOk.data.fallbackNotice, null);
  }

  // 2. Mock 401/403 embedding-disabled YouTube response -> honest fallback
  const blockedFetch = (async () => new Response('Forbidden', { status: 403 })) as unknown as typeof fetch;
  const ytBlocked = await previewYouTubeUrl('https://youtu.be/dQw4w9WgXcQ', { fetchImpl: blockedFetch });
  assert.equal(ytBlocked.ok, true);
  if (ytBlocked.ok) {
    assert.equal(ytBlocked.data.metadataStatus, 'FALLBACK_BASIC');
    assert.equal(ytBlocked.data.embedAvailable, false);
    assert.ok(ytBlocked.data.fallbackNotice && ytBlocked.data.fallbackNotice.length > 10);
  }

  // 3. Mock verified TikTok oEmbed response
  const ttOkFetch = (async () =>
    new Response(
      JSON.stringify({
        title: 'Kegiatan Pramuka dan Ekstrakurikuler',
        author_name: 'OSIS Sekolah',
        thumbnail_url: 'https://p16-sign.tiktokcdn.com/thumb.jpg',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as unknown as typeof fetch;

  const ttPreview = await previewSocialMediaUrl(
    'https://www.tiktok.com/@smkalihsan/video/7351234567890123456',
    { fetchImpl: ttOkFetch }
  );
  assert.equal(ttPreview.ok, true);
  if (ttPreview.ok) {
    assert.equal(ttPreview.data.platform, 'TIKTOK');
    assert.equal(ttPreview.data.metadataStatus, 'OEMBED_VERIFIED');
    assert.equal(ttPreview.data.embedAvailable, true);
    assert.equal(ttPreview.data.suggestedTitle, 'Kegiatan Pramuka dan Ekstrakurikuler');
  }

  // 4. Fallback-only short TikTok share URL -> never fails, returns honest fallback
  const ttShort = await previewSocialMediaUrl('https://vm.tiktok.com/ZM8AbCdEf/', { skipNetwork: true });
  assert.equal(ttShort.ok, true);
  if (ttShort.ok) {
    assert.equal(ttShort.data.platform, 'TIKTOK');
    assert.equal(ttShort.data.embedAvailable, false);
    assert.equal(ttShort.data.metadataStatus, 'FALLBACK_ONLY');
    assert.ok(ttShort.data.fallbackNotice);
  }
});
