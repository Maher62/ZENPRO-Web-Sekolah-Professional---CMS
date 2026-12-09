import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileUp, Trash2, XCircle } from 'lucide-react';
import type { AdminDownloadItem, DownloadCategoryItem } from '../../shared/phase6Types';
import { Toast } from '../components/Toast';
import { ApiClientError, apiRequest, apiUpload } from '../lib/api';

interface AdminDownloadsResponse {
  items: AdminDownloadItem[];
  categories: DownloadCategoryItem[];
}

export function AdminDownloadsPage() {
  const [items, setItems] = useState<AdminDownloadItem[]>([]);
  const [categories, setCategories] = useState<DownloadCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [categoryId, setCategoryId] = useState('');
  const [titleId, setTitleId] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descriptionId, setDescriptionId] = useState('');
  const [isApproved, setIsApproved] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminDownloadsResponse>('/api/v1/admin/downloads');
      setItems(res.items || []);
      setCategories(res.categories || []);
      if (res.categories.length > 0 && !categoryId) {
        setCategoryId(res.categories[0].id);
      }
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memuat pusat download.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('categoryId', categoryId);
      fd.append('titleId', titleId);
      if (titleEn.trim()) fd.append('titleEn', titleEn.trim());
      if (descriptionId.trim()) fd.append('descriptionId', descriptionId.trim());
      fd.append('isApproved', String(isApproved));
      fd.append('file', file);

      await apiUpload('/api/v1/admin/downloads/upload', fd);
      setTitleId('');
      setTitleEn('');
      setDescriptionId('');
      setFile(null);
      setToast({ tone: 'success', text: 'Dokumen berhasil diunggah ke Pusat Download.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengunggah dokumen.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleToggleApproval = async (doc: AdminDownloadItem) => {
    try {
      await apiRequest(`/api/v1/admin/downloads/${doc.id}`, {
        method: 'PATCH',
        body: { isApproved: !doc.isApproved },
      });
      setToast({
        tone: 'success',
        text: doc.isApproved ? 'Persetujuan publik dicabut.' : 'Dokumen disetujui untuk publik.',
      });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengubah status persetujuan.',
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/downloads/${id}`, { method: 'DELETE' });
      setToast({ tone: 'success', text: 'Dokumen dihapus dari Pusat Download.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus dokumen.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Pusat Download Dokumen Publik</h1>
        <p className="mt-1 text-sm text-slate-600">
          Hanya dokumen berstatus Disetujui (Approved) dan Aktif yang dapat diunduh masyarakat pada halaman publik.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleUpload}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5"
        >
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
            <FileUp className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>Unggah Dokumen Baru</span>
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Kategori *</label>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameId}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Judul Dokumen (ID) *</label>
            <input
              type="text"
              required
              minLength={3}
              value={titleId}
              onChange={(e) => setTitleId(e.target.value)}
              placeholder="Contoh: Brosur PPDB Tahun Ajaran Baru"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Judul (EN Opsional)</label>
            <input
              type="text"
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Keterangan Singkat</label>
            <textarea
              rows={2}
              value={descriptionId}
              onChange={(e) => setDescriptionId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Berkas (PDF / JPG / PNG / WebP, maks. 10MB) *</label>
            <input
              type="file"
              required
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isApproved}
              onChange={(e) => setIsApproved(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Langsung setujui (Approved) untuk unduhan publik</span>
          </label>

          <button
            type="submit"
            disabled={uploading || !file}
            className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {uploading ? 'Mengunggah...' : 'Unggah & Simpan Dokumen'}
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Dokumen ({items.length})</h2>
          {loading ? (
            <p className="mt-4 text-xs text-slate-500">Memuat dokumen...</p>
          ) : items.length === 0 ? (
            <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Belum ada dokumen yang diunggah.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200">
              {items.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">
                      {doc.categoryName} · {doc.isApproved ? 'APPROVED (PUBLIK)' : 'MENUNGGU PERSETUJUAN'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">{doc.titleId}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {doc.originalFilename} ({Math.max(1, Math.round(doc.sizeBytes / 1024))} KB)
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleApproval(doc)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                        doc.isApproved
                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      {doc.isApproved ? (
                        <>
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Cabut Izin</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Setujui</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(doc.id)}
                      aria-label="Hapus dokumen"
                      className="rounded-md border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
