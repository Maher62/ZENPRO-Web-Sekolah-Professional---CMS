import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { PublicChannelsPayload } from '../../shared/ppdbTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { PUBLIC_COPY, syncBilingualSeoHead } from '../lib/i18n';

export function PublicContactPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [channels, setChannels] = useState<PublicChannelsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const t = PUBLIC_COPY[locale];

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'Contact & Location' : 'Kontak & Lokasi',
      pageDescription:
        locale === 'en'
          ? 'Official school contact information, WhatsApp service channels, social media, and campus location.'
          : 'Informasi kontak resmi sekolah, saluran WhatsApp, media sosial, dan peta lokasi sekolah.',
      pathSuffix: 'kontak',
    });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<PublicChannelsPayload>(`/api/v1/public/channels?locale=${locale}`)
      .then((res) => {
        if (active) setChannels(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  const school = identity?.school;
  const regionDisplay = school
    ? [school.district, school.city, school.province, school.country].filter(Boolean).join(', ')
    : '';

  const lat = channels?.map.latitude ?? null;
  const lng = channels?.map.longitude ?? null;
  const hasMap = typeof lat === 'number' && typeof lng === 'number';
  const osmEmbedUrl = hasMap
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${(lng - 0.008).toFixed(6)}%2C${(lat - 0.006).toFixed(6)}%2C${(lng + 0.008).toFixed(6)}%2C${(lat + 0.006).toFixed(6)}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`
    : null;
  const osmDirectUrl = hasMap
    ? `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`
    : null;

  return (
    <PublicShell locale={locale}>
      <section className="bg-school-gradient py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs text-sky-200">
            {school?.schoolName || (locale === 'en' ? 'School Portal' : 'Portal Sekolah')}
            {school?.npsn ? ` · NPSN ${school.npsn}` : ''}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en' ? 'Official Contact & Campus Location' : 'Kontak Resmi & Lokasi Sekolah'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">
            {locale === 'en'
              ? 'Reach our school office through verified official channels configured by the school administrator.'
              : 'Hubungi layanan informasi resmi sekolah melalui saluran komunikasi terverifikasi yang dikelola oleh administrator.'}
          </p>
        </div>
      </section>

      <section className="bg-white py-12 sm:py-16">
        <div className="mx-auto max-w-6xl space-y-12 px-4 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 lg:col-span-5">
              <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                {locale === 'en' ? 'School Office Details' : 'Informasi Kantor Sekolah'}
              </h2>
              <dl className="mt-5 space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">{t.fieldAddress}</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {school?.streetAddress ? (
                        <>
                          {school.streetAddress}
                          {school.postalCode ? ` (${school.postalCode})` : ''}
                        </>
                      ) : (
                        <span className="italic text-slate-500">{t.notConfigured}</span>
                      )}
                    </dd>
                    {regionDisplay && <p className="mt-0.5 text-xs text-slate-500">{regionDisplay}</p>}
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">{t.fieldPhone}</dt>
                    <dd className="mt-0.5 font-mono text-slate-800 tabular-nums">
                      {school?.phone || <span className="font-sans italic text-slate-500">{t.notConfigured}</span>}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">{t.fieldEmail}</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {school?.email ? (
                        <a href={`mailto:${school.email}`} className="text-[#1D4ED8] hover:underline">
                          {school.email}
                        </a>
                      ) : (
                        <span className="italic text-slate-500">{t.notConfigured}</span>
                      )}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                  <div>
                    <dt className="text-xs font-semibold text-slate-500">{t.fieldWebsite}</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {school?.websiteUrl ? (
                        <a
                          href={school.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                        >
                          <span>{school.websiteUrl}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="italic text-slate-500">{t.notConfigured}</span>
                      )}
                    </dd>
                  </div>
                </div>
              </dl>
            </div>

            <div className="space-y-6 lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                  {locale === 'en' ? 'Official WhatsApp Channels' : 'Layanan WhatsApp Resmi'}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {locale === 'en'
                    ? 'Active WhatsApp Click-to-Chat channels configured by the school administrator.'
                    : 'Saluran WhatsApp Click-to-Chat aktif yang dikonfigurasi oleh administrator sekolah.'}
                </p>

                {loading ? (
                  <div className="mt-4 h-20 animate-pulse rounded-lg bg-slate-100" />
                ) : channels && channels.whatsapp.length > 0 ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {channels.whatsapp.map((ch) => (
                      <a
                        key={ch.id}
                        href={ch.waUrl || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`contact-wa-${ch.channelCode.toLowerCase()}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 transition-colors hover:border-emerald-500 hover:bg-emerald-50"
                      >
                        <div className="min-w-0">
                          <p className="font-display text-sm font-bold text-emerald-950">{ch.label}</p>
                          <p className="mt-0.5 truncate font-mono text-xs text-emerald-800 tabular-nums">
                            {ch.phoneNumberE164}
                          </p>
                        </div>
                        <MessageCircle className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    {locale === 'en'
                      ? 'Official WhatsApp channels have not been activated yet.'
                      : 'Saluran WhatsApp resmi belum diaktifkan oleh administrator sekolah.'}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                  {locale === 'en' ? 'Official Social Media' : 'Media Sosial Resmi'}
                </h2>
                {loading ? (
                  <div className="mt-4 h-12 animate-pulse rounded-lg bg-slate-100" />
                ) : channels && channels.socialLinks.length > 0 ? (
                  <div className="mt-4 flex flex-wrap gap-3">
                    {channels.socialLinks.map((soc) => (
                      <a
                        key={soc.id}
                        href={soc.url || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-[#0B1F3A] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        <span>{soc.label}</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    {locale === 'en'
                      ? 'Official social media accounts have not been linked yet.'
                      : 'Tautan media sosial resmi belum dikonfigurasi oleh administrator sekolah.'}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                  {locale === 'en' ? 'Campus Location Map' : 'Peta Lokasi Sekolah'}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  {hasMap
                    ? `${school?.schoolName || ''} (${lat.toFixed(5)}, ${lng.toFixed(5)})`
                    : locale === 'en'
                      ? 'Campus GPS coordinates will appear here once configured by the school administrator.'
                      : 'Koordinat lokasi sekolah akan ditampilkan di sini setelah dikonfigurasi melalui CMS administrator.'}
                </p>
              </div>
              {osmDirectUrl && (
                <a
                  href={osmDirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-slate-50"
                >
                  <span>{locale === 'en' ? 'Open in OpenStreetMap' : 'Buka di OpenStreetMap'}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            {osmEmbedUrl ? (
              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
                <iframe
                  title={locale === 'en' ? 'School Location Map' : 'Peta Lokasi Sekolah'}
                  src={osmEmbedUrl}
                  className="h-80 w-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            ) : (
              <div className="mt-4 flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 text-center text-xs text-slate-500">
                {locale === 'en'
                  ? 'Map coordinates are not configured yet.'
                  : 'Koordinat lintang dan bujur sekolah belum diatur.'}
              </div>
            )}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
