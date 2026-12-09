import React from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  Download,
  ExternalLink,
  GraduationCap,
  Mail,
  MapPin,
  Megaphone,
  Newspaper,
  Phone,
  PlayCircle,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  extractYouTubeVideoId,
  isSafeUrl,
  pickLocalizedText,
  type BuilderBlock,
} from '../../../shared/builderSchema';
import type { PublicCmsBundle } from '../../../shared/cmsTypes';
import type { Locale, PublicIdentityPayload } from '../../../shared/types';
import {
  SocialMediaPostCard,
  SocialMediaShowcaseSection,
  YouTubeShowcaseSection,
  YouTubeVideoCard,
} from '../MultimediaPublicSections';
import {
  AlumniMemoriesSection,
  CircularPortrait,
  GtkDirectorySection,
  PrincipalWelcomeSection,
} from '../SchoolCommunitySections';

interface BlockRendererProps {
  block: BuilderBlock;
  locale: Locale;
  identity: PublicIdentityPayload | null;
  cms: PublicCmsBundle | null;
  previewMode?: boolean;
}

function SafeLink({
  href,
  className,
  children,
  previewMode,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
  previewMode?: boolean;
}) {
  const safeHref = isSafeUrl(href) ? href : '#';
  if (previewMode) {
    return (
      <span className={className} role="button" tabIndex={-1}>
        {children}
      </span>
    );
  }
  if (safeHref.startsWith('/') && !safeHref.startsWith('//')) {
    return (
      <Link to={safeHref} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={safeHref}
      target={safeHref.startsWith('http') ? '_blank' : undefined}
      rel={safeHref.startsWith('http') ? 'noopener noreferrer' : undefined}
      className={className}
    >
      {children}
    </a>
  );
}

type BilingualObj = { id: string; en?: string };

export function BlockRenderer({ block, locale, identity, cms, previewMode = false }: BlockRendererProps) {
  const p = block.props as Record<string, unknown>;
  const txt = (key: string) => pickLocalizedText(p[key] as BilingualObj | undefined, locale);

  switch (block.blockType) {
    case 'hero_banner': {
      const theme = p.theme === 'light' ? 'light' : 'navy';
      const imageUrl = typeof p.imageUrl === 'string' && isSafeUrl(p.imageUrl) ? p.imageUrl : '';
      const primaryUrl = typeof p.primaryCtaUrl === 'string' ? p.primaryCtaUrl : '#';
      const secondaryUrl = typeof p.secondaryCtaUrl === 'string' ? p.secondaryCtaUrl : '/admin/login';
      const isDark = theme === 'navy';

      return (
        <section
          className={
            isDark
              ? 'bg-[#0B1F3A] text-white'
              : 'border-b border-slate-200 bg-slate-50 text-slate-900'
          }
        >
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-12 lg:grid-cols-12 lg:py-16">
            <div className="space-y-4 lg:col-span-7">
              {txt('kicker') && (
                <p
                  className={`font-mono text-xs font-semibold uppercase tracking-wider ${
                    isDark ? 'text-blue-200' : 'text-[#1D4ED8]'
                  }`}
                >
                  {txt('kicker')}
                </p>
              )}
              <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {txt('headline') || identity?.school.schoolName || (locale === 'en' ? 'Official School Portal' : 'Website Resmi Sekolah')}
              </h1>
              {txt('subheadline') && (
                <p
                  className={`max-w-2xl text-sm leading-relaxed sm:text-base ${
                    isDark ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  {txt('subheadline')}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {txt('primaryCtaLabel') && (
                  <SafeLink
                    href={primaryUrl}
                    previewMode={previewMode}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB]"
                  >
                    <span>{txt('primaryCtaLabel')}</span>
                    <ArrowRight className="h-4 w-4" />
                  </SafeLink>
                )}
                {txt('secondaryCtaLabel') && (
                  <SafeLink
                    href={secondaryUrl}
                    previewMode={previewMode}
                    className={`inline-flex items-center gap-2 rounded-lg border px-5 py-2.5 text-xs font-semibold transition-colors ${
                      isDark
                        ? 'border-white/25 text-white hover:bg-white/10'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span>{txt('secondaryCtaLabel')}</span>
                  </SafeLink>
                )}
              </div>
            </div>

            {imageUrl && (
              <figure className="overflow-hidden rounded-xl border border-white/15 bg-slate-900/20 lg:col-span-5">
                <img
                  src={imageUrl}
                  alt={txt('imageCaption') || txt('headline')}
                  className="aspect-[16/10] w-full object-cover"
                />
                {txt('imageCaption') && (
                  <figcaption
                    className={`px-4 py-2.5 text-[11px] ${
                      isDark ? 'bg-slate-950/50 text-slate-300' : 'bg-white text-slate-500'
                    }`}
                  >
                    {txt('imageCaption')}
                  </figcaption>
                )}
              </figure>
            )}
          </div>
        </section>
      );
    }

    case 'heading': {
      const level = p.level === 'h1' || p.level === 'h3' ? p.level : 'h2';
      const align = p.align === 'center' ? 'text-center mx-auto' : 'text-left';
      const Tag = level;
      const sizeClass =
        level === 'h1'
          ? 'text-3xl sm:text-4xl'
          : level === 'h3'
            ? 'text-xl sm:text-2xl'
            : 'text-2xl sm:text-3xl';

      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <div className={`max-w-3xl ${align}`}>
            <Tag className={`font-display font-bold tracking-tight text-slate-900 ${sizeClass}`}>
              {txt('text')}
            </Tag>
            {txt('subtitle') && <p className="mt-2 text-sm text-slate-600">{txt('subtitle')}</p>}
          </div>
        </section>
      );
    }

    case 'rich_text': {
      const paragraphsId = Array.isArray(p.paragraphsId) ? p.paragraphsId.map(String) : [];
      const paragraphsEn = Array.isArray(p.paragraphsEn) ? p.paragraphsEn.map(String) : [];
      const activeParagraphs =
        locale === 'en' && paragraphsEn.some((s) => s.trim().length > 0) ? paragraphsEn : paragraphsId;
      const callout = txt('callout');

      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <div className="max-w-4xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            {txt('title') && (
              <h2 className="font-display text-xl font-bold text-slate-900">{txt('title')}</h2>
            )}
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
              {activeParagraphs.length === 0 ? (
                <p className="text-slate-500">
                  {locale === 'en' ? 'No text paragraphs configured yet.' : 'Belum ada paragraf teks diisi.'}
                </p>
              ) : (
                activeParagraphs.map((para, idx) => <p key={idx}>{para}</p>)
              )}
            </div>
            {callout && (
              <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs font-medium text-[#0B1F3A]">
                {callout}
              </div>
            )}
          </div>
        </section>
      );
    }

    case 'image': {
      const imageUrl = typeof p.imageUrl === 'string' && isSafeUrl(p.imageUrl) ? p.imageUrl : '';
      const ratioClass =
        p.aspectRatio === '4:3'
          ? 'aspect-[4/3]'
          : p.aspectRatio === 'auto'
            ? ''
            : 'aspect-[16/9]';

      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <figure className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={txt('alt') || txt('caption') || 'School image'}
                className={`w-full object-cover ${ratioClass}`}
              />
            ) : (
              <div className="flex h-48 items-center justify-center bg-slate-100 text-xs text-slate-500">
                Belum ada gambar dipilih
              </div>
            )}
            {txt('caption') && (
              <figcaption className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-600">
                {txt('caption')}
              </figcaption>
            )}
          </figure>
        </section>
      );
    }

    case 'image_gallery': {
      const columns = p.columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3';
      const items = Array.isArray(p.items)
        ? (p.items as Array<{ imageUrl?: string; caption?: BilingualObj }>)
        : [];

      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          {txt('title') && (
            <h2 className="mb-5 font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
          )}
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              Belum ada foto pada galeri ini.
            </div>
          ) : (
            <div className={`grid gap-4 ${columns}`}>
              {items.map((item, idx) => (
                <figure key={idx} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {item.imageUrl && isSafeUrl(item.imageUrl) && (
                    <img
                      src={item.imageUrl}
                      alt={pickLocalizedText(item.caption, locale) || `Gallery ${idx + 1}`}
                      className="aspect-[16/10] w-full object-cover"
                    />
                  )}
                  {pickLocalizedText(item.caption, locale) && (
                    <figcaption className="px-3.5 py-2.5 text-xs text-slate-600">
                      {pickLocalizedText(item.caption, locale)}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          )}
        </section>
      );
    }

    case 'video_embed': {
      const youtubeUrl = typeof p.youtubeUrl === 'string' ? p.youtubeUrl : '';
      const videoId = extractYouTubeVideoId(youtubeUrl);

      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            {txt('title') && (
              <h2 className="font-display text-xl font-bold text-slate-900">{txt('title')}</h2>
            )}
            {txt('description') && <p className="mt-1 text-xs text-slate-600">{txt('description')}</p>}
            <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
              {videoId ? (
                <iframe
                  title={txt('title') || 'YouTube Video'}
                  src={`https://www.youtube.com/embed/${videoId}`}
                  className="aspect-video w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="flex aspect-video flex-col items-center justify-center gap-2 text-slate-400">
                  <PlayCircle className="h-10 w-10" />
                  <p className="text-xs">
                    {locale === 'en'
                      ? 'Add a valid YouTube URL in the properties panel.'
                      : 'Masukkan tautan YouTube resmi sekolah di panel properti.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      );
    }

    case 'button': {
      const url = typeof p.url === 'string' ? p.url : '/id/';
      const align = p.align === 'center' ? 'justify-center' : 'justify-start';
      const variant = p.variant === 'secondary' ? 'secondary' : p.variant === 'outline' ? 'outline' : 'primary';
      const variantClass =
        variant === 'secondary'
          ? 'bg-[#0B1F3A] text-white hover:bg-[#132F55]'
          : variant === 'outline'
            ? 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
            : 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]';

      return (
        <section className="mx-auto max-w-6xl px-5 py-4">
          <div className={`flex ${align}`}>
            <SafeLink
              href={url}
              previewMode={previewMode}
              className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold transition-colors ${variantClass}`}
            >
              <span>{txt('label') || 'Action'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </SafeLink>
          </div>
        </section>
      );
    }

    case 'news_listing': {
      const limit = typeof p.limit === 'number' ? p.limit : 3;
      const news = (cms?.posts || [])
        .filter((post) => post.postType !== 'ANNOUNCEMENT')
        .slice(0, limit);

      return (
        <section id="berita" className="mx-auto max-w-6xl px-5 py-10">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
            {txt('subtitle') && <p className="mt-1 text-sm text-slate-600">{txt('subtitle')}</p>}
          </div>
          {news.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
              <Newspaper className="h-5 w-5 shrink-0 text-slate-400" />
              <span>
                {locale === 'en'
                  ? 'No published news articles yet. Published stories from the CMS will appear here automatically.'
                  : 'Belum ada berita diterbitkan. Berita resmi yang disetujui di CMS akan tampil otomatis di sini.'}
              </span>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-3">
              {news.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  {item.featuredImageUrl && (
                    <img
                      src={item.featuredImageUrl}
                      alt={item.title}
                      className="aspect-[16/10] w-full object-cover"
                    />
                  )}
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                        {item.categoryName || item.postType}
                        {item.publishedAt
                          ? ` · ${new Date(item.publishedAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID')}`
                          : ''}
                      </p>
                      <h3 className="mt-1.5 font-display text-base font-bold text-slate-900">{item.title}</h3>
                      {item.excerpt && (
                        <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                          {item.excerpt}
                        </p>
                      )}
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <SafeLink
                        href={`/${locale}/berita/${item.slug}`}
                        previewMode={previewMode}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        <span>{locale === 'en' ? 'Read more' : 'Baca selengkapnya'}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </SafeLink>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    case 'announcement_listing': {
      const limit = typeof p.limit === 'number' ? p.limit : 4;
      const announcements = (cms?.posts || [])
        .filter((post) => post.postType === 'ANNOUNCEMENT')
        .slice(0, limit);

      return (
        <section id="pengumuman" className="mx-auto max-w-6xl px-5 py-10">
          <h2 className="mb-5 font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
          {announcements.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
              <Megaphone className="h-5 w-5 shrink-0 text-slate-400" />
              <span>
                {locale === 'en'
                  ? 'No active school announcements at this time.'
                  : 'Belum ada pengumuman resmi yang diterbitkan saat ini.'}
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {announcements.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <div>
                    <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {item.publishedAt
                        ? new Date(item.publishedAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID')
                        : 'PENGUMUMAN'}
                    </p>
                    <h3 className="mt-0.5 text-sm font-bold text-slate-900">{item.title}</h3>
                    {item.excerpt && <p className="mt-1 text-xs text-slate-600">{item.excerpt}</p>}
                  </div>
                  <SafeLink
                    href={`/${locale}/berita/${item.slug}`}
                    previewMode={previewMode}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    <span>{locale === 'en' ? 'Details' : 'Detail'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </SafeLink>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    case 'event_calendar': {
      return (
        <section className="mx-auto max-w-6xl px-5 py-10">
          <h2 className="font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
          {txt('subtitle') && <p className="mt-1 text-sm text-slate-600">{txt('subtitle')}</p>}
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
            <Calendar className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <span>
              {locale === 'en'
                ? 'Upcoming school agenda items will sync here once events are scheduled in the Academic Calendar module.'
                : 'Jadwal kegiatan sekolah akan tersinkronisasi otomatis di sini setelah agenda ditambahkan melalui modul Kalender Akademik.'}
            </span>
          </div>
        </section>
      );
    }

    case 'study_program_cards': {
      const limit = typeof p.limit === 'number' ? p.limit : 6;
      const programs = (cms?.studyPrograms || []).slice(0, limit);

      return (
        <section id="program-keahlian" className="mx-auto max-w-6xl px-5 py-10">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
            {txt('subtitle') && <p className="mt-1 text-sm text-slate-600">{txt('subtitle')}</p>}
          </div>
          {programs.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
              <GraduationCap className="h-5 w-5 shrink-0 text-slate-400" />
              <span>
                {locale === 'en'
                  ? 'Study programs will appear here once configured by the school administrator.'
                  : 'Program keahlian akan tampil otomatis setelah ditambahkan melalui menu GTK & Program Keahlian.'}
              </span>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {programs.map((prog) => (
                <article key={prog.id} className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{prog.code}</p>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900">{prog.name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{prog.summary}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    case 'teacher_cards': {
      const limit = typeof p.limit === 'number' ? p.limit : 6;
      const filter = p.staffFilter === 'TEACHER' || p.staffFilter === 'STAFF' ? p.staffFilter : 'ALL';
      const members = (cms?.staff || [])
        .filter((s) => filter === 'ALL' || s.staffType === filter)
        .slice(0, limit);

      return (
        <section id="gtk" className="mx-auto max-w-6xl px-5 py-10">
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
            {txt('subtitle') && <p className="mt-1 text-sm text-slate-600">{txt('subtitle')}</p>}
          </div>
          {members.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
              <Users className="h-5 w-5 shrink-0 text-slate-400" />
              <span>
                {locale === 'en'
                  ? 'Published teachers and staff profiles will appear here once entered by the administrator.'
                  : 'Data Guru & Tenaga Kependidikan yang dipublikasikan akan tampil di sini.'}
              </span>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((m) => (
                <article key={m.id} className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-5 text-center">
                  <CircularPortrait
                    src={m.photoUrl}
                    alt={m.fullName}
                    name={m.fullName}
                    focalPoint={m.photoFocalPoint}
                    sizeClass="h-20 w-20"
                    ringClass="ring-2 ring-slate-100 border border-slate-200"
                    textSizeClass="text-lg"
                  />
                  <p className="mt-3 font-mono text-[11px] font-semibold text-[#1D4ED8]">
                    {m.positionName || m.staffType}
                  </p>
                  <h3 className="mt-1 font-display text-base font-bold text-slate-900">{m.fullName}</h3>
                  {(m.subjectArea || m.department) && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[m.subjectArea, m.department].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {(m.message || m.bio) && (
                    <p className="mt-2 line-clamp-3 text-xs italic leading-relaxed text-slate-600">
                      “{m.message || m.bio}”
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    case 'statistics': {
      const items = Array.isArray(p.items)
        ? (p.items as Array<{ value: string; label?: BilingualObj; note?: BilingualObj }>)
        : [];
      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          {txt('title') && (
            <h2 className="mb-5 font-display text-xl font-bold text-slate-900">{txt('title')}</h2>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((it, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 bg-white p-5">
                <p className="font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">{it.value}</p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {pickLocalizedText(it.label, locale)}
                </p>
                {it.note && pickLocalizedText(it.note, locale) && (
                  <p className="mt-0.5 text-xs text-slate-500">{pickLocalizedText(it.note, locale)}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      );
    }

    case 'contact_info': {
      const s = identity?.school;
      return (
        <section id="kontak-sekolah" className="mx-auto max-w-6xl px-5 py-10">
          <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
                {txt('description') && (
                  <p className="mt-1 max-w-2xl text-sm text-slate-600">{txt('description')}</p>
                )}
              </div>
              {Boolean(p.showAdminLink) && (
                <SafeLink
                  href="/admin/login"
                  previewMode={previewMode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span>Admin Portal</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </SafeLink>
              )}
            </div>

            <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Building2 className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>{locale === 'en' ? 'School & NPSN' : 'Sekolah & NPSN'}</span>
                </dt>
                <dd className="mt-1.5 text-sm font-bold text-slate-900">{s?.schoolName || 'Portal Sekolah'}</dd>
                <dd className="font-mono text-xs text-slate-500 tabular-nums">
                  {s?.npsn ? `NPSN ${s.npsn}` : 'NPSN —'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>{locale === 'en' ? 'Address' : 'Alamat'}</span>
                </dt>
                <dd className="mt-1.5 text-xs text-slate-700">
                  {s?.streetAddress || [s?.district, s?.city, s?.province].filter(Boolean).join(', ') || '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>{locale === 'en' ? 'Phone' : 'Telepon'}</span>
                </dt>
                <dd className="mt-1.5 font-mono text-xs text-slate-700">
                  {s?.phone || (locale === 'en' ? 'Configured via Admin CMS' : 'Diatur melalui Admin CMS')}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Mail className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>Email</span>
                </dt>
                <dd className="mt-1.5 font-mono text-xs text-slate-700">
                  {s?.email || (locale === 'en' ? 'Configured via Admin CMS' : 'Diatur melalui Admin CMS')}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      );
    }

    case 'map': {
      const lat = typeof p.latitude === 'number' ? p.latitude : -7.4063;
      const lng = typeof p.longitude === 'number' ? p.longitude : 112.5789;
      const delta = 0.01;
      const bbox = `${lng - delta}%2C${lat - delta}%2C${lng + delta}%2C${lat + delta}`;
      const osmSrc = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lng}`;

      return (
        <section className="mx-auto max-w-6xl px-5 py-8">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">{txt('title')}</h2>
                {txt('locationLabel') && <p className="text-xs text-slate-500">{txt('locationLabel')}</p>}
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {lat.toFixed(4)}, {lng.toFixed(4)}
              </span>
            </div>
            <iframe
              title={txt('title') || 'School Location Map'}
              src={osmSrc}
              className="h-72 w-full border-0"
              loading="lazy"
            />
          </div>
        </section>
      );
    }

    case 'download_section': {
      return (
        <section className="mx-auto max-w-6xl px-5 py-10">
          <h2 className="font-display text-2xl font-bold text-slate-900">{txt('title')}</h2>
          {txt('subtitle') && <p className="mt-1 text-sm text-slate-600">{txt('subtitle')}</p>}
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
            <Download className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <span>
              {locale === 'en'
                ? 'Approved public documents and brochures will be listed here for direct download.'
                : 'Dokumen publik, brosur, dan panduan resmi yang disetujui akan tersedia untuk diunduh di sini.'}
            </span>
          </div>
        </section>
      );
    }

    case 'footer': {
      const s = identity?.school;
      const footerLinks = cms?.navigation.footer || [];
      return (
        <footer className="mt-12 border-t border-slate-200 bg-[#0B1F3A] text-slate-200">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-display text-base font-bold text-white">
                {s?.schoolName || 'Portal Sekolah'}
              </p>
              <p className="mt-1 font-mono text-xs text-blue-200 tabular-nums">
                {[s?.npsn ? `NPSN ${s.npsn}` : null, s?.city, s?.province].filter(Boolean).join(' · ')}
              </p>
              <p className="mt-3 text-[11px] text-slate-400">
                Powered by ZENPRO for Education · © 2026 Maher Zen. All Rights Reserved.
              </p>
            </div>
            {Boolean(p.showNavigation) && footerLinks.length > 0 && (
              <nav aria-label="Footer navigation" className="flex flex-wrap gap-4 text-xs">
                {footerLinks.map((link) => (
                  <SafeLink
                    key={link.id}
                    href={link.slugPath}
                    previewMode={previewMode}
                    className="text-slate-300 hover:text-white"
                  >
                    {link.label}
                  </SafeLink>
                ))}
              </nav>
            )}
          </div>
        </footer>
      );
    }

    case 'youtube_featured_video': {
      const allVideos = cms?.videos || [];
      const refId = typeof p.videoIdRef === 'string' ? p.videoIdRef.trim() : '';
      const selected =
        (refId ? allVideos.find((v) => v.id === refId || v.videoId === refId) : null) ||
        allVideos.find((v) => v.isFeatured) ||
        allVideos[0] ||
        null;

      return (
        <section className="mx-auto max-w-6xl px-5 py-10">
          {txt('title') && (
            <h2 className="text-school-primary font-display text-2xl font-bold">{txt('title')}</h2>
          )}
          {Boolean(p.showDescription ?? true) && txt('description') && (
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600">{txt('description')}</p>
          )}
          <div className="mt-6">
            {selected ? (
              <YouTubeVideoCard
                video={selected}
                locale={locale}
                featured
                previewMode={previewMode}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
                {locale === 'en'
                  ? 'No published YouTube videos yet. Publish a video in Multimedia -> Video YouTube to display it here.'
                  : 'Belum ada video YouTube yang diterbitkan. Terbitkan video di menu Multimedia -> Video YouTube agar tampil otomatis di sini.'}
              </div>
            )}
          </div>
        </section>
      );
    }

    case 'youtube_video_gallery': {
      const limit = typeof p.limit === 'number' ? p.limit : 6;
      const layout = p.layout === 'carousel' ? 'carousel' : 'grid';
      const catFilter = typeof p.categoryFilter === 'string' ? p.categoryFilter.trim().toLowerCase() : '';
      const filtered = (cms?.videos || [])
        .filter((v) => (!catFilter ? true : v.category.toLowerCase().includes(catFilter)))
        .slice(0, limit);

      return (
        <YouTubeShowcaseSection
          videos={filtered}
          locale={locale}
          title={txt('title') || undefined}
          description={txt('description') || undefined}
          layout={layout}
          showFeaturedSpotlight={false}
          previewMode={previewMode}
        />
      );
    }

    case 'social_media_showcase': {
      const limit = typeof p.limit === 'number' ? p.limit : 6;
      const layout = p.layout === 'carousel' ? 'carousel' : 'grid';
      const platformFilter = typeof p.platformFilter === 'string' ? p.platformFilter : 'ALL';
      const filtered = (cms?.socialPosts || [])
        .filter((s) => (platformFilter === 'ALL' ? true : s.platform === platformFilter))
        .slice(0, limit);

      return (
        <SocialMediaShowcaseSection
          posts={filtered}
          locale={locale}
          title={txt('title') || undefined}
          description={txt('description') || undefined}
          layout={layout}
          previewMode={previewMode}
        />
      );
    }

    case 'social_media_featured_post': {
      const allPosts = cms?.socialPosts || [];
      const refId = typeof p.postIdRef === 'string' ? p.postIdRef.trim() : '';
      const selected =
        (refId ? allPosts.find((s) => s.id === refId) : null) ||
        allPosts.find((s) => s.isFeatured) ||
        allPosts[0] ||
        null;

      return (
        <section className="mx-auto max-w-6xl px-5 py-10">
          {txt('title') && (
            <h2 className="text-school-primary font-display text-2xl font-bold">{txt('title')}</h2>
          )}
          {txt('description') && (
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600">{txt('description')}</p>
          )}
          <div className="mt-6 max-w-xl">
            {selected ? (
              <SocialMediaPostCard
                post={selected}
                locale={locale}
                featured
                previewMode={previewMode}
              />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
                {locale === 'en'
                  ? 'No published social media posts yet. Publish a post in Multimedia -> Social Media to display it here.'
                  : 'Belum ada postingan media sosial yang diterbitkan. Terbitkan postingan di menu Multimedia -> Social Media agar tampil otomatis di sini.'}
              </div>
            )}
          </div>
        </section>
      );
    }

    case 'principal_welcome': {
      return (
        <PrincipalWelcomeSection
          welcome={cms?.principalWelcome || null}
          locale={locale}
          schoolName={identity?.school.schoolName}
          headingOverride={txt('titleOverride') || undefined}
          subtitleOverride={txt('subtitleOverride') || undefined}
          previewMode={previewMode}
        />
      );
    }

    case 'gtk_directory': {
      const limit = typeof p.limit === 'number' ? p.limit : 8;
      const layout = p.layout === 'carousel' ? 'carousel' : 'grid';
      const filter = p.staffFilter === 'TEACHER' || p.staffFilter === 'STAFF' ? p.staffFilter : 'ALL';
      return (
        <GtkDirectorySection
          staff={cms?.staff || []}
          locale={locale}
          title={txt('title') || undefined}
          description={txt('description') || undefined}
          layout={layout}
          limit={limit}
          staffFilter={filter}
          showSeeAll={Boolean(p.showSeeAll ?? true)}
          previewMode={previewMode}
        />
      );
    }

    case 'alumni_memories': {
      const limit = typeof p.limit === 'number' ? p.limit : 6;
      const layout = p.layout === 'carousel' ? 'carousel' : 'grid';
      return (
        <AlumniMemoriesSection
          memories={cms?.alumniMemories || []}
          locale={locale}
          title={txt('title') || undefined}
          subtitle={txt('subtitle') || undefined}
          description={txt('description') || undefined}
          layout={layout}
          limit={limit}
          previewMode={previewMode}
        />
      );
    }
  }
}
