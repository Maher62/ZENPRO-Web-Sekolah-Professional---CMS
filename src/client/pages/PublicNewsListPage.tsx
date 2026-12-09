import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import type { PostType, PublicCmsBundle } from '../../shared/cmsTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

export function PublicNewsListPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [cms, setCms] = useState<PublicCmsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'ALL' | PostType>('ALL');
  const [query, setQuery] = useState('');

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'School News & Announcements' : 'Berita, Artikel & Pengumuman',
      pathSuffix: 'berita',
    });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<PublicCmsBundle>(`/api/v1/public/cms?locale=${locale}`)
      .then((res) => {
        if (active) setCms(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  const filteredPosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (cms?.posts || []).filter((p) => {
      if (typeFilter !== 'ALL' && p.postType !== typeFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        (p.categoryName || '').toLowerCase().includes(q)
      );
    });
  }, [cms, typeFilter, query]);

  return (
    <PublicShell locale={locale}>
      <section className="border-b border-slate-200 bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs font-semibold text-blue-200">
            {locale === 'en' ? 'OFFICIAL PUBLICATIONS' : 'PUBLIKASI RESMI SEKOLAH'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en' ? 'School News, Articles & Announcements' : 'Berita, Artikel & Pengumuman'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
            {locale === 'en'
              ? 'Verified updates, academic articles, and official announcements published by the school editorial team.'
              : 'Informasi kegiatan sekolah, artikel edukasi, dan pengumuman resmi yang telah melalui persetujuan editor sekolah.'}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            {(
              [
                { id: 'ALL', label: locale === 'en' ? 'All' : 'Semua' },
                { id: 'NEWS', label: locale === 'en' ? 'News' : 'Berita' },
                { id: 'ANNOUNCEMENT', label: locale === 'en' ? 'Announcements' : 'Pengumuman' },
                { id: 'ARTICLE', label: locale === 'en' ? 'Articles' : 'Artikel' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  typeFilter === tab.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={locale === 'en' ? 'Filter news' : 'Saring berita'}
              placeholder={locale === 'en' ? 'Filter title or category...' : 'Saring judul atau kategori...'}
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : filteredPosts.length > 0 ? (
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {filteredPosts.map((post) => (
              <article key={post.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
                {post.featuredImageUrl && (
                  <img src={post.featuredImageUrl} alt={post.title} className="aspect-[16/10] w-full object-cover" />
                )}
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                      {post.categoryName || post.postType}
                      {post.publishedAt
                        ? ` · ${new Date(post.publishedAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID')}`
                        : ''}
                    </p>
                    <h2 className="mt-1.5 font-display text-base font-bold text-slate-900">{post.title}</h2>
                    {post.excerpt && (
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">{post.excerpt}</p>
                    )}
                  </div>
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <Link
                      to={`/${locale}/berita/${post.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                    >
                      <span>{locale === 'en' ? 'Read article' : 'Baca selengkapnya'}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-600">
            {locale === 'en'
              ? 'No published news or announcements match your filter.'
              : 'Belum ada berita atau pengumuman terpublikasi yang sesuai dengan filter.'}
          </div>
        )}
      </div>
    </PublicShell>
  );
}
