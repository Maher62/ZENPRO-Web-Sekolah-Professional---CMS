import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { BuilderBlock } from '../../shared/builderSchema';
import type { PublicCmsBundle } from '../../shared/cmsTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { BlockRenderer } from '../components/builder/BlockRenderer';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

interface PublicPagePayload {
  item: {
    id: string;
    slug: string;
    title: string;
    seoTitle: string | null;
    seoDescription: string | null;
    usedFallback: boolean;
    publishedAt: string | null;
    sections: BuilderBlock[];
  };
}

export function PublicDynamicPage({ locale }: { locale: Locale }) {
  const { slug } = useParams<{ slug: string }>();
  const { identity } = usePublicIdentity();
  const [page, setPage] = useState<PublicPagePayload['item'] | null>(null);
  const [cms, setCms] = useState<PublicCmsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setNotFound(false);
    Promise.all([
      apiRequest<PublicPagePayload>(`/api/v1/public/pages/${encodeURIComponent(slug)}?locale=${locale}`),
      apiRequest<PublicCmsBundle>(`/api/v1/public/cms?locale=${locale}`),
    ])
      .then(([pageRes, cmsRes]) => {
        if (!active) return;
        setPage(pageRes.item);
        setCms(cmsRes);
        syncBilingualSeoHead(locale, identity, {
          pageTitle: pageRes.item.seoTitle || pageRes.item.title,
          pageDescription: pageRes.item.seoDescription || undefined,
          pathSuffix: `p/${slug}`,
        });
      })
      .catch(() => {
        if (!active) return;
        setNotFound(true);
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
      {loading ? (
        <div className="mx-auto max-w-6xl px-5 py-20 text-center text-sm text-slate-500">
          {locale === 'en' ? 'Loading page...' : 'Memuat halaman...'}
        </div>
      ) : notFound || !page ? (
        <div className="mx-auto max-w-lg px-5 py-24 text-center">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {locale === 'en' ? 'Page Not Found' : 'Halaman Tidak Ditemukan'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {locale === 'en'
              ? 'This page does not exist or has not been published yet.'
              : 'Halaman ini tidak tersedia atau belum diterbitkan oleh administrator.'}
          </p>
          <Link
            to={`/${locale}/`}
            className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{locale === 'en' ? 'Back to Home' : 'Kembali ke Beranda'}</span>
          </Link>
        </div>
      ) : (
        <div className="bg-slate-50">
          {page.usedFallback && (
            <div className="border-b border-blue-200 bg-blue-50 px-5 py-2 text-center text-xs text-[#0B1F3A]">
              English translation is still in draft. Showing verified Indonesian content.
            </div>
          )}
          {page.sections.map((block) => (
            <BlockRenderer
              key={block.id}
              block={block}
              locale={locale}
              identity={identity}
              cms={cms}
            />
          ))}
        </div>
      )}
    </PublicShell>
  );
}
