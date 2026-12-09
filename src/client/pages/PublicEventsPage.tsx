import React, { useEffect, useState } from 'react';
import { Calendar, Clock, MapPin } from 'lucide-react';
import type { AcademicCalendarItem, PublicEventItem } from '../../shared/phase6Types';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

interface PublicEventsResponse {
  events: PublicEventItem[];
  calendars: AcademicCalendarItem[];
}

export function PublicEventsPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [data, setData] = useState<PublicEventsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'School Events & Academic Calendar' : 'Agenda Sekolah & Kalender Akademik',
      pageDescription:
        locale === 'en'
          ? 'Official school agenda, upcoming activities, and published academic calendar.'
          : 'Jadwal kegiatan resmi sekolah, agenda terbaru, dan kalender akademik yang diterbitkan.',
      pathSuffix: 'agenda',
    });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<PublicEventsResponse>(`/api/v1/public/events?locale=${locale}`)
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

  const formatDateTime = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  return (
    <PublicShell locale={locale}>
      <section className="border-b border-slate-200 bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs font-semibold text-blue-200">
            {locale === 'en' ? 'SCHOOL SCHEDULE' : 'JADWAL RESMI SEKOLAH'}
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en' ? 'School Events & Academic Calendar' : 'Agenda Sekolah & Kalender Akademik'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-slate-300">
            {locale === 'en'
              ? 'Published institutional activities, examination schedules, and official academic milestones.'
              : 'Daftar agenda kegiatan resmi sekolah, jadwal ujian, serta kalender akademik yang telah dipublikasikan.'}
          </p>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Calendar className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
              {locale === 'en' ? 'Official School Agenda' : 'Agenda Kegiatan Sekolah'}
            </h2>
          </div>

          {loading ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="h-36 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-36 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : !data || data.events.length === 0 ? (
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-8 text-sm text-slate-600">
              {locale === 'en'
                ? 'No published school events yet. Administrators can publish schedules from the CMS.'
                : 'Belum ada agenda sekolah yang dipublikasikan. Administrator dapat menerbitkan jadwal kegiatan melalui CMS.'}
            </div>
          ) : (
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {data.events.map((ev) => (
                <article key={ev.id} className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#1D4ED8]">
                      {ev.categoryName || (locale === 'en' ? 'School Event' : 'Agenda Sekolah')}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-600 tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {formatDateTime(ev.startsAt)}
                      {ev.endsAt ? ` — ${formatDateTime(ev.endsAt)}` : ''}
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold text-[#0B1F3A]">{ev.title}</h3>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                    {ev.description}
                  </p>
                  {ev.location && (
                    <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      <span>{ev.location}</span>
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="bg-slate-50 py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="font-display text-2xl font-bold text-[#0B1F3A]">
            {locale === 'en' ? 'Academic Calendar' : 'Kalender Akademik'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {locale === 'en'
              ? 'Official semester schedule and academic year milestones.'
              : 'Rangkaian jadwal semester dan kegiatan pokok tahun ajaran berjalan.'}
          </p>

          {!loading && (!data || data.calendars.length === 0) ? (
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
              {locale === 'en'
                ? 'Academic calendar entries have not been published yet.'
                : 'Data kalender akademik belum dipublikasikan oleh administrator sekolah.'}
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-5 py-3">{locale === 'en' ? 'Academic Year' : 'Tahun Ajaran'}</th>
                    <th className="px-5 py-3">{locale === 'en' ? 'Activity / Milestone' : 'Kegiatan'}</th>
                    <th className="px-5 py-3">{locale === 'en' ? 'Date Range' : 'Rentang Tanggal'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.calendars || []).map((cal) => (
                    <tr key={cal.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                        {cal.academicYear}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{cal.title}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-600 tabular-nums">
                        {cal.startDate} — {cal.endDate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
