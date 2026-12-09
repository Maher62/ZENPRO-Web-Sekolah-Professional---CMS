import React, { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import type { PublicSearchResult } from '../../shared/ppdbTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

export function PublicSearchPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [inputValue, setInputValue] = useState(initialQuery);
  const [result, setResult] = useState<PublicSearchResult | null>(null);
  const [loading, setLoading] = useState(false);

  const query = searchParams.get('q')?.trim() || '';

  useEffect(() => {
    setInputValue(query);
  }, [query]);

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: query
        ? locale === 'en'
          ? `Search: ${query}`
          : `Pencarian: ${query}`
        : locale === 'en'
          ? 'Search School Portal'
          : 'Pencarian Informasi Sekolah',
      pageDescription:
        locale === 'en'
          ? 'Search published school news, pages, vocational study programs, facilities, and staff.'
          : 'Cari berita resmi, halaman informasi, program keahlian, fasilitas, dan GTK sekolah.',
      pathSuffix: 'pencarian',
    });
  }, [locale, identity, query]);

  useEffect(() => {
    if (query.length < 2) {
      setResult(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    apiRequest<PublicSearchResult>(
      `/api/v1/public/search?q=${encodeURIComponent(query)}&locale=${locale}`
    )
      .then((res) => {
        if (active) setResult(res);
      })
      .catch(() => {
        if (active) setResult(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, locale]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputValue.trim();
    if (cleaned) {
      setSearchParams({ q: cleaned });
    } else {
      setSearchParams({});
    }
  };

  return (
    <PublicShell locale={locale}>
      <section className="bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">
            {locale === 'en' ? 'Search School Information' : 'Pencarian Informasi Sekolah'}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {locale === 'en'
              ? 'Only published and verified public information is indexed in search.'
              : 'Hanya berita, halaman, program keahlian, fasilitas, dan GTK yang sudah terbit yang ditampilkan.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={
                  locale === 'en'
                    ? 'Enter at least 2 characters (e.g., TJKT, announcement)...'
                    : 'Masukkan minimal 2 karakter (mis. TJKT, pengumuman)...'
                }
                aria-label={locale === 'en' ? 'Search query' : 'Kata kunci pencarian'}
                className="w-full rounded-lg border border-white/15 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#1D4ED8] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-600"
            >
              {locale === 'en' ? 'Search' : 'Cari'}
            </button>
          </form>
        </div>
      </section>

      <section className="bg-slate-50 py-12">
        <div className="mx-auto max-w-4xl space-y-8 px-4 sm:px-6">
          {!query ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              {locale === 'en'
                ? 'Type a keyword above to search published articles, pages, study programs, facilities, or teachers.'
                : 'Ketik kata kunci di atas untuk mencari berita, halaman, program keahlian, fasilitas, atau GTK.'}
            </div>
          ) : query.length < 2 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              {locale === 'en'
                ? 'Please enter at least 2 characters to search.'
                : 'Masukkan minimal 2 karakter untuk melakukan pencarian.'}
            </div>
          ) : loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              {locale === 'en' ? 'Searching school portal...' : 'Mencari informasi sekolah...'}
            </div>
          ) : !result || result.totalCount === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
              <p className="font-display text-base font-bold text-slate-900">
                {locale === 'en' ? 'No Matching Results' : 'Tidak Ada Hasil yang Cocok'}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {locale === 'en'
                  ? `No published school records matched "${query}".`
                  : `Tidak ditemukan informasi publik yang cocok dengan kata kunci "${query}".`}
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs font-semibold text-slate-600">
                {locale === 'en'
                  ? `Found ${result.totalCount} matching published items for "${result.query}"`
                  : `Ditemukan ${result.totalCount} hasil terpublikasi untuk "${result.query}"`}
              </p>

              {result.posts.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    {locale === 'en' ? 'News & Announcements' : 'Berita & Pengumuman'} ({result.posts.length})
                  </h2>
                  <div className="space-y-3">
                    {result.posts.map((post) => (
                      <article
                        key={post.id}
                        className="rounded-xl border border-slate-200 bg-white p-5"
                      >
                        <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">{post.postType}</p>
                        <h3 className="mt-1 font-display text-base font-bold text-slate-900">{post.title}</h3>
                        {post.excerpt && <p className="mt-1.5 text-xs text-slate-600">{post.excerpt}</p>}
                        <Link
                          to={`/${locale}/berita/${post.slug}`}
                          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                        >
                          <span>{locale === 'en' ? 'Read article' : 'Baca selengkapnya'}</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {result.pages.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    {locale === 'en' ? 'Pages' : 'Halaman Website'} ({result.pages.length})
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {result.pages.map((p) => (
                      <Link
                        key={p.id}
                        to={`/${locale}/p/${p.slug}`}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-[#0B1F3A] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        <span>{p.title}</span>
                        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {result.studyPrograms.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    {locale === 'en' ? 'Vocational Study Programs' : 'Program Keahlian'} ({result.studyPrograms.length})
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {result.studyPrograms.map((sp) => (
                      <Link
                        key={sp.id}
                        to={`/${locale}/akademik`}
                        className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#1D4ED8]"
                      >
                        <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{sp.code}</p>
                        <p className="mt-1 font-display text-sm font-bold text-slate-900">{sp.name}</p>
                        {sp.summary && <p className="mt-1 text-xs text-slate-600">{sp.summary}</p>}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {result.facilities.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    {locale === 'en' ? 'School Facilities' : 'Fasilitas Sekolah'} ({result.facilities.length})
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {result.facilities.map((fac) => (
                      <Link
                        key={fac.id}
                        to={`/${locale}/profil`}
                        className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#1D4ED8]"
                      >
                        <p className="font-display text-sm font-bold text-slate-900">{fac.name}</p>
                        {fac.description && <p className="mt-1 text-xs text-slate-600">{fac.description}</p>}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {result.staff.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    {locale === 'en' ? 'Teachers & Staff' : 'Guru & Tenaga Kependidikan'} ({result.staff.length})
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {result.staff.map((st) => (
                      <Link
                        key={st.id}
                        to={`/${locale}/akademik`}
                        className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#1D4ED8]"
                      >
                        <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                          {st.staffType === 'TEACHER' ? (locale === 'en' ? 'Teacher' : 'Guru') : 'Tendik'}
                        </p>
                        <p className="mt-0.5 font-display text-sm font-bold text-slate-900">{st.fullName}</p>
                        {(st.positionName || st.department) && (
                          <p className="mt-0.5 text-xs text-slate-600">
                            {[st.positionName, st.department].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
