import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookHeart,
  CheckCircle2,
  GraduationCap,
  HeartHandshake,
  MessageSquareQuote,
  RefreshCw,
  Send,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  ALUMNI_CATEGORIES,
  getProfileInitials,
  PROFILE_FOCAL_POINT_LABELS,
  PROFILE_FOCAL_POINTS,
  resolveProfileObjectPosition,
  type ProfileFocalPoint,
  type PublicAlumniMemory,
  type PublicGtkProfile,
  type PublicPrincipalWelcome,
} from '../../shared/phase102bTypes';
import type { Locale } from '../../shared/types';
import { apiRequest } from '../lib/api';

// ============================================================================
// SHARED CIRCULAR PORTRAIT COMPONENT (STRICT 1:1 CIRCLE — NEVER SQUARE)
// ============================================================================

export function CircularPortrait({
  src,
  alt,
  name,
  focalPoint = 'top',
  sizeClass = 'w-24 h-24',
  ringClass = 'ring-4 ring-blue-50 border border-slate-200',
  textSizeClass = 'text-xl',
}: {
  src: string | null | undefined;
  alt: string;
  name: string;
  focalPoint?: ProfileFocalPoint | string | null;
  sizeClass?: string;
  ringClass?: string;
  textSizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImg = Boolean(src) && !failed;
  const initials = getProfileInitials(name);

  return (
    <div
      data-profile-circle="true"
      className={`relative aspect-square shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[#0B1F3A] to-[#1D4ED8] ${sizeClass} ${ringClass}`}
      style={{ borderRadius: '50%' }}
    >
      {showImg ? (
        <img
          src={src!}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          data-profile-img="true"
          className="h-full w-full rounded-full object-cover"
          style={{
            objectFit: 'cover',
            objectPosition: resolveProfileObjectPosition(focalPoint),
            borderRadius: '50%',
          }}
        />
      ) : (
        <div
          aria-label={alt}
          className={`flex h-full w-full items-center justify-center rounded-full font-display font-bold tracking-wide text-white ${textSizeClass}`}
          style={{ borderRadius: '50%' }}
        >
          {initials}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 1. SAMBUTAN KEPALA SEKOLAH SECTION
// ============================================================================

export function PrincipalWelcomeSection({
  welcome,
  locale,
  schoolName,
  headingOverride,
  subtitleOverride,
  previewMode = false,
}: {
  welcome: PublicPrincipalWelcome | null;
  locale: Locale;
  schoolName?: string;
  headingOverride?: string;
  subtitleOverride?: string;
  previewMode?: boolean;
}) {
  if (!welcome) {
    if (!previewMode) return null;
    return (
      <section className="border-b border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-xs text-slate-600">
            {locale === 'en'
              ? 'Principal Welcome section will appear here automatically once published in School Profile -> Sambutan Kepala Sekolah.'
              : 'Section Sambutan Kepala Sekolah akan tampil otomatis di sini setelah diterbitkan melalui menu Profil Sekolah -> Sambutan Kepala Sekolah.'}
          </div>
        </div>
      </section>
    );
  }

  const paragraphs = welcome.content
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <section
      id="sambutan-kepala-sekolah"
      data-testid="principal-welcome-section"
      className="border-b border-slate-200 bg-gradient-to-b from-white via-[#F8FAFC] to-white py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-10 lg:p-12">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            {/* Circular Portrait Column */}
            <div className="flex flex-col items-center text-center lg:col-span-4">
              <div className="relative p-2">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-sky-200"
                />
                <CircularPortrait
                  src={welcome.photoUrl}
                  alt={welcome.principalName || welcome.personTitle}
                  name={welcome.principalName || 'KS'}
                  focalPoint={welcome.photoFocalPoint}
                  sizeClass="h-44 w-44 sm:h-52 sm:w-52 lg:h-60 lg:w-60"
                  ringClass="ring-4 ring-white shadow-lg border-2 border-blue-100"
                  textSizeClass="text-4xl"
                />
              </div>

              <div className="mt-5">
                {welcome.principalName && (
                  <p className="font-display text-lg font-bold text-[#0B1F3A] sm:text-xl">
                    {welcome.principalName}
                  </p>
                )}
                <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
                  {welcome.personTitle || (locale === 'en' ? 'School Principal' : 'Kepala Sekolah')}
                </p>
                {schoolName && (
                  <p className="mt-0.5 text-xs text-slate-500">{schoolName}</p>
                )}
              </div>
            </div>

            {/* Welcome Message Column */}
            <div className="min-w-0 lg:col-span-8">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
                <MessageSquareQuote className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{subtitleOverride || (locale === 'en' ? 'Message from the Principal' : 'Sambutan Kepala Sekolah')}</span>
              </div>

              <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-[#0B1F3A] sm:text-3xl">
                {headingOverride || welcome.title}
              </h2>

              <div className="mt-5 space-y-3.5 text-sm leading-relaxed text-slate-700 sm:text-base sm:leading-7">
                {paragraphs.length > 0 ? (
                  paragraphs.map((para, idx) => <p key={idx}>{para}</p>)
                ) : (
                  <p>{welcome.content}</p>
                )}
              </div>

              {(welcome.closingSignature || welcome.principalName) && (
                <div className="mt-7 border-t border-slate-100 pt-5">
                  <p className="font-display text-base font-bold text-[#0B1F3A]">
                    {welcome.closingSignature || welcome.principalName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {welcome.personTitle || (locale === 'en' ? 'School Principal' : 'Kepala Sekolah')}
                    {schoolName ? ` — ${schoolName}` : ''}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ============================================================================
// 2. GURU & TENAGA KEPENDIDIKAN (GTK) DIRECTORY SECTION
// ============================================================================

export function GtkDirectorySection({
  staff,
  locale,
  title,
  description,
  layout = 'grid',
  limit = 8,
  staffFilter: initialFilter = 'ALL',
  showSeeAll = true,
  previewMode = false,
}: {
  staff: PublicGtkProfile[];
  locale: Locale;
  title?: string;
  description?: string;
  layout?: 'grid' | 'carousel';
  limit?: number;
  staffFilter?: 'ALL' | 'TEACHER' | 'STAFF';
  showSeeAll?: boolean;
  previewMode?: boolean;
}) {
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'TEACHER' | 'STAFF'>(initialFilter);
  const [selectedPerson, setSelectedPerson] = useState<PublicGtkProfile | null>(null);

  useEffect(() => {
    setActiveFilter(initialFilter);
  }, [initialFilter]);

  const filtered = staff
    .filter((s) => (activeFilter === 'ALL' ? true : s.staffType === activeFilter))
    .slice(0, Math.max(1, limit));

  if (staff.length === 0 && !previewMode) {
    return null;
  }

  return (
    <section
      id="gtk-direktori"
      data-testid="gtk-directory-section"
      className="border-b border-slate-200 bg-[#F1F5F9] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
              {locale === 'en' ? 'Educators & School Personnel' : 'Pendidik & Tenaga Kependidikan'}
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#0B1F3A] sm:text-3xl">
              {title || (locale === 'en' ? 'Teachers & Staff (GTK)' : 'Guru & Tenaga Kependidikan (GTK)')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {description ||
                (locale === 'en'
                  ? 'Dedicated teachers and educational staff guiding student growth, character, and competence.'
                  : 'Pendidik dan tenaga kependidikan yang berdedikasi mendampingi belajar, karakter, dan prestasi peserta didik.')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1 text-xs font-semibold shadow-2xs">
              {(
                [
                  { id: 'ALL', label: locale === 'en' ? 'All' : 'Semua' },
                  { id: 'TEACHER', label: locale === 'en' ? 'Teachers' : 'Guru' },
                  { id: 'STAFF', label: locale === 'en' ? 'Staff' : 'Tendik' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    activeFilter === tab.id
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {showSeeAll && !previewMode && (
              <Link
                to={`/${locale}/akademik`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-blue-50"
              >
                <span>{locale === 'en' ? 'See All GTK' : 'Lihat Semua GTK'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="mt-8 flex items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-xs text-slate-600">
            <Users className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
            <span>
              {locale === 'en'
                ? 'No published educator or staff profiles found in this category yet.'
                : 'Belum ada profil Guru atau Tenaga Kependidikan terbit pada kategori ini.'}
            </span>
          </div>
        ) : (
          <div
            className={
              layout === 'carousel'
                ? 'mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-3'
                : 'mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            {filtered.map((person) => {
              const displayQuote = person.message || person.bio;
              const isLongQuote = Boolean(displayQuote && displayQuote.length > 110);
              const fieldLabel = [person.subjectArea, person.department].filter(Boolean).join(' · ');

              return (
                <article
                  key={person.id}
                  className={`card-elevated flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-6 text-center transition-colors hover:border-blue-200 ${
                    layout === 'carousel' ? 'w-72 shrink-0 snap-start' : ''
                  }`}
                >
                  <CircularPortrait
                    src={person.photoUrl}
                    alt={person.fullName}
                    name={person.fullName}
                    focalPoint={person.photoFocalPoint}
                    sizeClass="h-24 w-24 sm:h-28 sm:w-28"
                    ringClass="ring-4 ring-slate-100 border border-slate-200 shadow-xs"
                    textSizeClass="text-2xl"
                  />

                  <h3 className="mt-4 font-display text-base font-bold text-[#0B1F3A]">
                    {person.fullName}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-[#1D4ED8]">
                    {person.positionName ||
                      (person.staffType === 'TEACHER'
                        ? locale === 'en'
                          ? 'Teacher'
                          : 'Guru'
                        : locale === 'en'
                          ? 'Educational Staff'
                          : 'Tenaga Kependidikan')}
                  </p>
                  {fieldLabel && (
                    <p className="mt-0.5 text-xs text-slate-500">{fieldLabel}</p>
                  )}

                  {displayQuote && (
                    <div className="mt-4 flex flex-1 flex-col justify-between border-t border-slate-100 pt-3.5 w-full">
                      <p className="line-clamp-3 text-xs italic leading-relaxed text-slate-600">
                        “{displayQuote}”
                      </p>
                      {isLongQuote && !previewMode && (
                        <button
                          type="button"
                          onClick={() => setSelectedPerson(person)}
                          className="mt-2.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
                        >
                          {locale === 'en' ? 'Read more' : 'Baca Selengkapnya'}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* GTK Detail Modal */}
      {selectedPerson && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedPerson.fullName}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedPerson(null)}
        >
          <div
            className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedPerson(null)}
              aria-label="Tutup"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col items-center text-center">
              <CircularPortrait
                src={selectedPerson.photoUrl}
                alt={selectedPerson.fullName}
                name={selectedPerson.fullName}
                focalPoint={selectedPerson.photoFocalPoint}
                sizeClass="h-28 w-28"
                ringClass="ring-4 ring-blue-50 border border-slate-200 shadow-sm"
                textSizeClass="text-2xl"
              />
              <h3 className="mt-4 font-display text-xl font-bold text-[#0B1F3A]">
                {selectedPerson.fullName}
              </h3>
              <p className="mt-1 text-xs font-semibold text-[#1D4ED8]">
                {selectedPerson.positionName || (selectedPerson.staffType === 'TEACHER' ? 'Guru' : 'Tenaga Kependidikan')}
              </p>
              {(selectedPerson.subjectArea || selectedPerson.department) && (
                <p className="mt-0.5 text-xs text-slate-500">
                  {[selectedPerson.subjectArea, selectedPerson.department].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            {selectedPerson.message && (
              <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4 text-sm italic leading-relaxed text-slate-700">
                “{selectedPerson.message}”
              </div>
            )}
            {selectedPerson.bio && selectedPerson.bio !== selectedPerson.message && (
              <p className="mt-4 text-sm leading-relaxed text-slate-600">{selectedPerson.bio}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// 3. CHAPTERS & MEMORIES ALUMNI SECTION + PUBLIC SUBMISSION MODAL
// ============================================================================

export function AlumniMemoriesSection({
  memories,
  locale,
  title,
  subtitle,
  description,
  layout = 'grid',
  limit = 6,
  previewMode = false,
}: {
  memories: PublicAlumniMemory[];
  locale: Locale;
  title?: string;
  subtitle?: string;
  description?: string;
  layout?: 'grid' | 'carousel';
  limit?: number;
  previewMode?: boolean;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [readingMemory, setReadingMemory] = useState<PublicAlumniMemory | null>(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);

  const visibleMemories = memories
    .filter((m) => (selectedCategory === 'ALL' ? true : m.category === selectedCategory))
    .slice(0, Math.max(1, limit));

  const availableCategories = Array.from(new Set(memories.map((m) => m.category)));

  return (
    <section
      id="chapters-memories-alumni"
      data-testid="alumni-memories-section"
      className="border-b border-slate-200 bg-gradient-to-b from-white via-[#F8FAFC] to-[#F1F5F9]/60 py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Section Header */}
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
              <BookHeart className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{subtitle || 'Alumni'}</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#0B1F3A] sm:text-3xl">
              {title || 'Chapters & Memories'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
              {description ||
                (locale === 'en'
                  ? 'Every journey holds a story, every memory has a home.'
                  : 'Setiap perjalanan memiliki cerita, setiap kenangan memiliki tempat.')}
            </p>
          </div>

          <button
            type="button"
            data-testid="share-alumni-memory-btn"
            disabled={previewMode}
            onClick={() => !previewMode && setSubmitModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-5 py-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:cursor-default disabled:opacity-75"
          >
            <HeartHandshake className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'en' ? 'Share Your Memory' : 'Bagikan Kenanganmu'}</span>
          </button>
        </div>

        {/* Optional Category Filter Tabs */}
        {availableCategories.length > 1 && (
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategory === 'ALL'
                  ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              {locale === 'en' ? 'All Stories' : 'Semua Cerita'}
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedCategory === cat
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Cards Grid / Carousel or Warm Empty State */}
        {visibleMemories.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-[#1D4ED8]">
              <GraduationCap className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-[#0B1F3A]">
              {locale === 'en'
                ? 'Be the first alumnus to share a story'
                : 'Jadilah alumni pertama yang menuliskan kenangan'}
            </h3>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
              {locale === 'en'
                ? 'Leave a warm message, school memory, prayer, or hope for future generations. Every story is reviewed by the school team before publication.'
                : 'Tuliskan pesan, kesan, doa, atau kenangan berharga selama bersekolah. Setiap kiriman akan ditinjau oleh pengelola sekolah sebelum ditampilkan.'}
            </p>
            {!previewMode && (
              <button
                type="button"
                onClick={() => setSubmitModalOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{locale === 'en' ? 'Write Your Memory' : 'Tulis Kenangan Sekarang'}</span>
              </button>
            )}
          </div>
        ) : (
          <div
            className={
              layout === 'carousel'
                ? 'mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-3'
                : 'mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3'
            }
          >
            {visibleMemories.map((item) => {
              const isLong = item.message.length > 180;
              return (
                <article
                  key={item.id}
                  className={`card-elevated flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition-colors hover:border-sky-300 ${
                    layout === 'carousel' ? 'w-80 shrink-0 snap-start sm:w-96' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-4">
                      <CircularPortrait
                        src={item.photoUrl}
                        alt={item.alumniName}
                        name={item.alumniName}
                        focalPoint={item.photoFocalPoint}
                        sizeClass="h-16 w-16 sm:h-20 sm:w-20"
                        ringClass="ring-4 ring-sky-50 border border-slate-200"
                        textSizeClass="text-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-base font-bold text-[#0B1F3A]">
                          {item.alumniName}
                        </h3>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                          {locale === 'en' ? `Class of ${item.batchYear}` : `Angkatan ${item.batchYear}`}
                          {item.graduationYear ? ` · Lulus ${item.graduationYear}` : ''}
                        </p>
                        <p className="mt-1 text-[11px] font-medium text-slate-500">{item.category}</p>
                      </div>
                    </div>

                    <blockquote className="mt-5 border-l-2 border-sky-300 pl-4 text-sm leading-relaxed text-slate-700">
                      <p className="line-clamp-4">“{item.message}”</p>
                    </blockquote>
                  </div>

                  {isLong && !previewMode && (
                    <div className="mt-4 pt-2">
                      <button
                        type="button"
                        onClick={() => setReadingMemory(item)}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        {locale === 'en' ? 'Read full story' : 'Baca Selengkapnya'}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Alumni Reading Modal */}
      {readingMemory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={readingMemory.alumniName}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setReadingMemory(null)}
        >
          <div
            className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setReadingMemory(null)}
              aria-label="Tutup"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-4">
              <CircularPortrait
                src={readingMemory.photoUrl}
                alt={readingMemory.alumniName}
                name={readingMemory.alumniName}
                focalPoint={readingMemory.photoFocalPoint}
                sizeClass="h-20 w-20"
                ringClass="ring-4 ring-sky-50 border border-slate-200"
                textSizeClass="text-xl"
              />
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
                  {readingMemory.alumniName}
                </h3>
                <p className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                  Angkatan {readingMemory.batchYear}
                  {readingMemory.graduationYear ? ` · Lulus ${readingMemory.graduationYear}` : ''}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{readingMemory.category}</p>
              </div>
            </div>

            <div className="mt-5 whitespace-pre-line rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
              “{readingMemory.message}”
            </div>
          </div>
        </div>
      )}

      {/* Public Alumni Submission Modal */}
      {submitModalOpen && (
        <AlumniSubmissionModal
          locale={locale}
          onClose={() => setSubmitModalOpen(false)}
        />
      )}
    </section>
  );
}

function AlumniSubmissionModal({
  locale,
  onClose,
}: {
  locale: Locale;
  onClose: () => void;
}) {
  const [alumniName, setAlumniName] = useState('');
  const [batchYear, setBatchYear] = useState(String(new Date().getFullYear() - 3));
  const [graduationYear, setGraduationYear] = useState('');
  const [category, setCategory] = useState<string>(ALUMNI_CATEGORIES[0]);
  const [message, setMessage] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoFocalPoint, setPhotoFocalPoint] = useState<ProfileFocalPoint>('top');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  const [challengePrompt, setChallengePrompt] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [challengeAnswer, setChallengeAnswer] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadChallenge = () => {
    apiRequest<{ prompt: string; challengeToken: string }>('/api/v1/public/alumni/challenge')
      .then((res) => {
        setChallengePrompt(res.prompt);
        setChallengeToken(res.challengeToken);
        setChallengeAnswer('');
      })
      .catch(() => {
        setErrorMsg('Gagal memuat verifikasi keamanan. Coba muat ulang.');
      });
  };

  useEffect(() => {
    loadChallenge();
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    if (!file) {
      setPhotoFile(null);
      setPhotoPreviewUrl(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Format foto harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Ukuran foto profil maksimal 5 MB.');
      return;
    }
    setErrorMsg(null);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('alumniName', alumniName.trim());
      formData.append('batchYear', batchYear.trim());
      if (graduationYear.trim()) formData.append('graduationYear', graduationYear.trim());
      formData.append('category', category);
      formData.append('message', message.trim());
      formData.append('photoFocalPoint', photoFocalPoint);
      formData.append('website', websiteHoneypot);
      formData.append('challengeToken', challengeToken);
      formData.append('challengeAnswer', challengeAnswer.trim());
      if (photoFile) {
        formData.append('photo', photoFile);
      }

      const res = await fetch('/api/v1/public/alumni/submit', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as { message?: string; error?: { message?: string } };
      if (!res.ok) {
        setErrorMsg(json.error?.message || 'Gagal mengirim kenangan. Periksa kembali isian Anda.');
        loadChallenge();
        return;
      }

      setSuccessMsg(
        json.message ||
          'Terima kasih! Kenangan Anda telah diterima dan menunggu peninjauan pengelola sekolah.'
      );
    } catch {
      setErrorMsg('Terjadi kesalahan jaringan. Silakan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bagikan Kenangan Alumni"
      data-testid="alumni-submission-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup formulir"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="pr-8">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
            Chapters & Memories · Alumni
          </p>
          <h3 className="mt-1 font-display text-xl font-extrabold text-[#0B1F3A]">
            {locale === 'en' ? 'Share Your School Memory' : 'Bagikan Kenanganmu'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {locale === 'en'
              ? 'No sensitive personal IDs needed. Your message will be reviewed by school moderators before publication.'
              : 'Tidak perlu data pribadi sensitif (tanpa NIK/NISN/nomor HP). Kiriman Anda akan ditinjau pengelola sekolah sebelum tampil.'}
          </p>
        </div>

        {successMsg ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <p className="mt-3 text-sm font-semibold text-emerald-900">{successMsg}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 rounded-lg bg-[#0B1F3A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              {locale === 'en' ? 'Close' : 'Tutup'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Hidden anti-spam honeypot */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="alumni-website-hp">Website</label>
              <input
                id="alumni-website-hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHoneypot}
                onChange={(e) => setWebsiteHoneypot(e.target.value)}
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}

            {/* Optional Circular Photo Upload */}
            <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row">
              <CircularPortrait
                src={photoPreviewUrl}
                alt={alumniName || 'Preview foto alumni'}
                name={alumniName || 'AL'}
                focalPoint={photoFocalPoint}
                sizeClass="h-20 w-20"
                ringClass="ring-2 ring-white border border-slate-300"
                textSizeClass="text-lg"
              />
              <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  <span>{photoFile ? 'Ganti Foto Profil' : 'Unggah Foto Profil (Opsional)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                <p className="text-[11px] text-slate-500">
                  JPG, PNG, atau WebP (maks. 5 MB). Tampil berbentuk lingkaran.
                </p>
                {photoPreviewUrl && (
                  <select
                    value={photoFocalPoint}
                    onChange={(e) => setPhotoFocalPoint(e.target.value as ProfileFocalPoint)}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700"
                  >
                    {PROFILE_FOCAL_POINTS.map((fp) => (
                      <option key={fp} value={fp}>
                        Posisi Foto: {PROFILE_FOCAL_POINT_LABELS[fp]}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Lengkap <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={alumniName}
                onChange={(e) => setAlumniName(e.target.value)}
                placeholder="Contoh: Ahmad Fauzi"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tahun Angkatan <span className="text-red-600">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={1950}
                  max={new Date().getFullYear() + 1}
                  value={batchYear}
                  onChange={(e) => setBatchYear(e.target.value)}
                  placeholder="2019"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tahun Kelulusan (Opsional)
                </label>
                <input
                  type="number"
                  min={1950}
                  max={new Date().getFullYear() + 1}
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  placeholder="2022"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Kategori Pesan</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                {ALUMNI_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Pesan, Kesan, atau Kenangan <span className="text-red-600">*</span>
              </label>
              <textarea
                required
                minLength={10}
                maxLength={1500}
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Ceritakan kenangan terbaik, pesan untuk adik kelas, atau doa untuk sekolah..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
              <p className="mt-1 text-right font-mono text-[11px] text-slate-400">
                {message.length} / 1500
              </p>
            </div>

            {/* Lightweight Anti-Bot Verification */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Verifikasi Keamanan: <span className="text-[#0B1F3A]">{challengePrompt || '...'}</span>
                </label>
                <button
                  type="button"
                  onClick={loadChallenge}
                  title="Muat ulang pertanyaan"
                  className="text-slate-500 hover:text-[#1D4ED8]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                type="number"
                required
                value={challengeAnswer}
                onChange={(e) => setChallengeAnswer(e.target.value)}
                placeholder="Ketik angka jawaban"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Kenangan'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
