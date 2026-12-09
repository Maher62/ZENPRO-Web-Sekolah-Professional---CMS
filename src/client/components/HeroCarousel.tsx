import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import {
  resolveHeroObjectPosition,
  type PublicHeroSlide,
} from '../../shared/phase101Types';
import type { Locale } from '../../shared/types';

export interface HeroSecondaryCta {
  label: string;
  to: string;
}

interface HeroCarouselProps {
  slides: PublicHeroSlide[];
  locale: Locale;
  schoolName: string;
  npsn: string;
  kickerText?: string;
  secondaryCta?: HeroSecondaryCta;
  caption?: string;
}

const AUTOPLAY_INTERVAL_MS = 6000;

export function HeroCarousel({
  slides,
  locale,
  schoolName,
  npsn,
  kickerText,
  secondaryCta,
  caption,
}: HeroCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [loadedIndices, setLoadedIndices] = useState<number[]>([0]);
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});
  const touchStartX = useRef<number | null>(null);

  const count = slides.length;
  const firstImageUrl = slides[0]?.imageUrl || null;

  // Preload first hero image for immediate above-the-fold LCP without layout shift
  useEffect(() => {
    if (!firstImageUrl || typeof document === 'undefined') return;
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = firstImageUrl;
    document.head.appendChild(link);
    return () => {
      link.remove();
    };
  }, [firstImageUrl]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, count]);

  // Progressive lazy hydration: ensure current & upcoming slide are loaded, without downloading all slides upfront
  useEffect(() => {
    if (count === 0) return;
    const nextIdx = (activeIndex + 1) % count;
    setLoadedIndices((prev) => {
      const next = new Set(prev);
      next.add(0);
      next.add(activeIndex);
      if (count > 1) next.add(nextIdx);
      if (next.size === prev.length) return prev;
      return Array.from(next);
    });
  }, [activeIndex, count]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + 1) % count);
  }, [count]);

  useEffect(() => {
    if (count <= 1 || isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(goNext, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [count, isPaused, prefersReducedMotion, goNext]);

  if (count === 0) return null;

  const slide = slides[activeIndex] || slides[0];
  const isExternalCta = Boolean(slide.ctaUrl && /^https:\/\//i.test(slide.ctaUrl));
  const resolvedInternalCta =
    slide.ctaUrl && !isExternalCta
      ? slide.ctaUrl.startsWith(`/${locale}`)
        ? slide.ctaUrl
        : `/${locale}${slide.ctaUrl.startsWith('/') ? slide.ctaUrl : `/${slide.ctaUrl}`}`
      : null;

  const activeHasPhoto = Boolean(slide.imageUrl && !failedSlides[slide.id]);

  return (
    <section
      id="beranda"
      aria-roledescription="carousel"
      aria-label={locale === 'en' ? 'Featured School Highlights' : 'Sorotan Utama Sekolah'}
      data-testid="hero-carousel"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') goPrev();
        if (e.key === 'ArrowRight') goNext();
      }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const delta = touchStartX.current - endX;
        touchStartX.current = null;
        if (Math.abs(delta) > 45) {
          if (delta > 0) goNext();
          else goPrev();
        }
      }}
      tabIndex={0}
      className="relative w-full overflow-hidden bg-school-primary text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400"
    >
      {/* Full-Width Wide-Angle Landscape Stage (fixed responsive height, zero CLS) */}
      <div className="hero-wide-stage" data-testid="hero-wide-stage">
        {/* Layered crossfade image stack — prevents flicker and preserves aspect ratio */}
        {slides.map((s, idx) => {
          const isActive = idx === activeIndex;
          const shouldRenderImg = Boolean(
            s.imageUrl && !failedSlides[s.id] && (idx === 0 || loadedIndices.includes(idx))
          );
          const objectPosition = resolveHeroObjectPosition(s.focalPoint);

          return (
            <div
              key={s.id}
              aria-hidden={!isActive}
              data-slide-index={idx}
              data-slide-active={isActive ? 'true' : 'false'}
              data-focal-point={s.focalPoint || 'center'}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                isActive ? 'z-[1] opacity-100' : 'pointer-events-none z-0 opacity-0'
              }`}
            >
              {shouldRenderImg && s.imageUrl ? (
                <img
                  src={s.imageUrl}
                  alt={s.title}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  fetchPriority={idx === 0 ? 'high' : 'auto'}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedSlides((prev) => ({
                      ...prev,
                      [s.id]: true,
                    }))
                  }
                  className="h-full w-full object-cover"
                  style={{ objectPosition }}
                />
              ) : (
                <div className="bg-school-gradient h-full w-full" aria-hidden="true" />
              )}
            </div>
          );
        })}

        {/* Refined Photo-First Navy Translucent Scrim (keeps architecture bright & text WCAG AA legible) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2]"
          style={{
            background: activeHasPhoto
              ? 'linear-gradient(95deg, rgba(11,31,58,0.76) 0%, rgba(11,31,58,0.42) 45%, rgba(11,31,58,0.10) 78%, rgba(11,31,58,0.04) 100%), linear-gradient(180deg, rgba(11,31,58,0.06) 0%, rgba(11,31,58,0.12) 38%, rgba(11,31,58,0.68) 100%)'
              : 'linear-gradient(115deg, rgba(11,31,58,0.28) 0%, rgba(11,31,58,0.10) 100%)',
          }}
        />

        {/* Side Navigation Chevrons (unobtrusive glass controls) */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label={locale === 'en' ? 'Previous slide' : 'Slide sebelumnya'}
              data-testid="hero-prev-btn"
              className="absolute top-1/2 left-2.5 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-[#0B1F3A]/45 text-white backdrop-blur-sm transition-colors hover:bg-[#0B1F3A]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:left-4 sm:h-10 sm:w-10"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={locale === 'en' ? 'Next slide' : 'Slide berikutnya'}
              data-testid="hero-next-btn"
              className="absolute top-1/2 right-2.5 z-20 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-[#0B1F3A]/45 text-white backdrop-blur-sm transition-colors hover:bg-[#0B1F3A]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:right-4 sm:h-10 sm:w-10"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}

        {/* Foreground Institutional Content — anchored bottom-left inside max-w-6xl so panorama stays open */}
        <div
          className={`relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-end pb-5 pt-4 sm:pb-8 lg:px-6 lg:pb-10 ${
            count > 1 ? 'px-12 sm:px-14' : 'px-5 sm:px-6'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
            <div className="max-w-xl">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-sky-200 uppercase tabular-nums sm:text-xs">
                {kickerText || schoolName}
                {npsn ? ` · NPSN ${npsn}` : ''}
              </p>

              <h1
                className="mt-1 font-display font-extrabold tracking-tight text-white [text-wrap:balance] sm:mt-1.5"
                style={{
                  fontSize: 'clamp(1.375rem, 2.8vw, 2.75rem)',
                  lineHeight: 1.12,
                  textShadow: '0 2px 14px rgba(11,31,58,0.48)',
                }}
              >
                {slide.title}
              </h1>

              {slide.description && (
                <p
                  className="mt-1.5 line-clamp-2 max-w-lg text-xs leading-relaxed text-slate-100/95 sm:mt-2.5 sm:text-sm md:text-base"
                  style={{ textShadow: '0 1px 8px rgba(11,31,58,0.50)' }}
                >
                  {slide.description}
                </p>
              )}

              {(slide.ctaLabel && slide.ctaUrl) || secondaryCta ? (
                <div className="mt-3.5 flex flex-wrap items-center gap-2 sm:mt-5 sm:gap-3">
                  {slide.ctaLabel && slide.ctaUrl && (
                    isExternalCta ? (
                      <a
                        href={slide.ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-school-gradient inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold text-white shadow-md transition-opacity hover:opacity-95 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
                      >
                        <span>{slide.ctaLabel}</span>
                        <ExternalLink className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link
                        to={resolvedInternalCta || `/${locale}/`}
                        className="bg-school-gradient inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold text-white shadow-md transition-opacity hover:opacity-95 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
                      >
                        <span>{slide.ctaLabel}</span>
                        <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                      </Link>
                    )
                  )}

                  {secondaryCta && (
                    <Link
                      to={secondaryCta.to}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/35 bg-[#0B1F3A]/50 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-[#0B1F3A]/75 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
                    >
                      <span>{secondaryCta.label}</span>
                      <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              ) : null}
            </div>

            {/* Compact Unobtrusive Slide Dots & Counter (bottom-right) */}
            {count > 1 && (
              <div className="flex shrink-0 items-center gap-3 self-start rounded-full border border-white/20 bg-[#0B1F3A]/45 px-3 py-1.5 backdrop-blur-sm sm:self-end">
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Slide selector">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === activeIndex}
                      aria-label={`Slide ${idx + 1}: ${s.title}`}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeIndex
                          ? 'w-6 bg-sky-400'
                          : 'w-2 bg-white/45 hover:bg-white/80'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-mono text-[11px] font-semibold text-white/90 tabular-nums">
                  {String(activeIndex + 1).padStart(2, '0')}/{String(count).padStart(2, '0')}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle caption strip only when explicitly passed (e.g. default illustrative campus photo) */}
      {caption && (
        <div className="border-t border-white/10 bg-[#0B1F3A] px-4 py-2 text-center text-[11px] text-sky-100/80">
          {caption}
        </div>
      )}
    </section>
  );
}
