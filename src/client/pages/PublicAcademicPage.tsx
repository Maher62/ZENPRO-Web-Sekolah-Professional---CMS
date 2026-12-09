import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GraduationCap, Users } from 'lucide-react';
import type { PublicCmsBundle } from '../../shared/cmsTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { CircularPortrait } from '../components/SchoolCommunitySections';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

export function PublicAcademicPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [cms, setCms] = useState<PublicCmsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [staffFilter, setStaffFilter] = useState<'ALL' | 'TEACHER' | 'STAFF'>('ALL');

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'Academics, Study Programs & Faculty' : 'Akademik, Program Keahlian & GTK',
      pathSuffix: 'akademik',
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

  const filteredStaff = (cms?.staff || []).filter((s) =>
    staffFilter === 'ALL' ? true : s.staffType === staffFilter
  );

  return (
    <PublicShell locale={locale}>
      <section className="border-b border-slate-200 bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs font-semibold text-blue-200">
            {locale === 'en' ? 'ACADEMIC DIRECTORY' : 'DIREKTORI AKADEMIK'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en'
              ? 'Vocational Study Programs & Faculty (GTK)'
              : 'Program Keahlian & Guru Tenaga Kependidikan (GTK)'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
            {locale === 'en'
              ? 'Active vocational programs and verified educator & administrative staff records published by the school.'
              : 'Daftar kompetensi keahlian aktif serta direktori guru dan tenaga kependidikan resmi sekolah.'}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:px-6">
        <section>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                {locale === 'en' ? 'Vocational Study Programs' : 'Program Keahlian'}
              </h2>
            </div>
            <Link
              to={`/${locale}/ppdb`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              <span>{locale === 'en' ? 'Apply via PPDB/SPMB' : 'Daftar melalui PPDB/SPMB'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="mt-6 h-40 animate-pulse rounded-xl bg-slate-100" />
          ) : cms && cms.studyPrograms.length > 0 ? (
            <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {cms.studyPrograms.map((prog) => (
                <article key={prog.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {prog.coverImageUrl && (
                    <img src={prog.coverImageUrl} alt={prog.name} className="aspect-[16/9] w-full object-cover" />
                  )}
                  <div className="flex flex-1 flex-col p-5">
                    <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{prog.code}</p>
                    <h3 className="mt-1 font-display text-lg font-bold text-[#0B1F3A]">{prog.name}</h3>
                    {prog.summary && <p className="mt-2 text-xs font-medium leading-relaxed text-slate-700">{prog.summary}</p>}
                    {prog.description && <p className="mt-2 text-xs leading-relaxed text-slate-600">{prog.description}</p>}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
              {locale === 'en'
                ? 'No vocational study programs have been published yet. Administrators can configure active study programs in the CMS.'
                : 'Belum ada program keahlian yang diterbitkan. Administrator sekolah dapat menambahkan program keahlian melalui menu GTK & Program Keahlian di CMS.'}
            </div>
          )}
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
                {locale === 'en' ? 'Teachers & Administrative Staff (GTK)' : 'Guru & Tenaga Kependidikan (GTK)'}
              </h2>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'ALL', label: locale === 'en' ? 'All' : 'Semua' },
                  { id: 'TEACHER', label: locale === 'en' ? 'Teachers' : 'Guru' },
                  { id: 'STAFF', label: locale === 'en' ? 'Staff' : 'Tendik' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStaffFilter(tab.id)}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    staffFilter === tab.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredStaff.length > 0 ? (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredStaff.map((person) => (
                <article key={person.id} className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5">
                  <CircularPortrait
                    src={person.photoUrl}
                    alt={person.fullName}
                    name={person.fullName}
                    focalPoint={person.photoFocalPoint}
                    sizeClass="h-16 w-16"
                    ringClass="ring-2 ring-slate-100 border border-slate-200"
                    textSizeClass="text-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-sm font-bold text-slate-900">{person.fullName}</h3>
                    <p className="mt-0.5 text-xs font-semibold text-[#1D4ED8]">
                      {person.positionName || (person.staffType === 'TEACHER' ? 'Guru' : 'Tenaga Kependidikan')}
                    </p>
                    {(person.subjectArea || person.department) && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {[person.subjectArea, person.department].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {(person.message || person.bio) && (
                      <p className="mt-2 line-clamp-3 text-xs italic leading-relaxed text-slate-600">
                        “{person.message || person.bio}”
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
              {locale === 'en'
                ? 'No verified educator or staff directory records are currently published.'
                : 'Belum ada data Guru atau Tenaga Kependidikan yang dipublikasikan oleh administrator sekolah.'}
            </div>
          )}
        </section>
      </div>
    </PublicShell>
  );
}
