import React, { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type { DownloadCategoryItem, PublicDownloadItem } from '../../shared/phase6Types';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

interface PublicDownloadsResponse {
  items: PublicDownloadItem[];
  categories: Array<DownloadCategoryItem & { name: string }>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PublicDownloadsPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [data, setData] = useState<PublicDownloadsResponse | null>(null);
  const [selectedCat, setSelectedCat] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'Download Center' : 'Pusat Download Dokumen Resmi',
      pageDescription:
        locale === 'en'
          ? 'Approved public school circulars, PPDB brochures, academic regulations, and forms.'
          : 'Dokumen resmi sekolah yang disetujui untuk publik: brosur PPDB, surat edaran, kalender, dan formulir.',
      pathSuffix: 'unduhan',
    });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<PublicDownloadsResponse>(`/api/v1/public/downloads?locale=${locale}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  const items = data?.items || [];
  const categories = data?.categories || [];
  const filtered = selectedCat === 'ALL' ? items : items.filter((d) => d.categoryId === selectedCat);

  return (
    <PublicShell locale={locale}>
      <section className="border-b border-slate-200 bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs font-semibold text-blue-200">
            {locale === 'en' ? 'VERIFIED SCHOOL DOCUMENTS' : 'DOKUMEN RESMI TERVERIFIKASI'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en' ? 'Download Center' : 'Pusat Download'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-slate-300">
            {locale === 'en'
              ? 'Only documents explicitly approved and published by school administrators are accessible here.'
              : 'Hanya dokumen publik yang telah diverifikasi dan disetujui oleh administrator sekolah yang dapat diunduh.'}
          </p>
        </div>
      </section>

      <section className="bg-white py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
              <button
                type="button"
                onClick={() => setSelectedCat('ALL')}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  selectedCat === 'ALL'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {locale === 'en' ? 'All Categories' : 'Semua Kategori'}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    selectedCat === cat.id
                      ? 'bg-[#0B1F3A] text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="mt-8 space-y-3">
              <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-8 text-sm text-slate-600">
              {locale === 'en'
                ? 'No approved public documents are available for download yet.'
                : 'Belum ada dokumen publik yang disetujui untuk diunduh.'}
            </div>
          ) : (
            <div className="mt-8 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {filtered.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1D4ED8]">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                        {doc.categoryName} · {formatBytes(doc.sizeBytes)}
                      </p>
                      <h2 className="mt-0.5 font-display text-base font-bold text-[#0B1F3A]">
                        {doc.title}
                      </h2>
                      {doc.description && (
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">{doc.description}</p>
                      )}
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        {doc.originalFilename}
                      </p>
                    </div>
                  </div>
                  <a
                    href={doc.downloadUrl}
                    download={doc.originalFilename}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{locale === 'en' ? 'Download File' : 'Unduh Dokumen'}</span>
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
