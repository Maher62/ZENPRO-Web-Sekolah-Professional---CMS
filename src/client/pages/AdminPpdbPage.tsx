import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminPpdbApplicationDetail,
  AdminPpdbApplicationListItem,
  AdmissionPeriodItem,
  PpdbApplicationStatus,
} from '../../shared/ppdbTypes';
import { ToastBanner, type ToastMessage } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest } from '../lib/api';

type AdminPpdbTab = 'APPLICATIONS' | 'SETUP' | 'ANNOUNCEMENTS';

const ALL_STATUSES: PpdbApplicationStatus[] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'DOCUMENTS_INCOMPLETE',
  'VERIFIED',
  'ACCEPTED',
  'REJECTED',
  'WAITLISTED',
];

const STATUS_BADGE: Record<string, string> = {
  SUBMITTED: 'border-blue-200 bg-blue-50 text-blue-800',
  UNDER_REVIEW: 'border-amber-200 bg-amber-50 text-amber-800',
  DOCUMENTS_INCOMPLETE: 'border-orange-200 bg-orange-50 text-orange-800',
  VERIFIED: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  ACCEPTED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-red-200 bg-red-50 text-red-800',
  WAITLISTED: 'border-slate-300 bg-slate-100 text-slate-800',
};

export function AdminPpdbPage() {
  const { hasPermission } = useAuth();
  const canVerify = hasPermission('ppdb.verify');
  const canManage = hasPermission('ppdb.manage');

  const [activeTab, setActiveTab] = useState<AdminPpdbTab>('APPLICATIONS');
  const [periods, setPeriods] = useState<AdmissionPeriodItem[]>([]);
  const [applications, setApplications] = useState<AdminPpdbApplicationListItem[]>([]);
  const [summary, setSummary] = useState<{ total: number; byStatus: Record<string, number> }>({
    total: 0,
    byStatus: {},
  });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Filters
  const [filterPeriodId, setFilterPeriodId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Detail Modal
  const [selectedDetail, setSelectedDetail] = useState<AdminPpdbApplicationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [nextStatus, setNextStatus] = useState<PpdbApplicationStatus>('UNDER_REVIEW');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Setup forms
  const [periodForm, setPeriodForm] = useState({
    academicYear: '2026/2027',
    name: 'PPDB / SPMB Tahun Ajaran 2026/2027',
    startDate: '2026-05-01',
    endDate: '2026-07-15',
    isActive: true,
  });
  const [selectedSetupPeriodId, setSelectedSetupPeriodId] = useState('');
  const [trackForm, setTrackForm] = useState({
    code: 'REGULER',
    nameId: 'Jalur Reguler',
    nameEn: 'Regular Track',
    description: '',
    quota: '120',
  });
  const [reqForm, setReqForm] = useState({
    code: 'KK',
    labelId: 'Kartu Keluarga (Scan PDF/JPG)',
    labelEn: 'Family Card (PDF/JPG Scan)',
    isRequired: true,
  });

  // Announcement form
  const [annForm, setAnnForm] = useState({
    periodId: '',
    titleId: '',
    titleEn: '',
    bodyId: '',
    bodyEn: '',
    isPublished: true,
  });

  const loadPeriods = async () => {
    const res = await apiRequest<{ items: AdmissionPeriodItem[] }>('/api/v1/admin/ppdb/periods');
    setPeriods(res.items);
    const active = res.items.find((p) => p.isActive) || res.items[0];
    if (active) {
      setSelectedSetupPeriodId((prev) => prev || active.id);
      setAnnForm((prev) => ({ ...prev, periodId: prev.periodId || active.id }));
    }
  };

  const loadApplications = async (override?: { periodId?: string; status?: string; search?: string }) => {
    const pId = override?.periodId !== undefined ? override.periodId : filterPeriodId;
    const st = override?.status !== undefined ? override.status : filterStatus;
    const sq = override?.search !== undefined ? override.search : searchQuery;
    const params = new URLSearchParams();
    if (pId) params.set('periodId', pId);
    if (st) params.set('status', st);
    if (sq.trim()) params.set('search', sq.trim());
    const qs = params.toString();
    const res = await apiRequest<{
      items: AdminPpdbApplicationListItem[];
      summary: { total: number; byStatus: Record<string, number> };
    }>(`/api/v1/admin/ppdb/applications${qs ? `?${qs}` : ''}`);
    setApplications(res.items);
    setSummary(res.summary);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      await Promise.all([loadPeriods(), loadApplications()]);
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat data PPDB/SPMB.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Manajemen PPDB / SPMB — ZENPRO School CMS';
    void loadAll();
  }, []);

  const openApplicationDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const detail = await apiRequest<AdminPpdbApplicationDetail>(`/api/v1/admin/ppdb/applications/${id}`);
      setSelectedDetail(detail);
      setNextStatus(detail.status);
      setStatusNote('');
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal membuka detail pendaftar.',
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleVerifyDoc = async (docId: string, verificationStatus: 'APPROVED' | 'REJECTED') => {
    if (!selectedDetail || !canVerify) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/applications/${selectedDetail.id}/documents/${docId}`, {
        method: 'PATCH',
        body: {
          verificationStatus,
          reviewerNote:
            verificationStatus === 'APPROVED'
              ? 'Berkas sesuai dan telah diverifikasi panitia.'
              : 'Berkas perlu diperbaiki/diunggah ulang.',
        },
      });
      await openApplicationDetail(selectedDetail.id);
      await loadApplications();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Status berkas diperbarui menjadi ${verificationStatus}.`,
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memverifikasi berkas.',
      });
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail || !canVerify) return;
    setUpdatingStatus(true);
    try {
      await apiRequest(`/api/v1/admin/ppdb/applications/${selectedDetail.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, note: statusNote },
      });
      await openApplicationDetail(selectedDetail.id);
      await loadApplications();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Status pendaftaran diperbarui menjadi ${nextStatus}.`,
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memperbarui status.',
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    try {
      const created = await apiRequest<{ id: string }>('/api/v1/admin/ppdb/periods', {
        method: 'POST',
        body: periodForm,
      });
      setSelectedSetupPeriodId(created.id);
      setAnnForm((prev) => ({ ...prev, periodId: created.id }));
      await loadPeriods();
      setToast({ id: String(Date.now()), tone: 'success', text: 'Periode PPDB/SPMB berhasil dibuat.' });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal membuat periode.',
      });
    }
  };

  const handleActivatePeriod = async (periodId: string, isActive: boolean) => {
    if (!canManage) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/periods/${periodId}`, {
        method: 'PATCH',
        body: { isActive },
      });
      await loadPeriods();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: isActive ? 'Periode PPDB diaktifkan.' : 'Periode PPDB dinonaktifkan.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengubah status periode.',
      });
    }
  };

  const handleCreateTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedSetupPeriodId) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/periods/${selectedSetupPeriodId}/tracks`, {
        method: 'POST',
        body: {
          code: trackForm.code.toUpperCase(),
          nameId: trackForm.nameId,
          nameEn: trackForm.nameEn,
          description: trackForm.description || null,
          quota: trackForm.quota ? Number.parseInt(trackForm.quota, 10) : null,
        },
      });
      await loadPeriods();
      setToast({ id: String(Date.now()), tone: 'success', text: 'Jalur pendaftaran berhasil ditambahkan.' });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menambahkan jalur.',
      });
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!canManage) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/tracks/${trackId}`, { method: 'DELETE' });
      await loadPeriods();
      setToast({ id: String(Date.now()), tone: 'success', text: 'Jalur pendaftaran dihapus.' });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus jalur.',
      });
    }
  };

  const handleCreateRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedSetupPeriodId) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/periods/${selectedSetupPeriodId}/requirements`, {
        method: 'POST',
        body: {
          code: reqForm.code.toUpperCase(),
          labelId: reqForm.labelId,
          labelEn: reqForm.labelEn,
          isRequired: reqForm.isRequired,
        },
      });
      await loadPeriods();
      setToast({ id: String(Date.now()), tone: 'success', text: 'Persyaratan berkas ditambahkan.' });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menambahkan persyaratan.',
      });
    }
  };

  const handleDeleteRequirement = async (reqId: string) => {
    if (!canManage) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/requirements/${reqId}`, { method: 'DELETE' });
      await loadPeriods();
      setToast({ id: String(Date.now()), tone: 'success', text: 'Persyaratan berkas dihapus.' });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus persyaratan.',
      });
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !annForm.periodId) return;
    try {
      await apiRequest(`/api/v1/admin/ppdb/periods/${annForm.periodId}/announcements`, {
        method: 'POST',
        body: {
          titleId: annForm.titleId,
          titleEn: annForm.titleEn,
          bodyId: annForm.bodyId,
          bodyEn: annForm.bodyEn,
          isPublished: annForm.isPublished,
        },
      });
      setAnnForm((prev) => ({ ...prev, titleId: '', titleEn: '', bodyId: '', bodyEn: '' }));
      await loadPeriods();
      setToast({ id: String(Date.now()), tone: 'success', text: 'Pengumuman PPDB berhasil disimpan.' });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengumuman.',
      });
    }
  };

  const selectedPeriodObj = periods.find((p) => p.id === selectedSetupPeriodId) || null;
  const exportUrl = (() => {
    const params = new URLSearchParams();
    if (filterPeriodId) params.set('periodId', filterPeriodId);
    if (filterStatus) params.set('status', filterStatus);
    const qs = params.toString();
    return `/api/v1/admin/ppdb/export.csv${qs ? `?${qs}` : ''}`;
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
            Manajemen PPDB / SPMB Online
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola periode pendaftaran, jalur seleksi, persyaratan berkas privat, verifikasi pendaftar, dan ekspor CSV aman.
          </p>
        </div>

        {canManage && (
          <a
            href={exportUrl}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Ekspor CSV Aman</span>
          </a>
        )}
      </div>

      {/* Tabs */}
      <div role="tablist" aria-label="Tab Manajemen PPDB" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'APPLICATIONS'}
          onClick={() => setActiveTab('APPLICATIONS')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            activeTab === 'APPLICATIONS'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Pendaftar & Verifikasi ({summary.total})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'SETUP'}
          onClick={() => setActiveTab('SETUP')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            activeTab === 'SETUP'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Periode, Jalur & Berkas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ANNOUNCEMENTS'}
          onClick={() => setActiveTab('ANNOUNCEMENTS')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            activeTab === 'ANNOUNCEMENTS'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Pengumuman PPDB
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Memuat data PPDB/SPMB...
        </div>
      ) : (
        <>
          {/* TAB 1: APPLICATIONS & VERIFICATION */}
          {activeTab === 'APPLICATIONS' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-4">
                {[
                  { label: 'Total Pendaftar', value: summary.total },
                  { label: 'Baru Terkirim', value: summary.byStatus.SUBMITTED || 0 },
                  { label: 'Terverifikasi', value: summary.byStatus.VERIFIED || 0 },
                  { label: 'Diterima', value: summary.byStatus.ACCEPTED || 0 },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="min-w-[200px] flex-1">
                  <label className="block text-[11px] font-semibold text-slate-600">Cari Pendaftar</label>
                  <div className="relative mt-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="No. Pendaftaran / Nama / Asal Sekolah..."
                      className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">Periode</label>
                  <select
                    value={filterPeriodId}
                    onChange={(e) => setFilterPeriodId(e.target.value)}
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">Semua Periode</option>
                    {periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.academicYear} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">Status</label>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="">Semua Status</option>
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => void loadApplications()}
                  className="rounded-lg bg-[#0B1F3A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Terapkan Filter
                </button>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {applications.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    Belum ada pendaftar PPDB/SPMB yang sesuai filter saat ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="px-4 py-3 font-semibold">No. Pendaftaran</th>
                          <th className="px-4 py-3 font-semibold">Nama Pendaftar</th>
                          <th className="px-4 py-3 font-semibold">Jalur / Program</th>
                          <th className="px-4 py-3 font-semibold">Berkas</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {applications.map((app) => (
                          <tr key={app.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono font-semibold text-[#0B1F3A] tabular-nums">
                              {app.registrationNumber}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{app.applicantName}</p>
                              <p className="text-[11px] text-slate-500">{app.originSchool || '—'}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-800">{app.studyProgramCode}</p>
                              <p className="text-[11px] text-slate-500">{app.trackName}</p>
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                              {app.approvedDocumentCount}/{app.documentCount}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                                  STATUS_BADGE[app.status] || 'border-slate-200 bg-slate-50 text-slate-700'
                                }`}
                              >
                                {app.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                data-testid={`admin-ppdb-review-${app.registrationNumber}`}
                                onClick={() => void openApplicationDetail(app.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Verifikasi</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PERIODS, TRACKS & REQUIREMENTS SETUP */}
          {activeTab === 'SETUP' && (
            <div className="space-y-6">
              {canManage && (
                <form onSubmit={handleCreatePeriod} className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    Buat Periode Penerimaan Baru
                  </h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Tahun Ajaran *</label>
                      <input
                        type="text"
                        required
                        value={periodForm.academicYear}
                        onChange={(e) => setPeriodForm({ ...periodForm, academicYear: e.target.value })}
                        placeholder="2026/2027"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-1">
                      <label className="block text-xs font-semibold text-slate-700">Nama Periode *</label>
                      <input
                        type="text"
                        required
                        value={periodForm.name}
                        onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Tanggal Mulai *</label>
                      <input
                        type="date"
                        required
                        value={periodForm.startDate}
                        onChange={(e) => setPeriodForm({ ...periodForm, startDate: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Tanggal Selesai *</label>
                      <input
                        type="date"
                        required
                        value={periodForm.endDate}
                        onChange={(e) => setPeriodForm({ ...periodForm, endDate: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={periodForm.isActive}
                        onChange={(e) => setPeriodForm({ ...periodForm, isActive: e.target.checked })}
                      />
                      <span>Aktifkan langsung di portal publik</span>
                    </label>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tambah Periode</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Existing Periods List */}
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Periode PPDB</h2>
                {periods.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">Belum ada periode pendaftaran.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {periods.map((p) => (
                      <div
                        key={p.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 ${
                          selectedSetupPeriodId === p.id
                            ? 'border-[#1D4ED8] bg-blue-50/40'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div>
                          <p className="font-display text-sm font-bold text-[#0B1F3A]">
                            {p.name} ({p.academicYear})
                          </p>
                          <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                            {p.startDate} — {p.endDate} · {p.tracks.length} Jalur · {p.requirements.length} Berkas ·{' '}
                            {p.applicationCount || 0} Pendaftar
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedSetupPeriodId(p.id)}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Kelola Jalur & Berkas
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => void handleActivatePeriod(p.id, !p.isActive)}
                              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                                p.isActive
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'bg-[#0B1F3A] text-white hover:bg-slate-800'
                              }`}
                            >
                              {p.isActive ? 'Aktif (Nonaktifkan)' : 'Aktifkan'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tracks & Requirements for Selected Period */}
              {selectedPeriodObj && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Tracks */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                      Jalur Pendaftaran — {selectedPeriodObj.academicYear}
                    </h3>
                    {canManage && (
                      <form onSubmit={handleCreateTrack} className="mt-4 space-y-3 rounded-lg bg-slate-50 p-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <input
                            type="text"
                            required
                            placeholder="Kode (mis. REGULER)"
                            value={trackForm.code}
                            onChange={(e) => setTrackForm({ ...trackForm, code: e.target.value.toUpperCase() })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs uppercase"
                          />
                          <input
                            type="number"
                            min={1}
                            placeholder="Kuota (opsional)"
                            value={trackForm.quota}
                            onChange={(e) => setTrackForm({ ...trackForm, quota: e.target.value })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Nama Jalur (ID)"
                            value={trackForm.nameId}
                            onChange={(e) => setTrackForm({ ...trackForm, nameId: e.target.value })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Track Name (EN)"
                            value={trackForm.nameEn}
                            onChange={(e) => setTrackForm({ ...trackForm, nameEn: e.target.value })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          className="rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Tambah Jalur
                        </button>
                      </form>
                    )}

                    <div className="mt-4 space-y-2">
                      {selectedPeriodObj.tracks.map((tr) => (
                        <div
                          key={tr.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-[#1D4ED8]">{tr.code}</span>{' '}
                            <span className="font-semibold text-slate-900">{tr.nameId}</span>
                            {tr.quota && (
                              <span className="ml-2 font-mono text-slate-500">Kuota: {tr.quota}</span>
                            )}
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteTrack(tr.id)}
                              aria-label={`Hapus jalur ${tr.code}`}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Requirements */}
                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                      Persyaratan Berkas — {selectedPeriodObj.academicYear}
                    </h3>
                    {canManage && (
                      <form onSubmit={handleCreateRequirement} className="mt-4 space-y-3 rounded-lg bg-slate-50 p-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <input
                            type="text"
                            required
                            placeholder="Kode Berkas (mis. KK)"
                            value={reqForm.code}
                            onChange={(e) => setReqForm({ ...reqForm, code: e.target.value.toUpperCase() })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs uppercase"
                          />
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                            <input
                              type="checkbox"
                              checked={reqForm.isRequired}
                              onChange={(e) => setReqForm({ ...reqForm, isRequired: e.target.checked })}
                            />
                            <span>Wajib Diunggah</span>
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Label Berkas (ID)"
                            value={reqForm.labelId}
                            onChange={(e) => setReqForm({ ...reqForm, labelId: e.target.value })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Document Label (EN)"
                            value={reqForm.labelEn}
                            onChange={(e) => setReqForm({ ...reqForm, labelEn: e.target.value })}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          className="rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Tambah Persyaratan
                        </button>
                      </form>
                    )}

                    <div className="mt-4 space-y-2">
                      {selectedPeriodObj.requirements.map((req) => (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-[#1D4ED8]">{req.code}</span>{' '}
                            <span className="font-semibold text-slate-900">{req.labelId}</span>
                            <span className="ml-2 text-[11px] text-slate-500">
                              ({req.isRequired ? 'Wajib' : 'Opsional'})
                            </span>
                          </div>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRequirement(req.id)}
                              aria-label={`Hapus berkas ${req.code}`}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ANNOUNCEMENTS */}
          {activeTab === 'ANNOUNCEMENTS' && (
            <div className="space-y-6">
              {canManage && periods.length > 0 && (
                <form onSubmit={handleCreateAnnouncement} className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    Terbitkan Pengumuman PPDB / SPMB
                  </h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700">Periode *</label>
                      <select
                        required
                        value={annForm.periodId}
                        onChange={(e) => setAnnForm({ ...annForm, periodId: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        {periods.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.academicYear} — {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Judul Pengumuman (ID) *</label>
                      <input
                        type="text"
                        required
                        value={annForm.titleId}
                        onChange={(e) => setAnnForm({ ...annForm, titleId: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Title (EN, Opsional)</label>
                      <input
                        type="text"
                        value={annForm.titleEn}
                        onChange={(e) => setAnnForm({ ...annForm, titleEn: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Isi Pengumuman (ID) *</label>
                      <textarea
                        rows={3}
                        required
                        value={annForm.bodyId}
                        onChange={(e) => setAnnForm({ ...annForm, bodyId: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Body (EN, Opsional)</label>
                      <textarea
                        rows={3}
                        value={annForm.bodyEn}
                        onChange={(e) => setAnnForm({ ...annForm, bodyEn: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={annForm.isPublished}
                        onChange={(e) => setAnnForm({ ...annForm, isPublished: e.target.checked })}
                      />
                      <span>Langsung publikasikan ke halaman PPDB</span>
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                    >
                      Simpan Pengumuman
                    </button>
                  </div>
                </form>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Pengumuman</h3>
                <div className="mt-4 space-y-3">
                  {periods.flatMap((p) =>
                    p.announcements.map((a) => (
                      <div key={a.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-display text-sm font-bold text-[#0B1F3A]">{a.titleId}</p>
                          <span className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                            {p.academicYear} · {a.isPublished ? 'TERBIT' : 'DRAFT'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">{a.bodyId}</p>
                      </div>
                    ))
                  )}
                  {periods.every((p) => p.announcements.length === 0) && (
                    <p className="text-xs text-slate-500">Belum ada pengumuman PPDB.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* APPLICATION VERIFICATION MODAL */}
      {(detailLoading || selectedDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Detail & Verifikasi Pendaftar PPDB"
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            {detailLoading || !selectedDetail ? (
              <p className="py-12 text-center text-sm text-slate-500">Memuat detail pendaftar...</p>
            ) : (
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                      {selectedDetail.registrationNumber} · {selectedDetail.period.academicYear}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#0B1F3A]">
                      {selectedDetail.applicant.fullName}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {selectedDetail.track.nameId} · {selectedDetail.studyProgram.nameId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDetail(null)}
                    aria-label="Tutup modal verifikasi"
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Applicant Info */}
                <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-slate-500">NIK (Tersamar):</span>{' '}
                    <span className="font-mono font-semibold text-slate-900">{selectedDetail.applicant.nikMasked}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">NISN:</span>{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {selectedDetail.applicant.nisn || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">TTL / L-P:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {selectedDetail.applicant.birthPlace}, {selectedDetail.applicant.birthDate} ({selectedDetail.applicant.gender})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Asal Sekolah:</span>{' '}
                    <span className="font-medium text-slate-900">{selectedDetail.applicant.originSchool || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Telepon:</span>{' '}
                    <span className="font-mono font-medium text-slate-900">{selectedDetail.applicant.phone || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Orang Tua/Wali:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {selectedDetail.guardian
                        ? `${selectedDetail.guardian.fullName} (${selectedDetail.guardian.relationType}) · ${selectedDetail.guardian.phone || ''}`
                        : '—'}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Alamat:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {selectedDetail.address
                        ? [
                            selectedDetail.address.street,
                            selectedDetail.address.city,
                            selectedDetail.address.province,
                          ]
                            .filter(Boolean)
                            .join(', ')
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* Private Documents */}
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                    Berkas Privat Pendaftar ({selectedDetail.documents.length})
                  </h3>
                  {selectedDetail.documents.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">Belum ada berkas yang diunggah pendaftar.</p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {selectedDetail.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-xs"
                        >
                          <div>
                            <p className="font-mono font-bold text-[#0B1F3A]">
                              {doc.requirementCode} · {doc.originalName}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {doc.mimeType} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB · Status:{' '}
                              <strong className="text-slate-800">{doc.verificationStatus}</strong>
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={`/api/v1/admin/ppdb/applications/${selectedDetail.id}/documents/${doc.id}/download`}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Download className="h-3 w-3" />
                              <span>Unduh Privat</span>
                            </a>
                            {canVerify && (
                              <>
                                <button
                                  type="button"
                                  data-testid={`admin-doc-approve-${doc.requirementCode.toLowerCase()}`}
                                  onClick={() => void handleVerifyDoc(doc.id, 'APPROVED')}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Setujui</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleVerifyDoc(doc.id, 'REJECTED')}
                                  className="inline-flex items-center gap-1 rounded bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
                                >
                                  <XCircle className="h-3 w-3" />
                                  <span>Tolak</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Update Status Form */}
                {canVerify && (
                  <form onSubmit={handleUpdateStatus} className="rounded-lg border border-blue-200 bg-blue-50/40 p-4">
                    <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                      Perbarui Status Seleksi Pendaftar
                    </h3>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="admin-next-status" className="block text-[11px] font-semibold text-slate-700">
                          Status Baru
                        </label>
                        <select
                          id="admin-next-status"
                          value={nextStatus}
                          onChange={(e) => setNextStatus(e.target.value as PpdbApplicationStatus)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="admin-status-note" className="block text-[11px] font-semibold text-slate-700">
                          Catatan Resmi Panitia (Ditampilkan di Cek Status)
                        </label>
                        <input
                          id="admin-status-note"
                          type="text"
                          value={statusNote}
                          onChange={(e) => setStatusNote(e.target.value)}
                          placeholder="Mis. Selamat, Anda dinyatakan diterima..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="submit"
                        disabled={updatingStatus}
                        data-testid="admin-ppdb-save-status"
                        className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                      >
                        {updatingStatus ? 'Menyimpan...' : 'Simpan Perubahan Status'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Status History */}
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1F3A]">Riwayat Status</h3>
                  <div className="mt-2 space-y-2">
                    {selectedDetail.statusHistory.map((h) => (
                      <div key={h.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#0B1F3A]">
                            {h.fromStatus ? `${h.fromStatus} → ` : ''}
                            {h.toStatus}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {new Date(h.createdAt).toLocaleString('id-ID')}
                          </span>
                        </div>
                        {h.note && <p className="mt-1 text-slate-700">{h.note}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
