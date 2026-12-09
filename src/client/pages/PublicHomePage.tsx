import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink } from 'lucide-react';
import type { PublicCmsBundle } from '../../shared/cmsTypes';
import type { PublicHeroSlide } from '../../shared/phase101Types';
import type { Locale } from '../../shared/types';
import { ExternalAppIcon } from '../components/ExternalAppIcon';
import { HeroCarousel } from '../components/HeroCarousel';
import {
  SocialMediaShowcaseSection,
  YouTubeShowcaseSection,
} from '../components/MultimediaPublicSections';
import {
  AlumniMemoriesSection,
  GtkDirectorySection,
  PrincipalWelcomeSection,
} from '../components/SchoolCommunitySections';
import { PublicShell } from '../components/PublicShell';
import { BlockRenderer } from '../components/builder/BlockRenderer';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { PUBLIC_COPY, syncBilingualSeoHead } from '../lib/i18n';

const CAMPUS_HERO_SRC = '/src/assets/images/school_campus_hero_1796722756243.jpg';
const LAB_FACILITY_SRC = '/src/assets/images/school_lab_facility_1796722758337.jpg';

export function PublicHomePage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const { user } = useAuth();
  const [labImgFailed, setLabImgFailed] = useState(false);
  const [cms, setCms] = useState<PublicCmsBundle | null>(null);

  const t = PUBLIC_COPY[locale];

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, { pathSuffix: '' });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    apiRequest<PublicCmsBundle>(`/api/v1/public/cms?locale=${locale}`)
      .then((bundle) => {
        if (active) setCms(bundle);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [locale]);

  const school = identity?.school;
  const website = identity?.website;
  const tagline = website ? (locale === 'en' ? website.taglineEn : website.taglineId) : '';
  const regionDisplay = school
    ? [school.village, school.district, school.city, school.province, school.country]
        .filter(Boolean)
        .join(', ')
    : '';

  const activeHeroSlides = cms?.heroSlides || [];
  const hasHeroSlides = activeHeroSlides.length > 0;
  const homepageExternalApps = (cms?.externalApps || []).filter(
    (app) => app.placement === 'HOMEPAGE' || app.placement === 'SECTION'
  );

  // Conflict guard: if Hero Carousel has active slides, suppress duplicate 'hero_banner' block from Visual Builder
  const builderSections = (cms?.homepagePage?.sections || []).filter((blk) =>
    hasHeroSlides ? blk.blockType !== 'hero_banner' : true
  );
  const builderProvidesHero = !hasHeroSlides && builderSections.some((b) => b.blockType === 'hero_banner');
  const builderProvidesYouTube = builderSections.some(
    (b) => b.blockType === 'youtube_featured_video' || b.blockType === 'youtube_video_gallery'
  );
  const builderProvidesSocial = builderSections.some(
    (b) => b.blockType === 'social_media_showcase' || b.blockType === 'social_media_featured_post'
  );
  const builderProvidesPrincipalWelcome = builderSections.some((b) => b.blockType === 'principal_welcome');
  const builderProvidesGtk = builderSections.some(
    (b) => b.blockType === 'gtk_directory' || b.blockType === 'teacher_cards'
  );
  const builderProvidesAlumni = builderSections.some((b) => b.blockType === 'alumni_memories');

  const serviceCards = [
    {
      title: t.serviceProfileTitle,
      body: t.serviceProfileBody,
      to: `/${locale}/profil`,
      cta: locale === 'en' ? 'Explore school profile' : 'Lihat profil sekolah',
    },
    {
      title: t.serviceAcademicTitle,
      body: t.serviceAcademicBody,
      to: `/${locale}/akademik`,
      cta: locale === 'en' ? 'View academic programs' : 'Lihat program & GTK',
    },
    {
      title: t.servicePpdbTitle,
      body: t.servicePpdbBody,
      to: `/${locale}/ppdb`,
      cta: locale === 'en' ? 'Open PPDB / SPMB Portal' : 'Buka Portal PPDB/SPMB',
    },
    {
      title: t.serviceComplaintTitle,
      body: t.serviceComplaintBody,
      to: `/${locale}/pengaduan`,
      cta: locale === 'en' ? 'Open private complaint channel' : 'Buka layanan pengaduan privat',
    },
  ];

  const addressFull = school?.streetAddress
    ? [
        school.streetAddress,
        school.rtRw ? `RT/RW ${school.rtRw}` : null,
        school.village ? `Desa/Kel. ${school.village}` : null,
        school.postalCode ? `(${school.postalCode})` : null,
      ]
        .filter(Boolean)
        .join(', ')
    : null;

  return (
    <PublicShell locale={locale}>
      {school && (
        <>
          {/* Hero: Priority 1 = Active DB Hero Carousel; Priority 2 = Visual Builder hero_banner; Priority 3 = Wide-Angle Campus Hero */}
          {hasHeroSlides ? (
            <HeroCarousel
              slides={activeHeroSlides}
              locale={locale}
              schoolName={school.schoolName}
              npsn={school.npsn}
            />
          ) : !builderProvidesHero ? (
            <HeroCarousel
              slides={[
                {
                  id: 'default-campus-hero',
                  imageUrl: CAMPUS_HERO_SRC,
                  title: school.schoolName,
                  description: [
                    tagline,
                    `${school.educationLevel} · ${school.schoolStatus}${regionDisplay ? ` · ${regionDisplay}` : ''}`,
                  ]
                    .filter(Boolean)
                    .join(' — '),
                  ctaLabel: locale === 'en' ? 'Online Admissions (PPDB)' : 'Pendaftaran SPMB / PPDB',
                  ctaUrl: `/${locale}/ppdb`,
                  focalPoint: 'center',
                  sortOrder: 0,
                } satisfies PublicHeroSlide,
              ]}
              locale={locale}
              schoolName={school.schoolName}
              npsn={school.npsn}
              kickerText={t.heroKicker}
              secondaryCta={{
                label: locale === 'en' ? 'Official School Profile' : 'Profil Resmi Sekolah',
                to: `/${locale}/profil`,
              }}
              caption={t.campusCaption}
            />
          ) : null}

          {/* External School Applications Showcase (only visible when configured) */}
          {homepageExternalApps.length > 0 && (
            <section
              id="aplikasi-sekolah"
              data-testid="homepage-external-apps"
              className="border-b border-slate-200 bg-[#F1F5F9] py-14 sm:py-16"
            >
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div className="max-w-2xl">
                  <p className="text-school-accent font-mono text-xs font-semibold uppercase tracking-wider">
                    {locale === 'en' ? 'Integrated Digital Ecosystem' : 'Ekosistem Digital Sekolah'}
                  </p>
                  <h2 className="text-school-primary mt-1.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                    {locale === 'en' ? 'School Applications & Portals' : 'Aplikasi & Layanan Digital Sekolah'}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {locale === 'en'
                      ? 'Direct verified links to official learning, examination, and academic portals.'
                      : 'Akses resmi menuju portal pembelajaran, ujian daring, e-rapor, dan layanan digital sekolah.'}
                  </p>
                </div>

                <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {homepageExternalApps.map((app) => (
                    <a
                      key={app.id}
                      href={app.appUrl}
                      target={app.openInNewTab ? '_blank' : undefined}
                      rel={app.openInNewTab ? 'noopener noreferrer' : undefined}
                      className="card-elevated group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 hover:border-blue-300"
                    >
                      <div className="flex items-start gap-3.5">
                        <span
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                          style={{ backgroundColor: app.buttonColor }}
                        >
                          <ExternalAppIcon iconKey={app.iconKey} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-school-primary font-display text-base font-bold group-hover:text-[#1D4ED8]">
                            {app.name}
                          </h3>
                          {app.description && (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {app.description}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-[#1D4ED8]">
                        <span>{locale === 'en' ? 'Open application' : 'Buka aplikasi'}</span>
                        <ExternalLink className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Sambutan Kepala Sekolah (immediately after Hero / External Apps; conflict-guarded with Visual Builder) */}
          {!builderProvidesPrincipalWelcome && cms?.principalWelcome && (
            <PrincipalWelcomeSection
              welcome={cms.principalWelcome}
              locale={locale}
              schoolName={school.schoolName}
            />
          )}

          {/* Official School Identity loaded live from PostgreSQL */}
          <section id="identitas" className="border-b border-slate-200 bg-white py-16 sm:py-20">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="max-w-2xl">
                  <h2 className="text-school-primary font-display text-2xl font-bold tracking-tight sm:text-3xl">
                    {t.identitySectionTitle}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                    {t.identitySectionDesc}
                  </p>
                </div>
                <Link
                  to={`/${locale}/profil`}
                  className="text-school-accent inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                >
                  <span>{locale === 'en' ? 'Full school profile' : 'Lihat profil lengkap'}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-10 grid items-stretch gap-10 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <dl className="divide-y divide-slate-200 border-y border-slate-200">
                    <IdentityRow label={t.fieldSchoolName} value={school.schoolName} strong />
                    <IdentityRow label={t.fieldNpsn} value={school.npsn} mono />
                    <IdentityRow
                      label={t.fieldLevel}
                      value={`${school.educationLevel} · ${school.schoolStatus}${
                        school.establishedYear ? ` (${locale === 'en' ? 'Est.' : 'Berdiri'} ${school.establishedYear})` : ''
                      }`}
                    />
                    <IdentityRow
                      label={t.fieldAccreditation}
                      value={school.accreditation}
                      placeholder={t.notConfigured}
                    />
                    {school.principalName && (
                      <IdentityRow
                        label={locale === 'en' ? 'Principal' : 'Kepala Sekolah'}
                        value={school.principalName}
                      />
                    )}
                    {school.foundationName && (
                      <IdentityRow
                        label={locale === 'en' ? 'Foundation / Governing Body' : 'Yayasan / Penyelenggara'}
                        value={school.foundationName}
                      />
                    )}
                    <IdentityRow label={t.fieldLocation} value={regionDisplay} />
                    <IdentityRow
                      label={t.fieldAddress}
                      value={addressFull}
                      placeholder={t.notConfigured}
                    />
                    <IdentityRow
                      label={t.fieldPhone}
                      value={school.phone}
                      placeholder={t.notConfigured}
                      mono={Boolean(school.phone)}
                    />
                    <IdentityRow label={t.fieldEmail} value={school.email} placeholder={t.notConfigured} />
                    <IdentityRow
                      label={t.fieldWebsite}
                      value={school.websiteUrl}
                      placeholder={t.notConfigured}
                    />
                  </dl>
                </div>

                <div className="flex flex-col lg:col-span-5">
                  <div className="card-elevated flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                    {!labImgFailed ? (
                      <img
                        src={LAB_FACILITY_SRC}
                        alt={`${school.schoolName} vocational laboratory illustration`}
                        referrerPolicy="no-referrer"
                        onError={() => setLabImgFailed(true)}
                        className="h-64 w-full object-cover lg:h-full"
                      />
                    ) : (
                      <div className="flex h-64 items-center justify-center bg-slate-100 p-6 text-sm text-slate-600 lg:h-full">
                        {school.schoolName}
                      </div>
                    )}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-500">{t.labCaption}</p>
                </div>
              </div>
            </div>
          </section>

          {/* Integrated School Services */}
          <section id="layanan" className="border-b border-slate-200 bg-[#F1F5F9] py-16 sm:py-20">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="max-w-2xl">
                <h2 className="text-school-primary font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  {t.servicesTitle}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">{t.servicesDesc}</p>
              </div>

              <div className="mt-10 grid gap-6 md:grid-cols-2">
                {serviceCards.map((service) => (
                  <article
                    key={service.title}
                    className="card-elevated flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 hover:border-blue-200"
                  >
                    <div>
                      <h3 className="text-school-primary font-display text-lg font-bold">{service.title}</h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{service.body}</p>
                    </div>
                    <div className="mt-5 border-t border-slate-100 pt-3.5">
                      <Link
                        to={service.to}
                        className="text-school-accent inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                      >
                        <span>{service.cta}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Live Published Study Programs */}
          {cms && cms.studyPrograms.length > 0 && (
            <section id="program-keahlian" className="border-b border-slate-200 bg-white py-14">
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="text-school-primary font-display text-2xl font-bold">
                      {locale === 'en' ? 'Vocational Study Programs' : 'Program Keahlian'}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {locale === 'en'
                        ? 'Active vocational competencies managed through the school CMS.'
                        : 'Kompetensi keahlian aktif yang dikelola melalui CMS resmi sekolah.'}
                    </p>
                  </div>
                  <Link
                    to={`/${locale}/akademik`}
                    className="text-school-accent inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                  >
                    <span>{locale === 'en' ? 'All academic programs' : 'Lihat semua program'}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {cms.studyPrograms.map((prog) => (
                    <article
                      key={prog.id}
                      className="card-elevated rounded-xl border border-slate-200 bg-slate-50/70 p-5 hover:border-blue-200 hover:bg-white"
                    >
                      <p className="text-school-accent font-mono text-xs font-semibold">{prog.code}</p>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">{prog.name}</h3>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">{prog.summary}</p>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Guru & Tenaga Kependidikan (GTK) — circular profile portraits */}
          {!builderProvidesGtk && cms && (cms.staff || []).length > 0 && (
            <GtkDirectorySection
              staff={cms.staff}
              locale={locale}
              limit={8}
              showSeeAll
            />
          )}

          {/* Chapters & Memories Alumni — positioned immediately after GTK */}
          {!builderProvidesAlumni && cms && (
            <AlumniMemoriesSection
              memories={cms.alumniMemories || []}
              locale={locale}
              limit={6}
            />
          )}

          {/* Latest Published News */}
          {cms && cms.posts.length > 0 && (
            <section id="berita" className="border-b border-slate-200 bg-[#F1F5F9] py-14">
              <div className="mx-auto max-w-6xl px-4 sm:px-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <h2 className="text-school-primary font-display text-2xl font-bold">
                    {locale === 'en' ? 'Latest School News & Announcements' : 'Berita & Pengumuman Terbaru'}
                  </h2>
                  <Link
                    to={`/${locale}/berita`}
                    className="text-school-accent inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                  >
                    <span>{locale === 'en' ? 'All news & announcements' : 'Lihat semua berita'}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-6 grid gap-5 md:grid-cols-3">
                  {cms.posts.slice(0, 6).map((post) => (
                    <article
                      key={post.id}
                      className="card-elevated flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
                    >
                      {post.featuredImageUrl && (
                        <img
                          src={post.featuredImageUrl}
                          alt={post.title}
                          className="aspect-[16/10] w-full object-cover"
                        />
                      )}
                      <div className="flex flex-1 flex-col justify-between p-5">
                        <div>
                          <p className="text-school-accent font-mono text-[11px] font-semibold">
                            {post.categoryName || post.postType}
                          </p>
                          <h3 className="mt-1 font-display text-base font-bold text-slate-900">{post.title}</h3>
                          {post.excerpt && (
                            <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                              {post.excerpt}
                            </p>
                          )}
                        </div>
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          <Link
                            to={`/${locale}/berita/${post.slug}`}
                            className="text-school-accent inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                          >
                            <span>{locale === 'en' ? 'Read more' : 'Baca selengkapnya'}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Published YouTube Videos Showcase (unless Visual Builder already renders YouTube blocks) */}
          {!builderProvidesYouTube && cms && (cms.videos || []).length > 0 && (
            <YouTubeShowcaseSection
              videos={cms.videos}
              locale={locale}
              title={locale === 'en' ? 'School Videos' : 'Video Sekolah'}
              description={
                locale === 'en'
                  ? 'Official video documentation of school programs, learning activities, and student achievements.'
                  : 'Dokumentasi video resmi kegiatan belajar, profil keahlian, dan prestasi siswa sekolah.'
              }
            />
          )}

          {/* Published Social Media Showcase (unless Visual Builder already renders Social Media blocks) */}
          {!builderProvidesSocial && cms && (cms.socialPosts || []).length > 0 && (
            <SocialMediaShowcaseSection
              posts={cms.socialPosts}
              locale={locale}
              title={locale === 'en' ? 'Follow Our Activities' : 'Ikuti Aktivitas Kami'}
              description={
                locale === 'en'
                  ? 'Latest official highlights shared across our school social media channels.'
                  : 'Sorotan terbaru dari kanal media sosial resmi sekolah kami.'
              }
            />
          )}

          {/* Custom Builder Homepage Sections (conflict-guarded with Hero Carousel) */}
          {builderSections.length > 0 && (
            <section aria-label="Custom Builder Homepage Sections" className="border-b border-slate-200 bg-white">
              {builderSections.map((blk) => (
                <BlockRenderer key={blk.id} block={blk} locale={locale} identity={identity} cms={cms} />
              ))}
            </section>
          )}

          {/* Contact Summary Section */}
          <section id="kontak" className="bg-white py-16 sm:py-20">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="grid gap-10 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <h2 className="text-school-primary font-display text-2xl font-bold tracking-tight sm:text-3xl">
                    {t.contactTitle}
                  </h2>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
                    {t.contactDesc}
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      to={`/${locale}/kontak`}
                      className="bg-school-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95"
                    >
                      <span>{locale === 'en' ? 'Open Contact & Map Page' : 'Buka Halaman Kontak & Peta'}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    {user && (
                      <Link
                        to="/admin/identity"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <span>
                          {locale === 'en' ? 'Manage school identity in CMS' : 'Kelola identitas di CMS'}
                        </span>
                      </Link>
                    )}
                  </div>
                </div>

                <div className="card-elevated rounded-2xl border border-slate-200 bg-[#F1F5F9]/70 p-6 lg:col-span-5">
                  <p className="text-school-primary font-display text-base font-bold">{school.schoolName}</p>
                  <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                    NPSN {school.npsn} · {school.city}, {school.province}
                  </p>
                  <div className="mt-5 space-y-2.5 text-sm text-slate-700">
                    <p>
                      <span className="font-medium text-slate-900">{t.fieldAddress}: </span>
                      {addressFull || (
                        <span className="italic text-slate-500">{t.notConfigured}</span>
                      )}
                    </p>
                    <p>
                      <span className="font-medium text-slate-900">{t.fieldPhone}: </span>
                      {school.phone || <span className="italic text-slate-500">{t.notConfigured}</span>}
                    </p>
                    <p>
                      <span className="font-medium text-slate-900">{t.fieldEmail}: </span>
                      {school.email || <span className="italic text-slate-500">{t.notConfigured}</span>}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </PublicShell>
  );
}

function IdentityRow({
  label,
  value,
  placeholder,
  strong = false,
  mono = false,
}: {
  label: string;
  value: string | null | undefined;
  placeholder?: string;
  strong?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-1 py-3.5 sm:grid-cols-12 sm:gap-4">
      <dt className="text-xs font-semibold text-slate-500 sm:col-span-4">{label}</dt>
      <dd
        className={`text-sm sm:col-span-8 ${
          value
            ? `${strong ? 'text-school-primary font-bold' : 'text-slate-800'} ${
                mono ? 'font-mono tabular-nums' : ''
              }`
            : 'italic text-slate-400'
        }`}
      >
        {value || placeholder || '—'}
      </dd>
    </div>
  );
}
