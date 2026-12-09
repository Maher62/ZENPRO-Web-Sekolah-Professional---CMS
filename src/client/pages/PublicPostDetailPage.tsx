import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

interface PublicPostPayload {
  item: {
    id: string;
    postType: string;
    slug: string;
    title: string;
    excerpt: string;
    paragraphs: string[];
    seoTitle: string | null;
    seoDescription: string | null;
    categoryName: string | null;
    featuredImageUrl: string | null;
    publishedAt: string | null;
    usedFallback: boolean;
  };
}

export function PublicPostDetailPage({ locale }: { locale: Locale }) {
  const { slug } = useParams<{ slug: string }>();
  const { identity } = usePublicIdentity();
  const [post, setPost] = useState<PublicPostPayload['item'] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    apiRequest<PublicPostPayload>(`/api/v1/public/posts/${encodeURIComponent(slug)}?locale=${locale}`)
      .then((res) => {
        if (!active) return;
        setPost(res.item);
        syncBilingualSeoHead(locale, identity, {
          pageTitle: res.item.seoTitle || res.item.title,
          pageDescription: res.item.seoDescription || res.item.excerpt || undefined,
          pathSuffix: `berita/${slug}`,
        });
      })
      .catch(() => {
        if (active) setPost(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, locale, identity]);

  return (
    <PublicShell locale={locale}>
      <div className="bg-slate-50 py-10">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <Link
            to={`/${locale}/berita`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{locale === 'en' ? 'Back to News & Announcements' : 'Kembali ke Daftar Berita'}</span>
          </Link>

          {loading ? (
            <p className="py-16 text-center text-sm text-slate-500">
              {locale === 'en' ? 'Loading article...' : 'Memuat artikel...'}
            </p>
          ) : !post ? (
            <div className="mt-8 rounded-xl border border-slate-200 bg-white p-10 text-center">
              <h1 className="font-display text-xl font-bold text-slate-900">
                {locale === 'en' ? 'Article Not Found' : 'Berita Tidak Ditemukan'}
              </h1>
              <p className="mt-2 text-xs text-slate-600">
                {locale === 'en'
                  ? 'This article may still be in draft or review.'
                  : 'Artikel ini mungkin masih berstatus draft atau menunggu persetujuan.'}
              </p>
            </div>
          ) : (
            <article className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {post.usedFallback && (
                <div className="border-b border-blue-200 bg-blue-50 px-6 py-2.5 text-xs text-[#0B1F3A]">
                  English version is pending administrator review. Displaying verified Indonesian content.
                </div>
              )}
              {post.featuredImageUrl && (
                <img
                  src={post.featuredImageUrl}
                  alt={post.title}
                  className="aspect-[16/9] w-full object-cover"
                />
              )}
              <div className="p-6 sm:p-10">
                <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                  {post.categoryName || post.postType}
                  {post.publishedAt
                    ? ` · ${new Date(post.publishedAt).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID')}`
                    : ''}
                </p>
                <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
                  {post.title}
                </h1>
                {post.excerpt && (
                  <p className="mt-3 text-sm font-medium leading-relaxed text-slate-600">{post.excerpt}</p>
                )}
                <div className="mt-6 space-y-4 border-t border-slate-100 pt-6 text-sm leading-relaxed text-slate-800">
                  {post.paragraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </div>
            </article>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
