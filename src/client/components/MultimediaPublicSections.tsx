import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Globe,
  Play,
  Share2,
  ShieldCheck,
  Video,
} from 'lucide-react';
import type {
  PublicMultimediaVideo,
  PublicSocialMediaPost,
  SocialPlatform,
} from '../../shared/multimediaTypes';
import type { Locale } from '../../shared/types';

function isSafeYouTubeEmbedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      (u.hostname === 'www.youtube-nocookie.com' || u.hostname === 'www.youtube.com') &&
      u.pathname.startsWith('/embed/')
    );
  } catch {
    return false;
  }
}

function isSafeSocialEmbedUrl(url: string | null): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    return [
      'www.instagram.com',
      'instagram.com',
      'www.facebook.com',
      'facebook.com',
      'www.tiktok.com',
      'platform.twitter.com',
    ].includes(u.hostname);
  } catch {
    return false;
  }
}

function getPlatformMeta(platform: SocialPlatform): {
  label: string;
  badgeClass: string;
  accentBarClass: string;
} {
  switch (platform) {
    case 'INSTAGRAM':
      return {
        label: 'Instagram',
        badgeClass: 'border-rose-200 bg-rose-50 text-rose-700',
        accentBarClass: 'bg-rose-600',
      };
    case 'FACEBOOK':
      return {
        label: 'Facebook',
        badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
        accentBarClass: 'bg-blue-600',
      };
    case 'TIKTOK':
      return {
        label: 'TikTok',
        badgeClass: 'border-slate-300 bg-slate-100 text-slate-800',
        accentBarClass: 'bg-slate-900',
      };
    case 'X':
      return {
        label: 'X (Twitter)',
        badgeClass: 'border-zinc-300 bg-zinc-100 text-zinc-800',
        accentBarClass: 'bg-zinc-900',
      };
  }
}

function formatPublishDate(iso: string | null, locale: Locale): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function YouTubeVideoCard({
  video,
  locale,
  featured = false,
  previewMode = false,
}: {
  video: PublicMultimediaVideo;
  locale: Locale;
  featured?: boolean;
  previewMode?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [thumbError, setThumbError] = useState(false);

  const safeEmbed = isSafeYouTubeEmbedUrl(video.embedUrl)
    ? `${video.embedUrl}${video.embedUrl.includes('?') ? '&' : '?'}autoplay=1`
    : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.videoId)}?rel=0&autoplay=1`;

  const canPlayInline = video.embedAvailable && !previewMode;
  const thumbnailSrc =
    !thumbError && video.thumbnailUrl
      ? video.thumbnailUrl
      : `https://i.ytimg.com/vi/${encodeURIComponent(video.videoId)}/hqdefault.jpg`;

  const dateStr = formatPublishDate(video.publishedAt, locale);

  return (
    <article
      data-testid={featured ? 'youtube-featured-card' : 'youtube-video-card'}
      className={`card-elevated flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white ${
        featured ? 'lg:grid lg:grid-cols-12' : ''
      }`}
    >
      <div className={`relative bg-slate-950 ${featured ? 'lg:col-span-7' : ''}`}>
        <div className="relative aspect-video w-full overflow-hidden">
          {playing && canPlayInline ? (
            <iframe
              title={video.title}
              src={safeEmbed}
              className="h-full w-full border-0"
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div className="relative h-full w-full">
              {!thumbError ? (
                <img
                  src={thumbnailSrc}
                  alt={video.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={() => setThumbError(true)}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#0B1F3A] text-slate-300">
                  <Film className="h-10 w-10 opacity-70" aria-hidden="true" />
                  <span className="mt-2 text-xs font-medium">YouTube Video</span>
                </div>
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />

              {canPlayInline ? (
                <button
                  type="button"
                  onClick={() => setPlaying(true)}
                  aria-label={
                    locale === 'en' ? `Play video: ${video.title}` : `Putar video: ${video.title}`
                  }
                  data-testid="youtube-play-trigger"
                  className="group absolute inset-0 flex flex-col items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/90"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-[#0B1F3A] shadow-lg transition-transform duration-200 group-hover:scale-110">
                    <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
                  </span>
                  <span className="rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                    {locale === 'en' ? 'Click to play video' : 'Klik untuk memutar video'}
                  </span>
                </button>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55 px-4 text-center text-white">
                  <Video className="h-8 w-8 text-slate-200" aria-hidden="true" />
                  <p className="mt-2 max-w-xs text-xs font-medium text-slate-100">
                    {previewMode
                      ? locale === 'en'
                        ? 'Video playback active on live site'
                        : 'Pemutar video aktif di halaman publik'
                      : locale === 'en'
                        ? 'Direct playback is unavailable for this video. Open it on YouTube.'
                        : 'Pemutaran langsung tidak tersedia untuk video ini. Buka langsung di YouTube.'}
                  </p>
                </div>
              )}

              {video.category && (
                <span className="absolute top-3 left-3 rounded-md bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-white backdrop-blur-xs">
                  {video.category}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        className={`flex flex-1 flex-col justify-between p-5 ${
          featured ? 'lg:col-span-5 lg:p-6' : ''
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
            <span className="font-mono font-semibold text-red-700">YouTube</span>
            {dateStr && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{dateStr}</span>
              </>
            )}
            {video.isFeatured && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#1D4ED8]">
                  {locale === 'en' ? 'Featured' : 'Pilihan'}
                </span>
              </>
            )}
          </div>

          <h3
            className={`text-school-primary mt-1.5 font-display font-bold leading-snug ${
              featured ? 'text-xl sm:text-2xl' : 'text-base'
            }`}
          >
            {video.title}
          </h3>

          {video.description && (
            <p
              className={`mt-2 text-xs leading-relaxed text-slate-600 ${
                featured ? 'line-clamp-4 sm:text-sm' : 'line-clamp-3'
              }`}
            >
              {video.description}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          {playing && (
            <button
              type="button"
              onClick={() => setPlaying(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              {locale === 'en' ? 'Close player' : 'Tutup pemutar'}
            </button>
          )}
          <a
            href={video.youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-school-accent ml-auto inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
          >
            <span>{locale === 'en' ? 'Watch on YouTube' : 'Tonton di YouTube'}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}

export function YouTubeShowcaseSection({
  videos,
  locale,
  title,
  description,
  layout = 'grid',
  showFeaturedSpotlight = true,
  previewMode = false,
  sectionId = 'video-sekolah',
}: {
  videos: PublicMultimediaVideo[];
  locale: Locale;
  title?: string;
  description?: string;
  layout?: 'grid' | 'carousel';
  showFeaturedSpotlight?: boolean;
  previewMode?: boolean;
  sectionId?: string;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);

  if (videos.length === 0) {
    if (!previewMode) return null;
    return (
      <section className="mx-auto max-w-6xl px-5 py-10">
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
          {locale === 'en'
            ? 'Published YouTube videos from the Multimedia module will appear here automatically.'
            : 'Video YouTube yang diterbitkan melalui modul Multimedia akan tampil otomatis di sini.'}
        </div>
      </section>
    );
  }

  const featuredVideo = showFeaturedSpotlight ? videos.find((v) => v.isFeatured) || videos[0] : null;
  const secondaryVideos = featuredVideo
    ? videos.filter((v) => v.id !== featuredVideo.id)
    : videos;

  const scrollRail = (dir: -1 | 1) => {
    if (!railRef.current) return;
    railRef.current.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  return (
    <section
      id={sectionId}
      data-testid="public-youtube-section"
      className="border-b border-slate-200 bg-white py-14 sm:py-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-school-accent font-mono text-xs font-semibold uppercase tracking-wider">
              {locale === 'en' ? 'School Multimedia' : 'Multimedia Sekolah'}
            </p>
            <h2 className="text-school-primary mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {title || (locale === 'en' ? 'School Videos' : 'Video Sekolah')}
            </h2>
            {description && (
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
            )}
          </div>

          {layout === 'carousel' && secondaryVideos.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollRail(-1)}
                aria-label={locale === 'en' ? 'Previous videos' : 'Video sebelumnya'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollRail(1)}
                aria-label={locale === 'en' ? 'Next videos' : 'Video berikutnya'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <div className="mt-8 space-y-6">
          {featuredVideo && (
            <YouTubeVideoCard
              video={featuredVideo}
              locale={locale}
              featured
              previewMode={previewMode}
            />
          )}

          {secondaryVideos.length > 0 &&
            (layout === 'carousel' ? (
              <div
                ref={railRef}
                className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
              >
                {secondaryVideos.map((video) => (
                  <div
                    key={video.id}
                    className="w-[85vw] max-w-[360px] shrink-0 snap-start sm:w-[340px]"
                  >
                    <YouTubeVideoCard
                      video={video}
                      locale={locale}
                      previewMode={previewMode}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {secondaryVideos.map((video) => (
                  <YouTubeVideoCard
                    key={video.id}
                    video={video}
                    locale={locale}
                    previewMode={previewMode}
                  />
                ))}
              </div>
            ))}
        </div>
      </div>
    </section>
  );
}

export function SocialMediaPostCard({
  post,
  locale,
  featured = false,
  previewMode = false,
}: {
  post: PublicSocialMediaPost;
  locale: Locale;
  featured?: boolean;
  previewMode?: boolean;
}) {
  const [embedLoaded, setEmbedLoaded] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  const meta = getPlatformMeta(post.platform);
  const canEmbed = post.embedAvailable && isSafeSocialEmbedUrl(post.embedUrl) && !previewMode;
  const dateStr = formatPublishDate(post.publishedAt, locale);

  return (
    <article
      data-testid={featured ? 'social-featured-card' : 'social-post-card'}
      className="card-elevated flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
    >
      <div className={`h-1 w-full ${meta.accentBarClass}`} />

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${meta.badgeClass}`}
            >
              <Share2 className="h-3 w-3" aria-hidden="true" />
              <span>{meta.label}</span>
            </span>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
              <span>{post.contentType}</span>
              {dateStr && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{dateStr}</span>
                </>
              )}
            </div>
          </div>

          <h3
            className={`text-school-primary mt-3 font-display font-bold leading-snug ${
              featured ? 'text-xl' : 'text-base'
            }`}
          >
            {post.title}
          </h3>

          {post.caption && (
            <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
              {post.caption}
            </p>
          )}

          {embedLoaded && canEmbed && post.embedUrl ? (
            <div className="mt-4 space-y-2">
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                <iframe
                  title={`${meta.label}: ${post.title}`}
                  src={post.embedUrl}
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  className={
                    post.platform === 'TIKTOK'
                      ? 'h-[480px] w-full border-0'
                      : post.platform === 'INSTAGRAM'
                        ? 'h-[440px] w-full border-0'
                        : 'h-[360px] w-full border-0'
                  }
                />
              </div>
              <p className="text-[11px] text-slate-500">
                {locale === 'en'
                  ? `If ${meta.label} restricts inline display in your browser, open the original post below.`
                  : `Jika ${meta.label} membatasi tampilan pratinjau di browser Anda, buka postingan asli di bawah.`}
              </p>
            </div>
          ) : (
            <div className="mt-4">
              {post.thumbnailUrl && !thumbFailed ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  <img
                    src={post.thumbnailUrl}
                    alt={post.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setThumbFailed(true)}
                    className="aspect-[16/10] w-full object-cover"
                  />
                </div>
              ) : (
                <div
                  data-testid="social-fallback-notice"
                  className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs text-slate-600"
                >
                  <div className="flex items-start gap-2.5">
                    {canEmbed ? (
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                    ) : (
                      <Globe className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                    <p className="leading-relaxed">
                      {canEmbed
                        ? locale === 'en'
                          ? `Official ${meta.label} preview loads only when you click "Load Official Preview" to protect visitor privacy.`
                          : `Pratinjau resmi ${meta.label} baru dimuat saat Anda mengklik "Muat Pratinjau" demi privasi dan kecepatan halaman.`
                        : locale === 'en'
                          ? `Live inline preview is unavailable for this ${meta.label} post. Use the button below to view the original post.`
                          : `Pratinjau langsung tidak tersedia untuk tautan ${meta.label} ini. Gunakan tombol di bawah untuk membuka postingan asli.`}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          {canEmbed && (
            <button
              type="button"
              onClick={() => setEmbedLoaded((prev) => !prev)}
              data-testid="social-preview-toggle"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              {embedLoaded ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{locale === 'en' ? 'Hide Preview' : 'Tutup Pratinjau'}</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{locale === 'en' ? 'Load Preview' : 'Muat Pratinjau'}</span>
                </>
              )}
            </button>
          )}

          <a
            href={post.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-school-accent ml-auto inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
          >
            <span>{locale === 'en' ? 'Open Original Post' : 'Buka Postingan Asli'}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}

export function SocialMediaShowcaseSection({
  posts,
  locale,
  title,
  description,
  layout = 'grid',
  previewMode = false,
  sectionId = 'media-sosial',
}: {
  posts: PublicSocialMediaPost[];
  locale: Locale;
  title?: string;
  description?: string;
  layout?: 'grid' | 'carousel';
  previewMode?: boolean;
  sectionId?: string;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);

  if (posts.length === 0) {
    if (!previewMode) return null;
    return (
      <section className="mx-auto max-w-6xl px-5 py-10">
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
          {locale === 'en'
            ? 'Published social media posts from the Multimedia module will appear here automatically.'
            : 'Postingan media sosial yang diterbitkan melalui modul Multimedia akan tampil otomatis di sini.'}
        </div>
      </section>
    );
  }

  const scrollRail = (dir: -1 | 1) => {
    if (!railRef.current) return;
    railRef.current.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  return (
    <section
      id={sectionId}
      data-testid="public-social-section"
      className="border-b border-slate-200 bg-[#F1F5F9] py-14 sm:py-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-school-accent font-mono text-xs font-semibold uppercase tracking-wider">
              {locale === 'en' ? 'Official Channels' : 'Kanal Resmi Sekolah'}
            </p>
            <h2 className="text-school-primary mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              {title || (locale === 'en' ? 'Follow Our Activities' : 'Ikuti Aktivitas Kami')}
            </h2>
            {description && (
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
            )}
          </div>

          {layout === 'carousel' && posts.length > 1 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollRail(-1)}
                aria-label={locale === 'en' ? 'Previous posts' : 'Postingan sebelumnya'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollRail(1)}
                aria-label={locale === 'en' ? 'Next posts' : 'Postingan berikutnya'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <div className="mt-8">
          {layout === 'carousel' ? (
            <div
              ref={railRef}
              className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
            >
              {posts.map((post) => (
                <div
                  key={post.id}
                  className="w-[85vw] max-w-[360px] shrink-0 snap-start sm:w-[340px]"
                >
                  <SocialMediaPostCard
                    post={post}
                    locale={locale}
                    previewMode={previewMode}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {posts.map((post) => (
                <SocialMediaPostCard
                  key={post.id}
                  post={post}
                  locale={locale}
                  previewMode={previewMode}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
