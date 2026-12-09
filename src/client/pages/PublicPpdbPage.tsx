import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Info,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  PpdbApplicationStatus,
  PpdbSubmissionReceipt,
  PublicPpdbOverview,
  PublicPpdbStatusResult,
} from '../../shared/ppdbTypes';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { ToastBanner, type ToastMessage } from '../components/Toast';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { ApiClientError, apiRequest, apiUpload } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

type PpdbTab = 'INFO' | 'REQUIREMENTS' | 'REGISTER' | 'STATUS';

const STATUS_LABELS: Record<PpdbApplicationStatus, { id: string; en: string; tone: string }> = {
  DRAFT: { id: 'Draft', en: 'Draft', tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  SUBMITTED: { id: 'Terkirim', en: 'Submitted', tone: 'bg-blue-50 text-blue-800 border-blue-200' },
  UNDER_REVIEW: { id: 'Sedang Diverifikasi', en: 'Under Review', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  DOCUMENTS_INCOMPLETE: {
    id: 'Berkas Belum Lengkap',
    en: 'Documents Incomplete',
    tone: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  VERIFIED: { id: 'Berkas Terverifikasi', en: 'Verified', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  ACCEPTED: { id: 'Diterima', en: 'Accepted', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  REJECTED: { id: 'Tidak Diterima', en: 'Not Accepted', tone: 'bg-red-50 text-red-800 border-red-200' },
  WAITLISTED: { id: 'Cadangan', en: 'Waitlisted', tone: 'bg-slate-100 text-slate-800 border-slate-300' },
};

export function PublicPpdbPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [activeTab, setActiveTab] = useState<PpdbTab>('INFO');
  const [overview, setOverview] = useState<PublicPpdbOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Registration Form State
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<PpdbSubmissionReceipt | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [uploadingReqCode, setUploadingReqCode] = useState<string | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    trackId: '',
    studyProgramId: '',
    fullName: '',
    nik: '',
    nisn: '',
    birthPlace: '',
    birthDate: '',
    gender: 'L' as 'L' | 'P',
    originSchool: '',
    phone: '',
    email: '',
    street: '',
    village: '',
    district: '',
    city: '',
    province: '',
    postalCode: '',
    guardianRelation: 'AYAH' as 'AYAH' | 'IBU' | 'WALI',
    guardianName: '',
    guardianPhone: '',
    guardianOccupation: '',
  });

  // Status Check State
  const [statusRegNo, setStatusRegNo] = useState('');
  const [statusAccessCode, setStatusAccessCode] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusResult, setStatusResult] = useState<PublicPpdbStatusResult | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'Online Admissions (PPDB / SPMB)' : 'PPDB / SPMB Online',
      pageDescription:
        locale === 'en'
          ? 'Official online student admissions portal: admission tracks, document requirements, registration form, and privacy-safe status check.'
          : 'Portal resmi pendaftaran peserta didik baru (PPDB/SPMB) online: jalur pendaftaran, persyaratan berkas, formulir pendaftaran, dan cek status.',
      pathSuffix: 'ppdb',
    });
  }, [locale, identity]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<PublicPpdbOverview>(`/api/v1/public/ppdb/overview?locale=${locale}`)
      .then((res) => {
        if (!active) return;
        setOverview(res);
        setForm((prev) => ({
          ...prev,
          trackId: prev.trackId || res.tracks[0]?.id || '',
          studyProgramId: prev.studyProgramId || res.studyPrograms[0]?.id || '',
        }));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview?.activePeriod) return;
    setSubmitting(true);
    setToast(null);
    try {
      const res = await apiRequest<PpdbSubmissionReceipt>('/api/v1/public/ppdb/register', {
        method: 'POST',
        body: {
          periodId: overview.activePeriod.id,
          trackId: form.trackId,
          studyProgramId: form.studyProgramId,
          fullName: form.fullName,
          nik: form.nik,
          nisn: form.nisn,
          birthPlace: form.birthPlace,
          birthDate: form.birthDate,
          gender: form.gender,
          originSchool: form.originSchool,
          phone: form.phone,
          email: form.email || null,
          address: {
            street: form.street,
            village: form.village,
            district: form.district,
            city: form.city,
            province: form.province,
            postalCode: form.postalCode,
          },
          guardian: {
            relationType: form.guardianRelation,
            fullName: form.guardianName,
            phone: form.guardianPhone,
            occupation: form.guardianOccupation,
          },
        },
      });
      setReceipt(res);
      setStatusRegNo(res.registrationNumber);
      setStatusAccessCode(res.accessCode);
      setUploadedDocs({});
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text:
          locale === 'en'
            ? 'Registration submitted! Save your Registration Number and Access Code below.'
            : 'Pendaftaran berhasil dikirim! Simpan Nomor Pendaftaran dan Kode Akses Anda di bawah ini.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text:
          err instanceof ApiClientError
            ? err.message
            : locale === 'en'
              ? 'Failed to submit registration.'
              : 'Gagal mengirim formulir pendaftaran.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReceipt = async () => {
    if (!receipt) return;
    const text = `Nomor Pendaftaran: ${receipt.registrationNumber}\nKode Akses: ${receipt.accessCode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReceipt(true);
      setTimeout(() => setCopiedReceipt(false), 2500);
    } catch {
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: text,
      });
    }
  };

  const handleDocumentUpload = async (requirementCode: string, file: File | null) => {
    if (!file || !receipt) return;
    setUploadingReqCode(requirementCode);
    setToast(null);
    try {
      const fd = new FormData();
      fd.append('registrationNumber', receipt.registrationNumber);
      fd.append('accessCode', receipt.accessCode);
      fd.append('requirementCode', requirementCode);
      fd.append('file', file);
      const res = await apiUpload<{ originalName: string }>('/api/v1/public/ppdb/documents', fd, null);
      setUploadedDocs((prev) => ({ ...prev, [requirementCode]: res.originalName || file.name }));
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text:
          locale === 'en'
            ? `Document ${requirementCode} uploaded securely to private storage.`
            : `Berkas ${requirementCode} berhasil diunggah ke penyimpanan privat sekolah.`,
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengunggah berkas.',
      });
    } finally {
      setUploadingReqCode(null);
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingStatus(true);
    setStatusError(null);
    setStatusResult(null);
    try {
      const res = await apiRequest<PublicPpdbStatusResult>('/api/v1/public/ppdb/status', {
        method: 'POST',
        body: {
          registrationNumber: statusRegNo.trim(),
          accessCode: statusAccessCode.trim(),
        },
      });
      setStatusResult(res);
    } catch (err) {
      setStatusError(
        err instanceof ApiClientError
          ? err.message
          : locale === 'en'
            ? 'Unable to verify registration status.'
            : 'Gagal memeriksa status pendaftaran.'
      );
    } finally {
      setCheckingStatus(false);
    }
  };

  const tabs: Array<{ key: PpdbTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'INFO', label: locale === 'en' ? 'Information & Tracks' : 'Informasi & Jalur', icon: Info },
    { key: 'REQUIREMENTS', label: locale === 'en' ? 'Requirements' : 'Persyaratan', icon: ClipboardCheck },
    { key: 'REGISTER', label: locale === 'en' ? 'Registration Form' : 'Formulir Pendaftaran', icon: FileText },
    { key: 'STATUS', label: locale === 'en' ? 'Check Status' : 'Cek Status Pendaftaran', icon: Search },
  ];

  return (
    <PublicShell locale={locale}>
      <section className="bg-school-gradient py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono text-xs text-sky-200">
            {identity?.school.schoolName || (locale === 'en' ? 'School Portal' : 'Portal Sekolah')} · PPDB / SPMB ONLINE
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en'
              ? 'New Student Admissions (PPDB / SPMB)'
              : 'Penerimaan Peserta Didik Baru (PPDB / SPMB)'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-300">
            {overview?.activePeriod
              ? `${overview.activePeriod.name} (${overview.activePeriod.academicYear}) · ${overview.activePeriod.startDate} – ${overview.activePeriod.endDate}`
              : locale === 'en'
                ? 'Official admissions information and online registration portal.'
                : 'Portal resmi informasi pendaftaran, unggah berkas privat, dan pemantauan status seleksi.'}
          </p>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div
            role="tablist"
            aria-label={locale === 'en' ? 'PPDB Navigation Tabs' : 'Navigasi Portal PPDB'}
            className="flex flex-wrap gap-2 py-4"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`ppdb-tab-${tab.key.toLowerCase()}`}
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[#0B1F3A] text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="bg-slate-50 py-10 sm:py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              {locale === 'en' ? 'Loading admissions portal...' : 'Memuat informasi PPDB/SPMB...'}
            </div>
          ) : (
            <>
              {/* TAB 1: INFORMATION & TRACKS */}
              {activeTab === 'INFO' && (
                <div className="space-y-8">
                  {!overview?.isOpen ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-8">
                      <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                        {locale === 'en'
                          ? 'Online Admissions Currently Closed'
                          : 'Pendaftaran Online Belum Dibuka'}
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                        {locale === 'en'
                          ? 'An active admission period with available tracks and study programs has not been opened by the school administrator yet. You can still check an existing registration status using the Check Status tab.'
                          : 'Periode penerimaan aktif beserta jalur pendaftaran dan program keahlian belum dibuka oleh panitia sekolah. Apabila Anda sudah memiliki Nomor Pendaftaran, Anda tetap dapat menggunakan tab Cek Status Pendaftaran.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl border border-blue-200 bg-white p-6">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                              {locale === 'en' ? 'ACTIVE ADMISSION PERIOD' : 'PERIODE PENERIMAAN AKTIF'} ·{' '}
                              {overview.activePeriod?.academicYear}
                            </p>
                            <h2 className="mt-1 font-display text-xl font-bold text-[#0B1F3A]">
                              {overview.activePeriod?.name}
                            </h2>
                            <p className="mt-1 font-mono text-xs text-slate-600 tabular-nums">
                              {overview.activePeriod?.startDate} — {overview.activePeriod?.endDate}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('REGISTER')}
                            className="rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                          >
                            {locale === 'en' ? 'Start Online Registration' : 'Daftar Sekarang'}
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-6 lg:grid-cols-2">
                        <div className="rounded-xl border border-slate-200 bg-white p-6">
                          <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                            {locale === 'en' ? 'Admission Tracks & Quotas' : 'Jalur Pendaftaran & Kuota'}
                          </h3>
                          <div className="mt-4 space-y-3">
                            {overview.tracks.map((tr) => (
                              <div
                                key={tr.id}
                                className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="font-display text-sm font-bold text-[#0B1F3A]">
                                    {tr.name}
                                  </p>
                                  <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                                    {tr.quota
                                      ? `${locale === 'en' ? 'Quota' : 'Kuota'}: ${tr.quota}`
                                      : tr.code}
                                  </span>
                                </div>
                                {tr.description && (
                                  <p className="mt-1.5 text-xs text-slate-600">{tr.description}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white p-6">
                          <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                            {locale === 'en' ? 'Available Study Programs' : 'Pilihan Program Keahlian'}
                          </h3>
                          <div className="mt-4 space-y-3">
                            {overview.studyPrograms.map((sp) => (
                              <div
                                key={sp.id}
                                className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                              >
                                <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{sp.code}</p>
                                <p className="mt-0.5 font-display text-sm font-bold text-slate-900">{sp.name}</p>
                                {sp.summary && <p className="mt-1 text-xs text-slate-600">{sp.summary}</p>}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {overview.announcements.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-white p-6">
                          <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                            {locale === 'en' ? 'Official Admissions Announcements' : 'Pengumuman Resmi PPDB/SPMB'}
                          </h3>
                          <div className="mt-4 divide-y divide-slate-200">
                            {overview.announcements.map((ann) => (
                              <article key={ann.id} className="py-4 first:pt-0 last:pb-0">
                                <h4 className="font-display text-sm font-bold text-slate-900">{ann.title}</h4>
                                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                                  {ann.body}
                                </p>
                              </article>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: REQUIREMENTS */}
              {activeTab === 'REQUIREMENTS' && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                    {locale === 'en' ? 'Document Requirements Checklist' : 'Daftar Persyaratan Berkas Pendaftaran'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {locale === 'en'
                      ? 'All uploaded applicant files are stored exclusively in private school storage and are never publicly accessible.'
                      : 'Seluruh berkas pendaftar disimpan secara eksklusif pada penyimpanan privat sekolah dan hanya dapat diakses oleh panitia verifikasi.'}
                  </p>

                  {!overview?.requirements || overview.requirements.length === 0 ? (
                    <p className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                      {locale === 'en'
                        ? 'No document requirements have been configured for the active period yet.'
                        : 'Belum ada daftar persyaratan berkas yang dikonfigurasi untuk periode aktif.'}
                    </p>
                  ) : (
                    <div className="mt-6 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2.5 pr-4 font-semibold">Kode</th>
                            <th className="py-2.5 pr-4 font-semibold">
                              {locale === 'en' ? 'Document Name' : 'Nama Berkas'}
                            </th>
                            <th className="py-2.5 pr-4 font-semibold">Status</th>
                            <th className="py-2.5 pr-4 font-semibold">Format</th>
                            <th className="py-2.5 font-semibold">Maks.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {overview.requirements.map((req) => (
                            <tr key={req.id}>
                              <td className="py-3 pr-4 font-mono font-semibold text-[#1D4ED8]">{req.code}</td>
                              <td className="py-3 pr-4 font-medium text-slate-900">{req.label}</td>
                              <td className="py-3 pr-4">
                                <span
                                  className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                                    req.isRequired
                                      ? 'border-blue-200 bg-blue-50 text-blue-800'
                                      : 'border-slate-200 bg-slate-50 text-slate-600'
                                  }`}
                                >
                                  {req.isRequired
                                    ? locale === 'en'
                                      ? 'Required'
                                      : 'Wajib'
                                    : locale === 'en'
                                      ? 'Optional'
                                      : 'Opsional'}
                                </span>
                              </td>
                              <td className="py-3 pr-4 font-mono text-slate-600">
                                {req.allowedMime || 'PDF, JPG, PNG, WEBP'}
                              </td>
                              <td className="py-3 font-mono text-slate-600 tabular-nums">
                                {req.maxSizeKb ? `${Math.round(req.maxSizeKb / 1024)} MB` : '5 MB'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: REGISTRATION FORM & RECEIPT */}
              {activeTab === 'REGISTER' && (
                <div>
                  {!overview?.isOpen ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
                      {locale === 'en'
                        ? 'Registration is currently closed. Please check back when the school opens an active period.'
                        : 'Formulir pendaftaran saat ini ditutup karena belum ada periode aktif yang dibuka oleh sekolah.'}
                    </div>
                  ) : receipt ? (
                    <div className="space-y-6">
                      <div className="rounded-xl border border-emerald-200 bg-white p-6 sm:p-8">
                        <div className="flex items-start gap-3">
                          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
                          <div>
                            <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                              {locale === 'en'
                                ? 'Registration Receipt (Bukti Pendaftaran)'
                                : 'Bukti Pendaftaran Online Berhasil Dibuat'}
                            </h2>
                            <p className="mt-1 text-xs text-slate-600">
                              {locale === 'en'
                                ? 'Save your Registration Number and Access Code securely. The Access Code is shown only once and is required to check status or upload documents.'
                                : 'Simpan Nomor Pendaftaran dan Kode Akses Anda dengan aman. Kode Akses hanya ditampilkan satu kali ini dan dibutuhkan untuk cek status dan unggah berkas.'}
                            </p>
                          </div>
                        </div>

                        <div className="mt-6 grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-5 sm:grid-cols-2">
                          <div>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {locale === 'en' ? 'Registration Number' : 'Nomor Pendaftaran'}
                            </p>
                            <p
                              data-testid="ppdb-receipt-regno"
                              className="mt-1 font-mono text-lg font-bold text-[#0B1F3A] tabular-nums"
                            >
                              {receipt.registrationNumber}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {locale === 'en' ? 'Private Access Code' : 'Kode Akses Rahasia'}
                            </p>
                            <p
                              data-testid="ppdb-receipt-accesscode"
                              className="mt-1 font-mono text-lg font-bold text-[#1D4ED8] tabular-nums"
                            >
                              {receipt.accessCode}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {locale === 'en' ? 'Track & Period' : 'Periode & Jalur'}
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-slate-800">
                              {receipt.periodName} · {receipt.trackName}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold text-slate-500">
                              {locale === 'en' ? 'Study Program' : 'Program Keahlian'}
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-slate-800">
                              {receipt.studyProgramName}
                            </p>
                          </div>
                        </div>

                        <div className="mt-5 flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => void handleCopyReceipt()}
                            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            {copiedReceipt ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {copiedReceipt
                                ? locale === 'en'
                                  ? 'Copied!'
                                  : 'Disalin!'
                                : locale === 'en'
                                  ? 'Copy Registration Details'
                                  : 'Salin Nomor & Kode Akses'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('STATUS')}
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            <Search className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {locale === 'en' ? 'Go to Status Check' : 'Lanjut ke Cek Status'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Private Document Uploads */}
                      <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                          <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                            {locale === 'en'
                              ? 'Upload Private Applicant Documents (PDF / JPG / PNG / WEBP)'
                              : 'Unggah Berkas Persyaratan Privat (PDF / JPG / PNG / WEBP)'}
                          </h3>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {locale === 'en'
                            ? 'Maximum 5 MB per file. Files are validated by binary signature and stored privately.'
                            : 'Maksimal 5 MB per berkas. Berkas divalidasi dengan pemeriksaan magic-bytes dan disimpan secara privat.'}
                        </p>

                        <div className="mt-5 space-y-3">
                          {(overview.requirements.length > 0
                            ? overview.requirements
                            : [{ id: 'default-kk', code: 'KK', label: 'Kartu Keluarga / Berkas Pendukung', isRequired: true, allowedMime: 'PDF, JPG, PNG', maxSizeKb: 5120 }]
                          ).map((req) => (
                            <div
                              key={req.id}
                              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4"
                            >
                              <div>
                                <p className="font-mono text-xs font-bold text-[#0B1F3A]">
                                  {req.code} · {req.label}
                                </p>
                                {uploadedDocs[req.code] ? (
                                  <p className="mt-1 text-xs font-semibold text-emerald-700">
                                    ✓ {uploadedDocs[req.code]}
                                  </p>
                                ) : (
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    {req.isRequired
                                      ? locale === 'en'
                                        ? 'Required document'
                                        : 'Berkas wajib'
                                      : locale === 'en'
                                        ? 'Optional document'
                                        : 'Berkas opsional'}
                                  </p>
                                )}
                              </div>

                              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800">
                                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {uploadingReqCode === req.code
                                    ? locale === 'en'
                                      ? 'Uploading...'
                                      : 'Mengunggah...'
                                    : uploadedDocs[req.code]
                                      ? locale === 'en'
                                        ? 'Replace File'
                                        : 'Ganti Berkas'
                                      : locale === 'en'
                                        ? 'Upload File'
                                        : 'Pilih Berkas'}
                                </span>
                                <input
                                  type="file"
                                  data-testid={`ppdb-upload-${req.code.toLowerCase()}`}
                                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                                  className="sr-only"
                                  disabled={uploadingReqCode === req.code}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0] || null;
                                    void handleDocumentUpload(req.code, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleRegisterSubmit} className="space-y-6">
                      <div className="rounded-xl border border-slate-200 bg-white p-6">
                        <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                          01. {locale === 'en' ? 'Track & Study Program Selection' : 'Pilihan Jalur & Program Keahlian'}
                        </h2>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          <div>
                            <label htmlFor="ppdb-track" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Admission Track *' : 'Jalur Pendaftaran *'}
                            </label>
                            <select
                              id="ppdb-track"
                              required
                              value={form.trackId}
                              onChange={(e) => updateField('trackId', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                            >
                              {overview.tracks.map((tr) => (
                                <option key={tr.id} value={tr.id}>
                                  {tr.name} ({tr.code})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="ppdb-program" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Study Program *' : 'Program Keahlian Pilihan *'}
                            </label>
                            <select
                              id="ppdb-program"
                              required
                              value={form.studyProgramId}
                              onChange={(e) => updateField('studyProgramId', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                            >
                              {overview.studyPrograms.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  {sp.code} — {sp.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-6">
                        <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                          02. {locale === 'en' ? 'Applicant Identity' : 'Data Calon Peserta Didik'}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {locale === 'en'
                            ? 'NIK is encrypted at rest using AES-256-GCM and never displayed in plaintext publicly.'
                            : 'NIK dienkripsi menggunakan AES-256-GCM dan tidak pernah ditampilkan terbuka pada layanan publik.'}
                        </p>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          <div className="sm:col-span-2">
                            <label htmlFor="ppdb-fullname" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Full Name *' : 'Nama Lengkap *'}
                            </label>
                            <input
                              id="ppdb-fullname"
                              type="text"
                              required
                              value={form.fullName}
                              onChange={(e) => updateField('fullName', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-nik" className="block text-xs font-semibold text-slate-700">
                              NIK (16 Digit) *
                            </label>
                            <input
                              id="ppdb-nik"
                              type="text"
                              required
                              inputMode="numeric"
                              maxLength={16}
                              pattern="\d{16}"
                              value={form.nik}
                              onChange={(e) => updateField('nik', e.target.value.replace(/\D/g, '').slice(0, 16))}
                              placeholder="3515080101090001"
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-nisn" className="block text-xs font-semibold text-slate-700">
                              NISN (10 Digit, Opsional)
                            </label>
                            <input
                              id="ppdb-nisn"
                              type="text"
                              inputMode="numeric"
                              maxLength={10}
                              value={form.nisn}
                              onChange={(e) => updateField('nisn', e.target.value.replace(/\D/g, '').slice(0, 10))}
                              placeholder="0091234567"
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-birthplace" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Birth Place *' : 'Tempat Lahir *'}
                            </label>
                            <input
                              id="ppdb-birthplace"
                              type="text"
                              required
                              value={form.birthPlace}
                              onChange={(e) => updateField('birthPlace', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-birthdate" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Birth Date *' : 'Tanggal Lahir *'}
                            </label>
                            <input
                              id="ppdb-birthdate"
                              type="date"
                              required
                              value={form.birthDate}
                              onChange={(e) => updateField('birthDate', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-gender" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Gender *' : 'Jenis Kelamin *'}
                            </label>
                            <select
                              id="ppdb-gender"
                              required
                              value={form.gender}
                              onChange={(e) => updateField('gender', e.target.value as 'L' | 'P')}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                            >
                              <option value="L">{locale === 'en' ? 'Male (L)' : 'Laki-laki (L)'}</option>
                              <option value="P">{locale === 'en' ? 'Female (P)' : 'Perempuan (P)'}</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="ppdb-origin" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Origin School (SMP/MTs) *' : 'Asal Sekolah (SMP/MTs) *'}
                            </label>
                            <input
                              id="ppdb-origin"
                              type="text"
                              required
                              value={form.originSchool}
                              onChange={(e) => updateField('originSchool', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-phone" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Phone / WhatsApp *' : 'Nomor HP / WhatsApp *'}
                            </label>
                            <input
                              id="ppdb-phone"
                              type="tel"
                              required
                              value={form.phone}
                              onChange={(e) => updateField('phone', e.target.value)}
                              placeholder="081234567890"
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-email" className="block text-xs font-semibold text-slate-700">
                              Email ({locale === 'en' ? 'Optional' : 'Opsional'})
                            </label>
                            <input
                              id="ppdb-email"
                              type="email"
                              value={form.email}
                              onChange={(e) => updateField('email', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-6">
                        <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                          03. {locale === 'en' ? 'Home Address & Guardian' : 'Alamat Domisili & Data Orang Tua/Wali'}
                        </h2>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          <div className="sm:col-span-2">
                            <label htmlFor="ppdb-street" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Street Address *' : 'Alamat Jalan / RT / RW *'}
                            </label>
                            <input
                              id="ppdb-street"
                              type="text"
                              required
                              value={form.street}
                              onChange={(e) => updateField('street', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-city" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'City / Regency *' : 'Kota / Kabupaten *'}
                            </label>
                            <input
                              id="ppdb-city"
                              type="text"
                              required
                              value={form.city}
                              onChange={(e) => updateField('city', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-province" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Province *' : 'Provinsi *'}
                            </label>
                            <input
                              id="ppdb-province"
                              type="text"
                              required
                              value={form.province}
                              onChange={(e) => updateField('province', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-guardian-rel" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Guardian Relation *' : 'Hubungan Orang Tua / Wali *'}
                            </label>
                            <select
                              id="ppdb-guardian-rel"
                              value={form.guardianRelation}
                              onChange={(e) =>
                                updateField('guardianRelation', e.target.value as 'AYAH' | 'IBU' | 'WALI')
                              }
                              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                            >
                              <option value="AYAH">Ayah</option>
                              <option value="IBU">Ibu</option>
                              <option value="WALI">Wali</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="ppdb-guardian-name" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Guardian Full Name *' : 'Nama Orang Tua / Wali *'}
                            </label>
                            <input
                              id="ppdb-guardian-name"
                              type="text"
                              required
                              value={form.guardianName}
                              onChange={(e) => updateField('guardianName', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-guardian-phone" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Guardian Phone *' : 'Nomor HP Orang Tua / Wali *'}
                            </label>
                            <input
                              id="ppdb-guardian-phone"
                              type="tel"
                              required
                              value={form.guardianPhone}
                              onChange={(e) => updateField('guardianPhone', e.target.value)}
                              placeholder="081298765432"
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                            />
                          </div>

                          <div>
                            <label htmlFor="ppdb-guardian-occ" className="block text-xs font-semibold text-slate-700">
                              {locale === 'en' ? 'Occupation (Optional)' : 'Pekerjaan (Opsional)'}
                            </label>
                            <input
                              id="ppdb-guardian-occ"
                              type="text"
                              value={form.guardianOccupation}
                              onChange={(e) => updateField('guardianOccupation', e.target.value)}
                              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submitting}
                          data-testid="ppdb-submit-btn"
                          className="rounded-lg bg-[#1D4ED8] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
                        >
                          {submitting
                            ? locale === 'en'
                              ? 'Submitting Registration...'
                              : 'Mengirim Pendaftaran...'
                            : locale === 'en'
                              ? 'Submit Online Registration'
                              : 'Kirim Formulir Pendaftaran'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* TAB 4: PRIVACY-SAFE STATUS CHECK */}
              {activeTab === 'STATUS' && (
                <div className="mx-auto max-w-3xl space-y-6">
                  <form
                    onSubmit={handleCheckStatus}
                    className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
                  >
                    <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                      {locale === 'en' ? 'Check Registration Status' : 'Cek Status Pendaftaran PPDB/SPMB'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      {locale === 'en'
                        ? 'Enter your Registration Number and private Access Code. Personal NIK and contact details are never exposed here.'
                        : 'Masukkan Nomor Pendaftaran dan Kode Akses rahasia Anda. Demi privasi, NIK dan nomor kontak pribadi tidak pernah ditampilkan.'}
                    </p>

                    <div className="mt-5 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="status-regno" className="block text-xs font-semibold text-slate-700">
                          {locale === 'en' ? 'Registration Number *' : 'Nomor Pendaftaran *'}
                        </label>
                        <input
                          id="status-regno"
                          type="text"
                          required
                          value={statusRegNo}
                          onChange={(e) => setStatusRegNo(e.target.value.toUpperCase())}
                          placeholder="SPMB-2026-XXXXXX"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                        />
                      </div>

                      <div>
                        <label htmlFor="status-code" className="block text-xs font-semibold text-slate-700">
                          {locale === 'en' ? 'Access Code *' : 'Kode Akses *'}
                        </label>
                        <input
                          id="status-code"
                          type="text"
                          required
                          value={statusAccessCode}
                          onChange={(e) => setStatusAccessCode(e.target.value.toUpperCase())}
                          placeholder="XXXXXXXX"
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                        />
                      </div>
                    </div>

                    {statusError && (
                      <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                        {statusError}
                      </p>
                    )}

                    <div className="mt-5 flex justify-end">
                      <button
                        type="submit"
                        disabled={checkingStatus}
                        data-testid="ppdb-check-status-btn"
                        className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        <Search className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {checkingStatus
                            ? locale === 'en'
                              ? 'Checking...'
                              : 'Memeriksa...'
                            : locale === 'en'
                              ? 'Check Status'
                              : 'Periksa Status'}
                        </span>
                      </button>
                    </div>
                  </form>

                  {statusResult && (
                    <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                        <div>
                          <p className="font-mono text-xs text-slate-500 tabular-nums">
                            {statusResult.registrationNumber} · {statusResult.academicYear}
                          </p>
                          <h3 className="mt-1 font-display text-xl font-bold text-[#0B1F3A]">
                            {statusResult.maskedApplicantName}
                          </h3>
                          <p className="mt-1 text-xs text-slate-600">
                            {statusResult.periodName} · {statusResult.trackName} · {statusResult.studyProgramName}
                          </p>
                        </div>
                        <div className="text-right">
                          <span
                            data-testid="ppdb-public-status-value"
                            data-status={statusResult.status}
                            className={`inline-block rounded border px-3 py-1 text-xs font-bold ${
                              STATUS_LABELS[statusResult.status]?.tone || 'border-slate-200 bg-slate-100 text-slate-700'
                            }`}
                          >
                            {locale === 'en'
                              ? STATUS_LABELS[statusResult.status]?.en || statusResult.status
                              : STATUS_LABELS[statusResult.status]?.id || statusResult.status}
                          </span>
                        </div>
                      </div>

                      <div>
                        <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                          {locale === 'en' ? 'Uploaded Documents Verification' : 'Status Verifikasi Berkas'}
                        </h4>
                        {statusResult.documents.length === 0 ? (
                          <p className="mt-2 text-xs text-slate-500">
                            {locale === 'en'
                              ? 'No documents uploaded yet.'
                              : 'Belum ada berkas yang diunggah.'}
                          </p>
                        ) : (
                          <div className="mt-3 space-y-2">
                            {statusResult.documents.map((doc) => (
                              <div
                                key={doc.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs"
                              >
                                <div>
                                  <span className="font-mono font-bold text-[#0B1F3A]">
                                    {doc.requirementCode}
                                  </span>{' '}
                                  <span className="text-slate-600">({doc.originalName})</span>
                                  {doc.reviewerNote && (
                                    <p className="mt-0.5 text-[11px] text-slate-600">{doc.reviewerNote}</p>
                                  )}
                                </div>
                                <span
                                  className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                    doc.verificationStatus === 'APPROVED'
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                      : doc.verificationStatus === 'REJECTED'
                                        ? 'border-red-200 bg-red-50 text-red-800'
                                        : 'border-amber-200 bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {doc.verificationStatus}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                          {locale === 'en' ? 'Selection Status Timeline' : 'Riwayat Status Pendaftaran'}
                        </h4>
                        <ol className="mt-3 space-y-2.5">
                          {statusResult.statusHistory.map((h) => (
                            <li
                              key={h.id}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono font-bold text-[#0B1F3A]">{h.toStatus}</span>
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                  {new Date(h.createdAt).toLocaleString(locale === 'en' ? 'en-US' : 'id-ID')}
                                </span>
                              </div>
                              {h.note && <p className="mt-1 text-slate-700">{h.note}</p>}
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </PublicShell>
  );
}
