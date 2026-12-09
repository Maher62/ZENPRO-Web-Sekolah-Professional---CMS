import React, { useEffect, useState } from 'react';
import { Film, Image as ImageIcon } from 'lucide-react';
import type { PublicGalleryAlbum } from '../../shared/phase6Types';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

export function PublicGalleryPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [albums, setAlbums] = useState<PublicGalleryAlbum[]>([]);
  const [filterType, setFilterType] = useState<'ALL' | 'PHOTO' | 'VIDEO'>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'Photo & Video Gallery' : 'Galeri Foto & Video',
      pageDescription:
        locale === 'en'
          ? 'Official school photo albums and verified YouTube video documentation.'
          : 'Dokumentasi resmi kegiatan sekolah dalam album foto dan galeri video terverifikasi.',
      pathSuffix: 'galeri',
    });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<{ items: PublicGalleryAlbum[] }>(`/api/v1/public/galleries?locale=${locale}`)
      .then((res) => {
        if (active) setAlbums(res.items || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  const filtered = filterType === 'ALL' ? albums : albums.filter((a) => a.galleryType === filterType);

  return (
    <PublicShell locale={locale}>
      <section className="border-b border-slate-200 bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs font-semibold text-blue-200">
            {locale === 'en' ? 'OFFICIAL DOCUMENTATION' : 'DOKUMENTASI RESMI'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en' ? 'Photo & Video Gallery' : 'Galeri Foto & Video'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-slate-300">
            {locale === 'en'
              ? 'Published photo documentation and official school videos curated by administrators.'
              : 'Album dokumentasi kegiatan akademik, praktik kejuruan, dan video resmi sekolah.'}
          </p>
        </div>
      </section>

      <section className="bg-white py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4">
            {(['ALL', 'PHOTO', 'VIDEO'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                  filterType === t
                    ? 'bg-[#0B1F3A] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t === 'ALL'
                  ? locale === 'en'
                    ? 'All Albums'
                    : 'Semua Album'
                  : t === 'PHOTO'
                    ? locale === 'en'
                      ? 'Photo Albums'
                      : 'Galeri Foto'
                    : locale === 'en'
                      ? 'Video Albums'
                      : 'Galeri Video'}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              <div className="h-56 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-56 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-8 text-sm text-slate-600">
              {locale === 'en'
                ? 'No published gallery albums available in this category yet.'
                : 'Belum ada album galeri yang dipublikasikan pada kategori ini.'}
            </div>
          ) : (
            <div className="mt-8 space-y-10">
              {filtered.map((album) => (
                <article key={album.id} className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1D4ED8]">
                        {album.galleryType === 'VIDEO' ? (
                          <Film className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{album.galleryType === 'VIDEO' ? 'VIDEO' : 'FOTO'}</span>
                        {album.category ? ` · ${album.category}` : ''}
                      </p>
                      <h2 className="mt-1 font-display text-xl font-bold text-[#0B1F3A]">{album.title}</h2>
                      {album.description && (
                        <p className="mt-1.5 max-w-3xl text-sm text-slate-600">{album.description}</p>
                      )}
                    </div>
                  </div>

                  {album.items.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      {locale === 'en' ? 'No media items inside this album yet.' : 'Belum ada item media di dalam album ini.'}
                    </p>
                  ) : (
                    <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                      {album.items.map((item) => (
                        <figure key={item.id} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                          {item.youtubeVideoId ? (
                            <div className="aspect-video w-full bg-slate-900">
                              <iframe
                                src={`https://www.youtube-nocookie.com/embed/${item.youtubeVideoId}`}
                                title={item.caption || album.title}
                                loading="lazy"
                                referrerPolicy="strict-origin-when-cross-origin"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                                className="h-full w-full border-0"
                              />
                            </div>
                          ) : item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.caption || album.title}
                              loading="lazy"
                              className="aspect-[4/3] w-full object-cover"
                            />
                          ) : null}
                          {item.caption && (
                            <figcaption className="px-3.5 py-2.5 text-xs text-slate-700">
                              {item.caption}
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
