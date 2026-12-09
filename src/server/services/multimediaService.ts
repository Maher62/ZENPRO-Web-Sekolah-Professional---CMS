import type {
  SocialPreviewResponse,
  YouTubePreviewResponse,
} from '../../shared/multimediaTypes';
import {
  isAllowedExternalThumbnailUrl,
  parseSocialMediaUrl,
  parseYouTubeUrl,
  type UrlParseResult,
} from '../../shared/multimediaValidator';

const OEMBED_TIMEOUT_MS = 4000;
const OEMBED_MAX_BYTES = 64 * 1024;

export type FetchLike = (
  input: string | URL,
  init?: RequestInit
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

interface OEmbedJson {
  title?: unknown;
  author_name?: unknown;
  thumbnail_url?: unknown;
  html?: unknown;
}

/**
 * Strictly calls ONLY hardcoded official oEmbed endpoints (never arbitrary user URLs),
 * with redirect blocking, timeout cap, and response-size cap to prevent SSRF.
 */
async function fetchOfficialOEmbed(
  endpointUrl: string,
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike
): Promise<{ ok: true; data: OEmbedJson } | { ok: false; reason: string }> {
  // Defense-in-depth: double-check hardcoded official oEmbed host allowlist
  const parsed = new URL(endpointUrl);
  const allowedOEmbedHosts = new Set([
    'www.youtube.com',
    'www.tiktok.com',
    'publish.twitter.com',
  ]);
  if (parsed.protocol !== 'https:' || !allowedOEmbedHosts.has(parsed.hostname)) {
    return { ok: false, reason: 'Disallowed oEmbed host.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OEMBED_TIMEOUT_MS);

  try {
    const response = await fetchImpl(endpointUrl, {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ZENPRO-School-CMS/10.2A',
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        reason: `Platform mengembalikan status HTTP ${response.status}. Postingan mungkin privat, dihapus, atau menolak embed.`,
      };
    }

    const rawText = await response.text();
    if (rawText.length > OEMBED_MAX_BYTES) {
      return { ok: false, reason: 'Respons metadata melebihi batas ukuran aman.' };
    }

    const json = JSON.parse(rawText) as OEmbedJson;
    return { ok: true, data: json };
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      reason: isAbort
        ? 'Permintaan metadata ke platform melebihi batas waktu.'
        : 'Metadata otomatis dari platform tidak dapat dimuat saat ini.',
    };
  } finally {
    clearTimeout(timer);
  }
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Extracts plain-text preview snippet from X oEmbed HTML without ever trusting or storing raw HTML.
 */
function extractSafeXExcerpt(htmlRaw: unknown): string {
  if (typeof htmlRaw !== 'string') return '';
  const pMatch = htmlRaw.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const source = pMatch ? pMatch[1] : htmlRaw;
  return source
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

export async function previewYouTubeUrl(
  rawUrl: string,
  options?: { fetchImpl?: FetchLike; skipNetwork?: boolean }
): Promise<UrlParseResult<YouTubePreviewResponse>> {
  const parsed = parseYouTubeUrl(rawUrl);
  if (!parsed.ok) return parsed;

  const { videoId, contentType, canonicalUrl, embedUrl, defaultThumbnailUrl } = parsed.data;

  if (options?.skipNetwork) {
    return {
      ok: true,
      data: {
        valid: true,
        videoId,
        contentType,
        canonicalUrl,
        embedUrl,
        thumbnailUrl: defaultThumbnailUrl,
        suggestedTitle: '',
        authorName: null,
        embedAvailable: true,
        metadataStatus: 'FALLBACK_BASIC',
        fallbackNotice:
          'Metadata otomatis belum diambil. Anda dapat mengisi judul & deskripsi video secara langsung.',
      },
    };
  }

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const oembed = await fetchOfficialOEmbed(oembedUrl, options?.fetchImpl);

  if (oembed.ok) {
    const title = cleanText(oembed.data.title, 200);
    const authorName = cleanText(oembed.data.author_name, 120) || null;
    const candidateThumb =
      typeof oembed.data.thumbnail_url === 'string' &&
      isAllowedExternalThumbnailUrl(oembed.data.thumbnail_url)
        ? oembed.data.thumbnail_url
        : defaultThumbnailUrl;

    return {
      ok: true,
      data: {
        valid: true,
        videoId,
        contentType,
        canonicalUrl,
        embedUrl,
        thumbnailUrl: candidateThumb,
        suggestedTitle: title,
        authorName,
        embedAvailable: true,
        metadataStatus: 'OEMBED_VERIFIED',
        fallbackNotice: null,
      },
    };
  }

  // Honest fallback when video is unavailable, private, or embedding is blocked
  const unavailableLikely = oembed.reason.includes('401') || oembed.reason.includes('403') || oembed.reason.includes('404');
  return {
    ok: true,
    data: {
      valid: true,
      videoId,
      contentType,
      canonicalUrl,
      embedUrl,
      thumbnailUrl: defaultThumbnailUrl,
      suggestedTitle: '',
      authorName: null,
      embedAvailable: !unavailableLikely,
      metadataStatus: 'FALLBACK_BASIC',
      fallbackNotice: unavailableLikely
        ? `${oembed.reason} Pengunjung tetap dapat membuka video langsung di YouTube melalui kartu fallback.`
        : `${oembed.reason} Silakan isi judul video secara manual.`,
    },
  };
}

export async function previewSocialMediaUrl(
  rawUrl: string,
  options?: { fetchImpl?: FetchLike; skipNetwork?: boolean }
): Promise<UrlParseResult<SocialPreviewResponse>> {
  const parsed = parseSocialMediaUrl(rawUrl);
  if (!parsed.ok) return parsed;

  const {
    platform,
    platformLabel,
    contentType,
    canonicalUrl,
    embedUrl,
    externalId,
    supportsIframeEmbed,
  } = parsed.data;

  // TikTok & X provide public no-key official oEmbed endpoints
  if (!options?.skipNetwork && platform === 'TIKTOK') {
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
    const oembed = await fetchOfficialOEmbed(oembedUrl, options?.fetchImpl);
    if (oembed.ok) {
      const title = cleanText(oembed.data.title, 200);
      const authorName = cleanText(oembed.data.author_name, 120) || null;
      const thumb =
        typeof oembed.data.thumbnail_url === 'string' &&
        isAllowedExternalThumbnailUrl(oembed.data.thumbnail_url)
          ? oembed.data.thumbnail_url
          : null;

      return {
        ok: true,
        data: {
          valid: true,
          platform,
          platformLabel,
          contentType,
          canonicalUrl,
          embedUrl,
          externalId,
          suggestedTitle: title || `Video TikTok${authorName ? ` oleh ${authorName}` : ''}`,
          suggestedCaption: title,
          authorName,
          thumbnailUrl: thumb,
          embedAvailable: true,
          metadataStatus: 'OEMBED_VERIFIED',
          fallbackNotice: null,
        },
      };
    }

    const blocked = oembed.reason.includes('401') || oembed.reason.includes('403') || oembed.reason.includes('404');
    return {
      ok: true,
      data: {
        valid: true,
        platform,
        platformLabel,
        contentType,
        canonicalUrl,
        embedUrl,
        externalId,
        suggestedTitle: '',
        suggestedCaption: '',
        authorName: null,
        thumbnailUrl: null,
        embedAvailable: !blocked,
        metadataStatus: blocked ? 'FALLBACK_ONLY' : 'OFFICIAL_EMBED_READY',
        fallbackNotice: blocked
          ? `${oembed.reason} Tampilan publik akan menggunakan kartu fallback dengan tombol Buka Postingan Asli.`
          : `${oembed.reason} Pratinjau embed resmi tetap disiapkan dengan fallback otomatis.`,
      },
    };
  }

  if (!options?.skipNetwork && platform === 'X') {
    const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(canonicalUrl)}&omit_script=true&dnt=true`;
    const oembed = await fetchOfficialOEmbed(oembedUrl, options?.fetchImpl);
    if (oembed.ok) {
      const authorName = cleanText(oembed.data.author_name, 120) || null;
      const excerpt = extractSafeXExcerpt(oembed.data.html);
      return {
        ok: true,
        data: {
          valid: true,
          platform,
          platformLabel,
          contentType,
          canonicalUrl,
          embedUrl,
          externalId,
          suggestedTitle: authorName ? `Postingan X oleh ${authorName}` : 'Postingan Resmi X',
          suggestedCaption: excerpt,
          authorName,
          thumbnailUrl: null,
          embedAvailable: true,
          metadataStatus: 'OEMBED_VERIFIED',
          fallbackNotice: null,
        },
      };
    }

    const blocked = oembed.reason.includes('401') || oembed.reason.includes('403') || oembed.reason.includes('404');
    return {
      ok: true,
      data: {
        valid: true,
        platform,
        platformLabel,
        contentType,
        canonicalUrl,
        embedUrl,
        externalId,
        suggestedTitle: '',
        suggestedCaption: '',
        authorName: null,
        thumbnailUrl: null,
        embedAvailable: !blocked,
        metadataStatus: blocked ? 'FALLBACK_ONLY' : 'OFFICIAL_EMBED_READY',
        fallbackNotice: blocked
          ? `${oembed.reason} Postingan akan tampil sebagai kartu fallback resmi menuju X.`
          : `${oembed.reason} Anda tetap dapat menyimpan tautan dengan judul dan keterangan.`,
      },
    };
  }

  // Instagram & Facebook official public embeds (no Meta API key required, no scraping)
  return {
    ok: true,
    data: {
      valid: true,
      platform,
      platformLabel,
      contentType,
      canonicalUrl,
      embedUrl,
      externalId,
      suggestedTitle: '',
      suggestedCaption: '',
      authorName: null,
      thumbnailUrl: null,
      embedAvailable: supportsIframeEmbed && Boolean(embedUrl),
      metadataStatus: supportsIframeEmbed && embedUrl ? 'OFFICIAL_EMBED_READY' : 'FALLBACK_ONLY',
      fallbackNotice:
        'Embed resmi platform akan dimuat saat pengunjung memilih tampilkan pratinjau. Jika akun privat atau embed dibatasi oleh platform, kartu fallback dengan tautan asli otomatis ditampilkan.',
    },
  };
}
