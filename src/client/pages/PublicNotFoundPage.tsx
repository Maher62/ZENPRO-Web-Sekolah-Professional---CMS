import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Compass, Search } from 'lucide-react';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';

interface PublicNotFoundPageProps {
  locale: Locale;
}

export function PublicNotFoundPage({ locale }: PublicNotFoundPageProps) {
  const location = useLocation();

  useEffect(() => {
    document.title =
      locale === 'en' ? 'Page Not Found (404)' : 'Halaman Tidak Ditemukan (404)';
  }, [locale]);

  const quickLinks =
    locale === 'en'
      ? [
          { to: '/en/', label: 'Homepage' },
          { to: '/en/profil', label: 'School Profile' },
          { to: '/en/berita', label: 'News & Announcements' },
          { to: '/en/ppdb', label: 'Online Admissions (PPDB)' },
          { to: '/en/kontak', label: 'Official Contact' },
        ]
      : [
          { to: '/id/', label: 'Beranda Sekolah' },
          { to: '/id/profil', label: 'Profil Sekolah' },
          { to: '/id/berita', label: 'Berita & Pengumuman' },
          { to: '/id/ppdb', label: 'PPDB / SPMB Online' },
          { to: '/id/kontak', label: 'Kontak Resmi' },
        ];

  return (
    <PublicShell locale={locale}>
      <section
        data-testid="public-not-found-page"
        className="mx-auto flex max-w-3xl flex-col items-center px-4 py-20 text-center sm:px-6"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-[#1D4ED8]">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </div>

        <p className="mt-6 font-mono text-xs font-semibold tracking-wider text-[#1D4ED8]">
          ERROR 404
        </p>
        <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-[#0B1F3A] sm:text-3xl">
          {locale === 'en' ? 'Page Not Found' : 'Halaman Tidak Ditemukan'}
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
          {locale === 'en'
            ? 'The page address you requested is unavailable or may have been moved by the school administrator.'
            : 'Alamat halaman yang Anda tuju tidak tersedia atau mungkin telah dipindahkan oleh administrator sekolah.'}
        </p>

        <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-slate-600">
          {location.pathname}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to={`/${locale}/`}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'en' ? 'Back to Homepage' : 'Kembali ke Beranda'}</span>
          </Link>
          <Link
            to={`/${locale}/pencarian`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'en' ? 'Search Portal' : 'Cari Informasi Sekolah'}</span>
          </Link>
        </div>

        <div className="mt-12 w-full border-t border-slate-200 pt-8">
          <p className="text-xs font-semibold text-slate-500">
            {locale === 'en' ? 'Quick Navigation' : 'Tautan Layanan Utama'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {quickLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-[#1D4ED8]"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
