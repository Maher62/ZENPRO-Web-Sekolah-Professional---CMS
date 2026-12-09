import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExternalAppIconKey,
  ExternalAppItem,
  ExternalAppPlacement,
} from '../../shared/phase101Types';
import { EXTERNAL_APP_ICON_OPTIONS, ExternalAppIcon } from '../components/ExternalAppIcon';
import { ApiClientError, apiRequest } from '../lib/api';

const PLACEMENT_OPTIONS: Array<{ value: ExternalAppPlacement; label: string; hint: string }> = [
  { value: 'HOMEPAGE', label: 'Section Beranda (Homepage)', hint: 'Tampil sebagai kartu unggulan di halaman Beranda.' },
  { value: 'DROPDOWN', label: 'Dropdown Aplikasi di Header', hint: 'Tampil dalam menu dropdown "Aplikasi" pada navigasi atas.' },
  { value: 'HEADER', label: 'Tombol CTA di Header', hint: 'Tampil sebagai tombol akses cepat tunggal di header desktop.' },
  { value: 'SECTION', label: 'Section Layanan Digital', hint: 'Tampil bersama daftar aplikasi unggulan di Beranda.' },
  { value: 'FOOTER', label: 'Tautan Footer', hint: 'Tampil pada kolom tautan resmi di bagian Footer.' },
];

const COLOR_PRESETS = ['#1D4ED8', '#0B1F3A', '#0284C7', '#0F766E', '#4338CA', '#B45309'];

interface AppFormState {
  id: string | null;
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  appUrl: string;
  iconKey: ExternalAppIconKey;
  buttonColor: string;
  placement: ExternalAppPlacement;
  isActive: boolean;
  openInNewTab: boolean;
}

const EMPTY_APP_FORM: AppFormState = {
  id: null,
  nameId: '',
  nameEn: '',
  descriptionId: '',
  descriptionEn: '',
  appUrl: 'https://',
  iconKey: 'laptop',
  buttonColor: '#1D4ED8',
  placement: 'HOMEPAGE',
  isActive: true,
  openInNewTab: true,
};

export function AdminExternalAppsPage() {
  const [apps, setApps] = useState<ExternalAppItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<AppFormState>(EMPTY_APP_FORM);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadApps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ items: ExternalAppItem[] }>('/api/v1/admin/external-apps');
      setApps(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal memuat daftar aplikasi eksternal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApps();
  }, [loadApps]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const payload = {
        nameId: form.nameId,
        nameEn: form.nameEn,
        descriptionId: form.descriptionId,
        descriptionEn: form.descriptionEn,
        appUrl: form.appUrl.trim(),
        iconKey: form.iconKey,
        buttonColor: form.buttonColor,
        placement: form.placement,
        isActive: form.isActive,
        openInNewTab: form.openInNewTab,
        sortOrder: form.id ? undefined : apps.length + 1,
      };

      if (form.id) {
        await apiRequest(`/api/v1/admin/external-apps/${form.id}`, {
          method: 'PATCH',
          body: payload,
        });
        setSuccess('Konfigurasi aplikasi eksternal berhasil diperbarui.');
      } else {
        await apiRequest('/api/v1/admin/external-apps', {
          method: 'POST',
          body: payload,
        });
        setSuccess('Aplikasi eksternal baru berhasil ditambahkan.');
      }
      setForm(EMPTY_APP_FORM);
      await loadApps();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan aplikasi eksternal.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (app: ExternalAppItem) => {
    setForm({
      id: app.id,
      nameId: app.nameId,
      nameEn: app.nameEn,
      descriptionId: app.descriptionId,
      descriptionEn: app.descriptionEn,
      appUrl: app.appUrl,
      iconKey: app.iconKey,
      buttonColor: app.buttonColor,
      placement: app.placement,
      isActive: app.isActive,
      openInNewTab: app.openInNewTab,
    });
    setError(null);
    setSuccess(null);
  };

  const handleToggle = async (app: ExternalAppItem) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/external-apps/${app.id}`, {
        method: 'PATCH',
        body: { isActive: !app.isActive },
      });
      await loadApps();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal mengubah status aplikasi.');
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= apps.length) return;
    const next = [...apps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setApps(next);
    try {
      await apiRequest('/api/v1/admin/external-apps/reorder', {
        method: 'POST',
        body: { orderedIds: next.map((a) => a.id) },
      });
      await loadApps();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal mengubah urutan aplikasi.');
    }
  };

  const handleDelete = async (app: ExternalAppItem) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/external-apps/${app.id}`, { method: 'DELETE' });
      if (form.id === app.id) setForm(EMPTY_APP_FORM);
      setSuccess(`Aplikasi "${app.nameId}" berhasil dihapus.`);
      await loadApps();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal menghapus aplikasi.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Integrasi Aplikasi Eksternal</h1>
        <p className="mt-1 text-sm text-slate-600">
          Hubungkan website sekolah dengan portal akademik, E-Learning, CBT, E-Rapor, SIAKAD, perpustakaan digital,
          atau LMS resmi sekolah. Seluruh URL wajib menggunakan protokol <span className="font-mono font-semibold">HTTPS</span> yang aman.
          Apabila belum ada aplikasi yang dikonfigurasi, bagian aplikasi pada website publik otomatis disembunyikan.
        </p>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div role="status" className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">
            {form.id ? 'Edit Aplikasi Eksternal' : 'Tambah Tautan Aplikasi Eksternal'}
          </h2>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(EMPTY_APP_FORM)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              <span>Batal Edit</span>
            </button>
          )}
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nama Aplikasi (ID) *</label>
            <input
              type="text"
              required
              minLength={2}
              value={form.nameId}
              onChange={(e) => setForm((p) => ({ ...p, nameId: e.target.value }))}
              placeholder="Contoh: E-Learning Sekolah / CBT Ujian"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Application Name (EN)</label>
            <input
              type="text"
              value={form.nameEn}
              onChange={(e) => setForm((p) => ({ ...p, nameEn: e.target.value }))}
              placeholder="Example: School E-Learning / Online CBT"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">URL Aplikasi (Wajib HTTPS) *</label>
            <input
              type="url"
              required
              value={form.appUrl}
              onChange={(e) => setForm((p) => ({ ...p, appUrl: e.target.value }))}
              placeholder="https://lms.sekolah.sch.id"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Deskripsi Singkat (ID)</label>
            <input
              type="text"
              value={form.descriptionId}
              onChange={(e) => setForm((p) => ({ ...p, descriptionId: e.target.value }))}
              placeholder="Akses materi pelajaran, tugas, dan ujian daring."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Short Description (EN)</label>
            <input
              type="text"
              value={form.descriptionEn}
              onChange={(e) => setForm((p) => ({ ...p, descriptionEn: e.target.value }))}
              placeholder="Access course materials, assignments, and online exams."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Lokasi Tampilan</label>
            <select
              value={form.placement}
              onChange={(e) => setForm((p) => ({ ...p, placement: e.target.value as ExternalAppPlacement }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {PLACEMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {PLACEMENT_OPTIONS.find((o) => o.value === form.placement)?.hint}
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Ikon Aplikasi</label>
            <select
              value={form.iconKey}
              onChange={(e) => setForm((p) => ({ ...p, iconKey: e.target.value as ExternalAppIconKey }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {EXTERNAL_APP_ICON_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">Warna Aksen Kartu / Tombol</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
              <input
                type="color"
                value={form.buttonColor}
                onChange={(e) => setForm((p) => ({ ...p, buttonColor: e.target.value }))}
                className="h-9 w-12 cursor-pointer rounded border border-slate-300 p-0.5"
              />
              <input
                type="text"
                value={form.buttonColor}
                onChange={(e) => setForm((p) => ({ ...p, buttonColor: e.target.value }))}
                className="w-28 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
              />
              <div className="flex items-center gap-1.5">
                {COLOR_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, buttonColor: hex }))}
                    aria-label={`Pilih warna ${hex}`}
                    className="h-6 w-6 rounded-md border border-slate-200"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4 sm:col-span-2">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.openInNewTab}
                  onChange={(e) => setForm((p) => ({ ...p, openInNewTab: e.target.checked }))}
                />
                <span>Buka di tab baru (aman: noopener noreferrer)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Aktifkan di website publik</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              <span>{saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Tambahkan Aplikasi'}</span>
            </button>
          </div>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Aplikasi Terhubung</h2>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Memuat aplikasi eksternal...</div>
        ) : apps.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada aplikasi eksternal yang dikonfigurasi. Tambahkan tautan seperti E-Learning, CBT, E-Rapor, atau Portal Siswa di atas.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {apps.map((app, idx) => (
              <div key={app.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: app.buttonColor }}
                  >
                    <ExternalAppIcon iconKey={app.iconKey} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-sm font-bold text-[#0B1F3A]">{app.nameId}</p>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {app.placement}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          app.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {app.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    {app.descriptionId && <p className="mt-0.5 text-xs text-slate-600">{app.descriptionId}</p>}
                    <a
                      href={app.appUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-[#1D4ED8] hover:underline"
                    >
                      <span>{app.appUrl}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, -1)}
                    disabled={idx === 0}
                    title="Naikkan urutan"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, 1)}
                    disabled={idx === apps.length - 1}
                    title="Turunkan urutan"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggle(app)}
                    title={app.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    {app.isActive ? <Eye className="h-3.5 w-3.5 text-emerald-600" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(app)}
                    title="Edit aplikasi"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(app)}
                    title="Hapus aplikasi"
                    className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
