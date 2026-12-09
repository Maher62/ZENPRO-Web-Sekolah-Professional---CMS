import React, { useEffect, useState } from 'react';
import { Award, Building2, CheckCircle2 } from 'lucide-react';
import type { PublicCmsBundle } from '../../shared/cmsTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { PUBLIC_COPY, syncBilingualSeoHead } from '../lib/i18n';

export function PublicProfilePage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [cms, setCms] = useState<PublicCmsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const t = PUBLIC_COPY[locale];

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'School Profile & Facilities' : 'Profil Sekolah & Fasilitas',
      pathSuffix: 'profil',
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

  const school = identity?.school;

  return (
    <PublicShell locale={locale}>
      <section className="bg-school-gradient border-b border-slate-200 py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs font-semibold text-sky-200">
            {school?.schoolName || (locale === 'en' ? 'School Portal' : 'Portal Sekolah')}
            {school?.npsn ? ` · NPSN ${school.npsn}` : ''}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en'
              ? 'School Profile, Facilities & Achievements'
              : 'Profil Sekolah, Fasilitas & Prestasi'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
            {locale === 'en'
              ? 'Official institutional history, vision and mission, principal message, campus facilities, and verified school achievements managed directly through the school CMS.'
              : 'Sejarah resmi sekolah, visi dan misi, sambutan kepala sekolah, fasilitas pembelajaran, serta rekam jejak prestasi yang dikelola langsung melalui CMS resmi sekolah.'}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:px-6">
        <section>
          <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
            {locale === 'en' ? 'Institutional Narrative' : 'Sejarah, Visi Misi & Sambutan'}
          </h2>
          {loading ? (
            <div className="mt-6 h-40 animate-pulse rounded-xl bg-slate-100" />
          ) : cms && cms.profiles.length > 0 ? (
            <div className="mt-6 grid gap-6">
              {cms.profiles.map((prof) => (
                <article
                  key={prof.sectionKey}
                  className="grid gap-6 rounded-xl border border-slate-200 bg-white p-6 md:grid-cols-12"
                >
                  <div className={prof.imageUrl ? 'md:col-span-8' : 'md:col-span-12'}>
                    <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{prof.sectionKey}</p>
                    <h3 className="mt-1 font-display text-xl font-bold text-[#0B1F3A]">{prof.title}</h3>
                    <div className="mt-3 space-y-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {prof.content}
                    </div>
                  </div>
                  {prof.imageUrl && (
                    <div className="md:col-span-4">
                      <img
                        src={prof.imageUrl}
                        alt={prof.title}
                        className="aspect-[4/3] w-full rounded-lg border border-slate-200 object-cover"
                      />
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
              {locale === 'en'
                ? 'School profile sections (History, Vision & Mission, Principal Message) are currently in draft and awaiting publication by the school administrator.'
                : 'Bagian profil sekolah (Sejarah, Visi & Misi, Sambutan Kepala Sekolah) masih berstatus draft dan menunggu publikasi oleh administrator sekolah.'}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
              {locale === 'en' ? 'Campus Facilities' : 'Fasilitas Sekolah'}
            </h2>
          </div>
          {cms && cms.facilities.length > 0 ? (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {cms.facilities.map((fac) => (
                <article key={fac.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {fac.imageUrl && (
                    <img src={fac.imageUrl} alt={fac.name} className="aspect-[16/10] w-full object-cover" />
                  )}
                  <div className="p-5">
                    <h3 className="font-display text-base font-bold text-[#0B1F3A]">{fac.name}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">{fac.description}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              {t.phaseStatusEmpty}
            </p>
          )}
        </section>

        <section>
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
              {locale === 'en' ? 'Verified School Achievements' : 'Prestasi Sekolah'}
            </h2>
          </div>
          {cms && cms.achievements.length > 0 ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {cms.achievements.map((ach) => (
                <article key={ach.id} className="flex gap-4 rounded-xl border border-slate-200 bg-white p-5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                      {ach.level}
                      {ach.achievedDate ? ` · ${ach.achievedDate}` : ''}
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-slate-900">{ach.title}</h3>
                    {ach.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{ach.description}</p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              {t.phaseStatusEmpty}
            </p>
          )}
        </section>
      </div>
    </PublicShell>
  );
}
