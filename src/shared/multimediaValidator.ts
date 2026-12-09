import {
  SOCIAL_PLATFORM_LABELS,
  type SocialContentType,
  type SocialParsedUrl,
  type SocialPlatform,
  type YouTubeParsedUrl,
} from './multimediaTypes';

export type UrlParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string };

const YOUTUBE_ID_RX = /^[A-Za-z0-9_-]{11}$/;
const INSTAGRAM_CODE_RX = /^[A-Za-z0-9_-]{5,64}$/;
const TIKTOK_ID_RX = /^[0-9]{6,30}$/;
const X_TWEET_ID_RX = /^[0-9]{6,30}$/;
const X_HANDLE_RX = /^[A-Za-z0-9_]{1,32}$/;

const YOUTUBE_ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
]);

const ALLOWED_THUMBNAIL_HOST_SUFFIXES = [
  'i.ytimg.com',
  'img.youtube.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'twimg.com',
  'cdninstagram.com',
  'fbcdn.net',
];

function isPrivateOrIpHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('[') ||
    host.includes(':')
  ) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return true;
  }
  return false;
}

function parseSafeHttpUrl(rawInput: string): UrlParseResult<URL> {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, code: 'URL_REQUIRED', message: 'Tautan URL wajib diisi.' };
  }
  if (trimmed.length > 500) {
    return { ok: false, code: 'URL_TOO_LONG', message: 'Panjang URL maksimal 500 karakter.' };
  }
  if (/[<>"'`]/.test(trimmed) || /<iframe|<script/i.test(trimmed)) {
    return {
      ok: false,
      code: 'HTML_NOT_ALLOWED',
      message: 'Cukup tempel tautan URL biasa; kode iframe atau HTML tidak diizinkan.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'Format URL tidak valid. Pastikan diawali https://',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      code: 'UNSAFE_SCHEME',
      message: 'Skema URL tidak aman. Hanya tautan https:// dari platform resmi yang diizinkan.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'CREDENTIALS_FORBIDDEN',
      message: 'URL tidak boleh mengandung nama pengguna atau kata sandi tertanam.',
    };
  }

  if (parsed.port && parsed.port !== '443' && parsed.port !== '80') {
    return {
      ok: false,
      code: 'NON_STANDARD_PORT',
      message: 'Port khusus pada URL tidak diizinkan.',
    };
  }

  if (isPrivateOrIpHost(parsed.hostname)) {
    return {
      ok: false,
      code: 'DISALLOWED_HOST',
      message: 'Alamat IP atau host internal tidak diizinkan.',
    };
  }

  return { ok: true, data: parsed };
}

export function isAllowedExternalThumbnailUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/api/v1/media/public/')) return true;
  const safe = parseSafeHttpUrl(trimmed);
  if (!safe.ok || safe.data.protocol !== 'https:') return false;
  const host = safe.data.hostname.toLowerCase();
  return ALLOWED_THUMBNAIL_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

/**
 * Strictly parses official YouTube URLs:
 * - youtube.com/watch?v=
 * - youtu.be/
 * - youtube.com/shorts/
 * - youtube.com/embed/
 */
export function parseYouTubeUrl(rawInput: string): UrlParseResult<YouTubeParsedUrl> {
  const safe = parseSafeHttpUrl(rawInput);
  if (!safe.ok) return safe;

  const parsed = safe.data;
  const host = parsed.hostname.toLowerCase();

  if (!YOUTUBE_ALLOWED_HOSTS.has(host)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_YOUTUBE_DOMAIN',
      message:
        'Domain bukan YouTube resmi. Gunakan tautan dari youtube.com atau youtu.be.',
    };
  }

  let videoId: string | null = null;
  let contentType: 'VIDEO' | 'SHORT' = 'VIDEO';

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    if (YOUTUBE_ID_RX.test(seg)) {
      videoId = seg;
    }
  } else {
    if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
      const v = parsed.searchParams.get('v') || '';
      if (YOUTUBE_ID_RX.test(v)) {
        videoId = v;
      }
    } else {
      const shortsMatch = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      if (shortsMatch) {
        videoId = shortsMatch[1];
        contentType = 'SHORT';
      } else {
        const embedMatch = parsed.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})(?:\/|$)/);
        if (embedMatch) {
          videoId = embedMatch[1];
        }
      }
    }
  }

  if (!videoId) {
    return {
      ok: false,
      code: 'INVALID_YOUTUBE_VIDEO_ID',
      message:
        'ID video YouTube tidak ditemukan. Gunakan format youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..., atau youtube.com/embed/...',
    };
  }

  return {
    ok: true,
    data: {
      platform: 'YOUTUBE',
      videoId,
      contentType,
      canonicalUrl:
        contentType === 'SHORT'
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`,
      defaultThumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    },
  };
}

interface SocialPlatformProvider {
  platform: SocialPlatform;
  hosts: ReadonlySet<string>;
  parse(parsed: URL): SocialParsedUrl | null;
}

// Extensible provider registry so additional platforms can be added cleanly later
export const SOCIAL_PLATFORM_PROVIDERS: readonly SocialPlatformProvider[] = [
  {
    platform: 'INSTAGRAM',
    hosts: new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']),
    parse(parsed: URL): SocialParsedUrl | null {
      const match = parsed.pathname.match(/^\/(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})(?:\/|$)/);
      if (!match) return null;
      const rawKind = match[1];
      const shortcode = match[2];
      if (!INSTAGRAM_CODE_RX.test(shortcode)) return null;
      const isReel = rawKind === 'reel' || rawKind === 'reels';
      const pathSegment = isReel ? 'reel' : rawKind === 'tv' ? 'tv' : 'p';
      const contentType: SocialContentType = isReel ? 'REEL' : rawKind === 'tv' ? 'VIDEO' : 'POST';
      const canonicalUrl = `https://www.instagram.com/${pathSegment}/${shortcode}/`;
      const embedUrl = `https://www.instagram.com/${pathSegment}/${shortcode}/embed/captioned/`;
      return {
        platform: 'INSTAGRAM',
        platformLabel: SOCIAL_PLATFORM_LABELS.INSTAGRAM,
        contentType,
        canonicalUrl,
        embedUrl,
        externalId: shortcode,
        supportsIframeEmbed: true,
      };
    },
  },
  {
    platform: 'FACEBOOK',
    hosts: new Set([
      'facebook.com',
      'www.facebook.com',
      'm.facebook.com',
      'web.facebook.com',
      'fb.watch',
    ]),
    parse(parsed: URL): SocialParsedUrl | null {
      const host = parsed.hostname.toLowerCase();
      const pathname = parsed.pathname;

      if (host === 'fb.watch') {
        const code = pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
        if (!code || code.length < 4) return null;
        const canonicalUrl = `https://fb.watch/${code}/`;
        const embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=true&width=500`;
        return {
          platform: 'FACEBOOK',
          platformLabel: SOCIAL_PLATFORM_LABELS.FACEBOOK,
          contentType: 'VIDEO',
          canonicalUrl,
          embedUrl,
          externalId: code,
          supportsIframeEmbed: true,
        };
      }

      const isVideoPath =
        /^\/(watch\/?|reel\/[^/]+|[^/]+\/videos\/[^/]+|videos\/[^/]+|share\/v\/[^/]+|share\/r\/[^/]+)/i.test(
          pathname
        );
      const isPostPath =
        /^\/(permalink\.php|story\.php|photo\.php|photo\/?|[^/]+\/posts\/[^/]+|[^/]+\/photos\/[^/]+|share\/p\/[^/]+)/i.test(
          pathname
        );

      if (!isVideoPath && !isPostPath) {
        return null;
      }

      // Preserve safe query params for permalink.php / watch?v=...
      const safeSearch = new URLSearchParams();
      for (const allowedParam of ['v', 'story_fbid', 'id', 'fbid']) {
        const val = parsed.searchParams.get(allowedParam);
        if (val && /^[A-Za-z0-9._-]{1,80}$/.test(val)) {
          safeSearch.set(allowedParam, val);
        }
      }
      const queryStr = safeSearch.toString();
      const canonicalUrl = `https://www.facebook.com${pathname}${queryStr ? `?${queryStr}` : ''}`;
      const pluginType = isVideoPath ? 'video.php' : 'post.php';
      const embedUrl = `https://www.facebook.com/plugins/${pluginType}?href=${encodeURIComponent(canonicalUrl)}&show_text=true&width=500`;

      return {
        platform: 'FACEBOOK',
        platformLabel: SOCIAL_PLATFORM_LABELS.FACEBOOK,
        contentType: isVideoPath ? 'VIDEO' : 'POST',
        canonicalUrl,
        embedUrl,
        externalId: safeSearch.get('v') || safeSearch.get('story_fbid') || pathname.split('/').filter(Boolean).pop() || null,
        supportsIframeEmbed: true,
      };
    },
  },
  {
    platform: 'TIKTOK',
    hosts: new Set(['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com']),
    parse(parsed: URL): SocialParsedUrl | null {
      const host = parsed.hostname.toLowerCase();
      if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
        const code = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
        if (!code || !/^[A-Za-z0-9_-]{4,40}$/.test(code)) return null;
        return {
          platform: 'TIKTOK',
          platformLabel: SOCIAL_PLATFORM_LABELS.TIKTOK,
          contentType: 'VIDEO',
          canonicalUrl: `https://${host}/${code}/`,
          embedUrl: null,
          externalId: code,
          supportsIframeEmbed: false,
        };
      }

      const userVideoMatch = parsed.pathname.match(/^\/(@[A-Za-z0-9._-]{1,40})\/video\/([0-9]{6,30})(?:\/|$)/);
      const plainVideoMatch = parsed.pathname.match(/^\/(?:v|video|embed\/v2)\/([0-9]{6,30})(?:\.html|\/|$)/);
      const videoId = userVideoMatch?.[2] || plainVideoMatch?.[1] || null;
      if (!videoId || !TIKTOK_ID_RX.test(videoId)) return null;

      const handle = userVideoMatch?.[1] || null;
      const canonicalUrl = handle
        ? `https://www.tiktok.com/${handle}/video/${videoId}`
        : `https://www.tiktok.com/video/${videoId}`;
      const embedUrl = `https://www.tiktok.com/embed/v2/${videoId}`;

      return {
        platform: 'TIKTOK',
        platformLabel: SOCIAL_PLATFORM_LABELS.TIKTOK,
        contentType: 'VIDEO',
        canonicalUrl,
        embedUrl,
        externalId: videoId,
        supportsIframeEmbed: true,
      };
    },
  },
  {
    platform: 'X',
    hosts: new Set(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']),
    parse(parsed: URL): SocialParsedUrl | null {
      const match = parsed.pathname.match(/^\/([A-Za-z0-9_]{1,32})\/status(?:es)?\/([0-9]{6,30})(?:\/|$)/);
      if (!match) return null;
      const handle = match[1];
      const tweetId = match[2];
      if (!X_HANDLE_RX.test(handle) || !X_TWEET_ID_RX.test(tweetId)) return null;

      const canonicalUrl = `https://x.com/${handle}/status/${tweetId}`;
      const embedUrl = `https://platform.twitter.com/embed/Tweet.html?id=${tweetId}&dnt=true`;

      return {
        platform: 'X',
        platformLabel: SOCIAL_PLATFORM_LABELS.X,
        contentType: 'POST',
        canonicalUrl,
        embedUrl,
        externalId: tweetId,
        supportsIframeEmbed: true,
      };
    },
  },
];

export function parseSocialMediaUrl(rawInput: string): UrlParseResult<SocialParsedUrl> {
  const safe = parseSafeHttpUrl(rawInput);
  if (!safe.ok) return safe;

  const parsed = safe.data;
  const host = parsed.hostname.toLowerCase();

  for (const provider of SOCIAL_PLATFORM_PROVIDERS) {
    if (provider.hosts.has(host)) {
      const result = provider.parse(parsed);
      if (!result) {
        return {
          ok: false,
          code: 'UNSUPPORTED_POST_PATH',
          message: `Tautan ${SOCIAL_PLATFORM_LABELS[provider.platform]} bukan tautan postingan/video yang didukung. Salin tautan langsung ke postingan atau video publik.`,
        };
      }
      return { ok: true, data: result };
    }
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_SOCIAL_PLATFORM',
    message:
      'Platform belum didukung atau domain tidak dikenali. Gunakan tautan resmi dari Instagram, Facebook, TikTok, atau X (Twitter).',
  };
}
