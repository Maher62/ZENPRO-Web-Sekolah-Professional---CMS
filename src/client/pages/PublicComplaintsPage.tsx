import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, MessageSquare, Paperclip, Search, Send, ShieldCheck } from 'lucide-react';
import type {
  ComplaintCategoryItem,
  ComplaintReceipt,
  ComplaintStatus,
  PublicComplaintTrackResult,
} from '../../shared/phase6Types';
import type { Locale } from '../../shared/types';
import { PublicShell } from '../components/PublicShell';
import { Toast } from '../components/Toast';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { ApiClientError, apiRequest } from '../lib/api';
import { syncBilingualSeoHead } from '../lib/i18n';

const STATUS_LABELS: Record<ComplaintStatus, { id: string; en: string; cls: string }> = {
  SUBMITTED: { id: 'Diterima', en: 'Submitted', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  IN_REVIEW: { id: 'Ditinjau', en: 'In Review', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  IN_PROGRESS: { id: 'Diproses', en: 'In Progress', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  RESOLVED: { id: 'Selesai Ditindaklanjuti', en: 'Resolved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  CLOSED: { id: 'Ditutup', en: 'Closed', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export function PublicComplaintsPage({ locale }: { locale: Locale }) {
  const { identity } = usePublicIdentity();
  const [activeTab, setActiveTab] = useState<'submit' | 'track'>('submit');
  const [categories, setCategories] = useState<Array<ComplaintCategoryItem & { name: string }>>([]);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Submit form state
  const [categoryId, setCategoryId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<ComplaintReceipt | null>(null);

  // Private evidence upload state (after receipt)
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [uploadedEvidenceNames, setUploadedEvidenceNames] = useState<string[]>([]);

  // Track & reply state
  const [trackCode, setTrackCode] = useState('');
  const [trackSecret, setTrackSecret] = useState('');
  const [tracking, setTracking] = useState(false);
  const [tracked, setTracked] = useState<PublicComplaintTrackResult | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  useEffect(() => {
    syncBilingualSeoHead(locale, identity, {
      pageTitle: locale === 'en' ? 'Private Complaints & Aspirations' : 'Pengaduan & Aspirasi Privat',
      pageDescription:
        locale === 'en'
          ? 'Confidential reporting channel with randomized ticket codes and private follow-up.'
          : 'Layanan pengaduan dan aspirasi privat dengan kode tiket acak, lampiran rahasia, dan tindak lanjut terverifikasi.',
      pathSuffix: 'pengaduan',
    });
  }, [locale, identity]);

  useEffect(() => {
    apiRequest<{ items: Array<ComplaintCategoryItem & { name: string }> }>(
      `/api/v1/public/complaints/categories?locale=${locale}`
    )
      .then((res) => {
        setCategories(res.items || []);
        if (res.items.length > 0 && !categoryId) {
          setCategoryId(res.items[0].id);
        }
      })
      .catch(() => {});
  }, [locale]);

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<ComplaintReceipt>('/api/v1/public/complaints', {
        method: 'POST',
        body: {
          categoryId,
          subject,
          description,
          reporterName: reporterName.trim() || null,
          reporterContact: reporterContact.trim() || null,
        },
      });
      setReceipt(res);
      setTrackCode(res.ticketCode);
      setTrackSecret(res.accessSecret);
      setUploadedEvidenceNames([]);
      setSubject('');
      setDescription('');
      setToast({
        tone: 'success',
        text:
          locale === 'en'
            ? 'Your confidential report has been received. Save your ticket code and secret.'
            : 'Laporan privat Anda telah diterima. Harap simpan kode tiket dan kode rahasia.',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengirim pengaduan.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receipt || !evidenceFile) return;
    setUploadingEvidence(true);
    try {
      const formData = new FormData();
      formData.append('ticketCode', receipt.ticketCode);
      formData.append('accessSecret', receipt.accessSecret);
      formData.append('file', evidenceFile);

      const res = await fetch('/api/v1/public/complaints/attachments', {
        method: 'POST',
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Gagal mengunggah bukti lampiran.');
      }
      setUploadedEvidenceNames((prev) => [...prev, json.originalFilename || evidenceFile.name]);
      setEvidenceFile(null);
      setToast({
        tone: 'success',
        text:
          locale === 'en'
            ? 'Private attachment uploaded securely.'
            : 'Lampiran bukti privat berhasil diunggah dengan aman.',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunggah lampiran.',
      });
    } finally {
      setUploadingEvidence(false);
    }
  };

  const runTrack = async (code: string, secret: string) => {
    setTracking(true);
    try {
      const res = await apiRequest<PublicComplaintTrackResult>(
        `/api/v1/public/complaints/track?locale=${locale}`,
        {
          method: 'POST',
          body: { ticketCode: code.trim(), accessSecret: secret.trim() },
        }
      );
      setTracked(res);
    } catch (err) {
      setTracked(null);
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Tiket tidak ditemukan.',
      });
    } finally {
      setTracking(false);
    }
  };

  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runTrack(trackCode, trackSecret);
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracked || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await apiRequest('/api/v1/public/complaints/reply', {
        method: 'POST',
        body: {
          ticketCode: trackCode.trim(),
          accessSecret: trackSecret.trim(),
          message: replyText.trim(),
        },
      });
      setReplyText('');
      await runTrack(trackCode, trackSecret);
      setToast({
        tone: 'success',
        text: locale === 'en' ? 'Follow-up message sent.' : 'Pesan tambahan berhasil dikirim.',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengirim balasan.',
      });
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <PublicShell locale={locale}>
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <section className="border-b border-slate-200 bg-[#0B1F3A] py-12 text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-blue-200">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{locale === 'en' ? 'CONFIDENTIAL SCHOOL CHANNEL' : 'SALURAN PRIVAT & TERLINDUNGI'}</span>
          </p>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            {locale === 'en' ? 'Private Complaints & Aspirations' : 'Pengaduan & Aspirasi Privat'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-slate-300">
            {locale === 'en'
              ? 'Every report receives a randomized ticket number and private access secret. Reports are never displayed publicly and are only visible to authorized school handlers.'
              : 'Setiap laporan memperoleh kode tiket acak dan kode rahasia. Pengaduan tidak pernah ditampilkan ke publik dan hanya dapat diakses petugas yang ditugaskan.'}
          </p>
        </div>
      </section>

      <section className="bg-slate-50 py-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
            <button
              type="button"
              onClick={() => setActiveTab('submit')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                activeTab === 'submit'
                  ? 'bg-[#0B1F3A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span>{locale === 'en' ? 'Submit Confidential Report' : 'Kirim Pengaduan Privat'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('track')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                activeTab === 'track'
                  ? 'bg-[#0B1F3A] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{locale === 'en' ? 'Track Ticket & Follow Up' : 'Pantau & Balas Tiket'}</span>
            </button>
          </div>

          {activeTab === 'submit' ? (
            <div className="mt-6 space-y-6">
              {receipt ? (
                <div className="rounded-xl border border-emerald-200 bg-white p-6">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
                        {locale === 'en' ? 'Confidential Ticket Created' : 'Tiket Pengaduan Berhasil Dibuat'}
                      </h2>
                      <p className="mt-1 text-xs text-slate-600">
                        {locale === 'en'
                          ? 'Store both codes safely. The access secret cannot be recovered if lost.'
                          : 'Simpan kedua kode di bawah ini dengan aman. Kode rahasia tidak dapat ditampilkan ulang.'}
                      </p>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                          <p className="text-[11px] font-semibold text-slate-500">
                            {locale === 'en' ? 'Ticket Code' : 'Kode Tiket'}
                          </p>
                          <p
                            data-testid="complaint-receipt-ticket"
                            className="mt-1 font-mono text-base font-bold text-[#0B1F3A] tabular-nums"
                          >
                            {receipt.ticketCode}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                          <p className="text-[11px] font-semibold text-slate-500">
                            {locale === 'en' ? 'Private Access Secret' : 'Kode Rahasia Akses'}
                          </p>
                          <p
                            data-testid="complaint-receipt-secret"
                            className="mt-1 font-mono text-base font-bold text-[#1D4ED8] tabular-nums"
                          >
                            {receipt.accessSecret}
                          </p>
                        </div>
                      </div>

                      <form
                        onSubmit={handleUploadEvidence}
                        className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4"
                      >
                        <p className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A]">
                          <Paperclip className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                          <span>
                            {locale === 'en'
                              ? 'Optional: Upload Private Supporting Evidence (PDF/JPG/PNG/WebP, max 5MB)'
                              : 'Opsional: Unggah Bukti Lampiran Privat (PDF/JPG/PNG/WebP, maks. 5MB)'}
                          </span>
                        </p>
                        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                            className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700"
                          />
                          <button
                            type="submit"
                            disabled={!evidenceFile || uploadingEvidence}
                            className="shrink-0 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {uploadingEvidence
                              ? locale === 'en'
                                ? 'Uploading...'
                                : 'Mengunggah...'
                              : locale === 'en'
                                ? 'Upload Evidence'
                                : 'Unggah Bukti'}
                          </button>
                        </div>
                        {uploadedEvidenceNames.length > 0 && (
                          <ul className="mt-3 space-y-1 text-xs text-emerald-800">
                            {uploadedEvidenceNames.map((name, idx) => (
                              <li key={`${name}-${idx}`} className="font-mono">
                                ✓ {name}
                              </li>
                            ))}
                          </ul>
                        )}
                      </form>

                      <div className="mt-5 flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('track');
                            void runTrack(receipt.ticketCode, receipt.accessSecret);
                          }}
                          className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          {locale === 'en' ? 'Open Ticket Status Now' : 'Pantau Status Tiket Ini'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setReceipt(null)}
                          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {locale === 'en' ? 'Submit Another Report' : 'Buat Laporan Baru'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmitComplaint}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
                >
                  <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-950">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                    <span>
                      {locale === 'en'
                        ? 'Your identity is optional. Reports and attachments are stored privately with server-enforced access control.'
                        : 'Nama dan kontak bersifat opsional (boleh anonim). Laporan serta berkas bukti disimpan privat dan tidak dapat diakses publik.'}
                    </span>
                  </div>

                  <div>
                    <label htmlFor="complaint-cat" className="block text-xs font-semibold text-slate-700">
                      {locale === 'en' ? 'Category' : 'Kategori Laporan'} *
                    </label>
                    <select
                      id="complaint-cat"
                      required
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                    >
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="complaint-subject" className="block text-xs font-semibold text-slate-700">
                      {locale === 'en' ? 'Subject' : 'Subjek / Pokok Laporan'} *
                    </label>
                    <input
                      id="complaint-subject"
                      type="text"
                      required
                      minLength={5}
                      maxLength={200}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder={
                        locale === 'en'
                          ? 'Brief summary of your report or aspiration'
                          : 'Ringkasan singkat pengaduan atau aspirasi Anda'
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="complaint-desc" className="block text-xs font-semibold text-slate-700">
                      {locale === 'en' ? 'Detailed Description' : 'Uraian Lengkap'} *
                    </label>
                    <textarea
                      id="complaint-desc"
                      required
                      minLength={15}
                      maxLength={5000}
                      rows={5}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        locale === 'en'
                          ? 'Describe the issue, timeline, or suggestion clearly (minimum 15 characters).'
                          : 'Jelaskan kronologi, lokasi, atau saran perbaikan secara jelas (minimal 15 karakter).'
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="complaint-name" className="block text-xs font-semibold text-slate-700">
                        {locale === 'en' ? 'Reporter Name (Optional)' : 'Nama Pelapor (Opsional)'}
                      </label>
                      <input
                        id="complaint-name"
                        type="text"
                        maxLength={160}
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder={locale === 'en' ? 'Leave blank for anonymous' : 'Kosongkan jika anonim'}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="complaint-contact" className="block text-xs font-semibold text-slate-700">
                        {locale === 'en' ? 'Contact Phone / Email (Optional)' : 'Kontak WA / Email (Opsional)'}
                      </label>
                      <input
                        id="complaint-contact"
                        type="text"
                        maxLength={180}
                        value={reporterContact}
                        onChange={(e) => setReporterContact(e.target.value)}
                        placeholder={locale === 'en' ? 'Optional contact for follow-up' : 'Opsional untuk konfirmasi'}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {submitting
                          ? locale === 'en'
                            ? 'Submitting...'
                            : 'Mengirim...'
                          : locale === 'en'
                            ? 'Submit Confidential Report'
                            : 'Kirim Pengaduan Privat'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              <form
                onSubmit={handleTrackSubmit}
                className="rounded-xl border border-slate-200 bg-white p-6"
              >
                <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                  {locale === 'en' ? 'Verify Ticket Credentials' : 'Verifikasi Kode Tiket Pengaduan'}
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="track-ticket" className="block text-xs font-semibold text-slate-700">
                      {locale === 'en' ? 'Ticket Code' : 'Kode Tiket'}
                    </label>
                    <input
                      id="track-ticket"
                      type="text"
                      required
                      value={trackCode}
                      onChange={(e) => setTrackCode(e.target.value)}
                      placeholder="ADU-2026-XXXXXX"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm uppercase focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="track-secret" className="block text-xs font-semibold text-slate-700">
                      {locale === 'en' ? 'Access Secret' : 'Kode Rahasia'}
                    </label>
                    <input
                      id="track-secret"
                      type="text"
                      required
                      value={trackSecret}
                      onChange={(e) => setTrackSecret(e.target.value)}
                      placeholder="XXXXXXXX"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm uppercase focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="mt-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={tracking}
                    className="rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {tracking
                      ? locale === 'en'
                        ? 'Checking...'
                        : 'Memeriksa...'
                      : locale === 'en'
                        ? 'Check Ticket Status'
                        : 'Cek Status Tiket'}
                  </button>
                </div>
              </form>

              {tracked && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <p className="font-mono text-xs font-semibold text-slate-500">
                        {tracked.ticketCode} · {tracked.categoryName}
                      </p>
                      <h3 className="mt-1 font-display text-xl font-bold text-[#0B1F3A]">
                        {tracked.subject}
                      </h3>
                    </div>
                    <span
                      data-testid="complaint-public-status"
                      className={`inline-flex rounded-md border px-3 py-1 font-mono text-xs font-semibold ${
                        STATUS_LABELS[tracked.status]?.cls || 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {tracked.status} — {STATUS_LABELS[tracked.status]?.[locale] || tracked.status}
                    </span>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      {locale === 'en' ? 'Original Report' : 'Uraian Laporan'}
                    </p>
                    <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                      {tracked.description}
                    </p>
                  </div>

                  {tracked.attachments.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {locale === 'en' ? 'Uploaded Private Evidence' : 'Lampiran Bukti Privat'}
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {tracked.attachments.map((att) => (
                          <li
                            key={att.id}
                            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700"
                          >
                            <Paperclip className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                            <span>{att.originalFilename}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="border-t border-slate-200 pt-5">
                    <h4 className="font-display text-sm font-bold text-[#0B1F3A]">
                      {locale === 'en' ? 'Communication Thread' : 'Riwayat Tanggapan'}
                    </h4>
                    {tracked.messages.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        {locale === 'en'
                          ? 'No responses posted yet. School handlers will update this thread.'
                          : 'Belum ada tanggapan resmi. Petugas sekolah akan memperbarui tiket ini.'}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {tracked.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-lg border p-3.5 text-sm ${
                              m.senderType === 'STAFF'
                                ? 'border-blue-200 bg-blue-50/70 text-slate-900'
                                : 'border-slate-200 bg-slate-50 text-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                              <span className={m.senderType === 'STAFF' ? 'text-[#1D4ED8]' : 'text-slate-600'}>
                                {m.senderType === 'STAFF'
                                  ? locale === 'en'
                                    ? 'Official School Handler'
                                    : 'Petugas Resmi Sekolah'
                                  : locale === 'en'
                                    ? 'Reporter'
                                    : 'Pelapor'}
                              </span>
                              <span className="font-mono text-slate-500 tabular-nums">
                                {new Date(m.createdAt).toLocaleString(locale === 'en' ? 'en-US' : 'id-ID')}
                              </span>
                            </div>
                            <p className="mt-1.5 whitespace-pre-line leading-relaxed">{m.message}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {tracked.status !== 'CLOSED' && (
                      <form onSubmit={handleSendReply} className="mt-4 flex flex-col gap-3 sm:flex-row">
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={
                            locale === 'en'
                              ? 'Write a follow-up clarification...'
                              : 'Tulis informasi tambahan atau balasan...'
                          }
                          className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={sendingReply}
                          className="shrink-0 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                        >
                          {sendingReply
                            ? locale === 'en'
                              ? 'Sending...'
                              : 'Mengirim...'
                            : locale === 'en'
                              ? 'Send Reply'
                              : 'Kirim Balasan'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
