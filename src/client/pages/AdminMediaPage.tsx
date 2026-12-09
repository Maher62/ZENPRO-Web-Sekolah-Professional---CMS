import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  Pencil,
  Search,
  Trash2,
  Upload,
  Globe,
  X,
} from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { apiRequest, apiUpload } from '../lib/api';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminMediaPage() {
  const { hasPermission } = useAuth();
  const canUpload = hasPermission('media.upload');
  const canDelete = hasPermission('media.delete');

  const [items, setItems] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'document'>('all');

  const [uploadVisibility, setUploadVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [uploadAltId, setUploadAltId] = useState('');
  const [uploadAltEn, setUploadAltEn] = useState('');
  const [uploading, setUploading] = useState(false);

  const [editing, setEditing] = useState<MediaAssetItem | null>(null);
  const [editFilename, setEditFilename] = useState('');
  const [editAltId, setEditAltId] = useState('');
  const [editAltEn, setEditAltEn] = useState('');
  const [editVisibility, setEditVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchMedia = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (visibilityFilter !== 'ALL') qs.set('visibility', visibilityFilter);
      if (typeFilter !== 'all') qs.set('type', typeFilter);
      const res = await apiRequest<{ items: MediaAssetItem[] }>(`/api/v1/admin/media?${qs.toString()}`);
      setItems(res.items);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat media.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchMedia();
  }, [visibilityFilter, typeFilter]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('visibility', uploadVisibility);
      if (uploadAltId.trim()) fd.append('altTextId', uploadAltId.trim());
      if (uploadAltEn.trim()) fd.append('altTextEn', uploadAltEn.trim());

      const res = await apiUpload<{ item: MediaAssetItem }>('/api/v1/admin/media/upload', fd);
      setItems((prev) => [res.item, ...prev]);
      setUploadAltId('');
      setUploadAltEn('');
      setToast({ type: 'success', message: `File "${res.item.originalFilename}" berhasil diunggah.` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Upload file ditolak.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const openEdit = (item: MediaAssetItem) => {
    setEditing(item);
    setEditFilename(item.originalFilename);
    setEditAltId(item.altTextId || '');
    setEditAltEn(item.altTextEn || '');
    setEditVisibility(item.visibility);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      const res = await apiRequest<{ item: MediaAssetItem }>(`/api/v1/admin/media/${editing.id}`, {
        method: 'PATCH',
        body: {
          originalFilename: editFilename.trim(),
          altTextId: editAltId.trim() || null,
          altTextEn: editAltEn.trim() || null,
          visibility: editVisibility,
        },
      });
      setItems((prev) => prev.map((it) => (it.id === editing.id ? res.item : it)));
      setEditing(null);
      setToast({ type: 'success', message: 'Metadata media berhasil diperbarui.' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memperbarui media.' });
    }
  };

  const handleDelete = async (item: MediaAssetItem) => {
    try {
      await apiRequest(`/api/v1/admin/media/${item.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      setToast({ type: 'success', message: `Media "${item.originalFilename}" telah dihapus.` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menghapus media.' });
    }
  };

  const handleCopyUrl = async (item: MediaAssetItem) => {
    if (!item.publicUrl) return;
    try {
      await navigator.clipboard.writeText(item.publicUrl);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      setToast({ type: 'error', message: 'Clipboard tidak tersedia.' });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Media Library</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola aset gambar dan dokumen sekolah dengan validasi tanda tangan file (magic bytes) serta pemisahan penyimpanan publik dan privat.
          </p>
        </div>
        <div className="text-right font-mono text-xs text-slate-500 tabular-nums">
          Total Aset: <span className="font-semibold text-slate-900">{items.length}</span>
        </div>
      </div>

      {/* Upload Box */}
      {canUpload && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">Unggah File Baru</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Format diizinkan: JPEG, PNG, WEBP (maks. 5 MB) · PDF, DOCX, XLSX, PPTX (maks. 10 MB). HTML, SVG, dan skrip ditolak otomatis.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]">
              <Upload className="h-4 w-4" />
              <span>{uploading ? 'Memvalidasi & Mengunggah...' : 'Pilih File untuk Diunggah'}</span>
              <input
                type="file"
                aria-label="Unggah file media"
                onChange={(e) => void handleUpload(e)}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="upload-visibility" className="block text-xs font-semibold text-slate-700">
                Visibilitas Penyimpanan
              </label>
              <select
                id="upload-visibility"
                value={uploadVisibility}
                onChange={(e) => setUploadVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="PUBLIC">PUBLIC — Dapat diakses di website publik</option>
                <option value="PRIVATE">PRIVATE — Hanya administrator terautentikasi</option>
              </select>
            </div>
            <div>
              <label htmlFor="upload-alt-id" className="block text-xs font-semibold text-slate-700">
                Alt Text (Bahasa Indonesia)
              </label>
              <input
                id="upload-alt-id"
                type="text"
                value={uploadAltId}
                onChange={(e) => setUploadAltId(e.target.value)}
                placeholder="Contoh: Ruang laboratorium komputer sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="upload-alt-en" className="block text-xs font-semibold text-slate-700">
                Alt Text (English)
              </label>
              <input
                id="upload-alt-en"
                type="text"
                value={uploadAltEn}
                onChange={(e) => setUploadAltEn(e.target.value)}
                placeholder="Example: School computer laboratory"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void fetchMedia();
            }}
            placeholder="Cari nama file atau alt text..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter tipe media"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | 'image' | 'document')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
        >
          <option value="all">Semua Tipe</option>
          <option value="image">Gambar</option>
          <option value="document">Dokumen</option>
        </select>
        <select
          aria-label="Filter visibilitas"
          value={visibilityFilter}
          onChange={(e) => setVisibilityFilter(e.target.value as 'ALL' | 'PUBLIC' | 'PRIVATE')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
        >
          <option value="ALL">Semua Visibilitas</option>
          <option value="PUBLIC">PUBLIC</option>
          <option value="PRIVATE">PRIVATE</option>
        </select>
        <button
          type="button"
          onClick={() => void fetchMedia()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Terapkan
        </button>
      </div>

      {/* Media Grid */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Memuat daftar media...
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FolderOpen className="h-10 w-10 text-slate-400" />
          <p className="mt-3 font-display text-base font-bold text-slate-900">Belum ada aset media</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Unggah foto kegiatan sekolah, gambar fasilitas, atau dokumen PDF untuk digunakan di Berita, Profil Sekolah, dan Visual Website Builder.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const isImage = item.mimeType.startsWith('image/');
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                <div className="relative flex aspect-[16/10] items-center justify-center bg-slate-100">
                  {isImage ? (
                    <img
                      src={item.publicUrl || `/api/v1/admin/media/${item.id}/download`}
                      alt={item.altTextId || item.originalFilename}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-slate-500">
                      <FileText className="h-10 w-10" />
                      <span className="font-mono text-[11px] uppercase">{item.mimeType.split('/')[1]}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                          item.visibility === 'PUBLIC' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.visibility === 'PUBLIC' ? (
                          <Globe className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        {item.visibility}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatBytes(item.sizeBytes)}
                      </span>
                    </div>

                    <p className="mt-1.5 truncate text-sm font-semibold text-slate-900" title={item.originalFilename}>
                      {item.originalFilename}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {item.altTextId || 'Belum ada alt text (ID)'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    {item.publicUrl ? (
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        {copiedId === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedId === item.id ? 'Tersalin' : 'Salin URL'}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <ImageIcon className="h-3.5 w-3.5" />
                        Akses Privat
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      {canUpload && (
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit ${item.originalFilename}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          aria-label={`Hapus ${item.originalFilename}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Metadata Media"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-base font-bold text-slate-900">Edit Metadata Media</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nama File</label>
                <input
                  type="text"
                  required
                  value={editFilename}
                  onChange={(e) => setEditFilename(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Visibilitas</label>
                <select
                  value={editVisibility}
                  onChange={(e) => setEditVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="PUBLIC">PUBLIC</option>
                  <option value="PRIVATE">PRIVATE</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Alt Text (ID)</label>
                <input
                  type="text"
                  value={editAltId}
                  onChange={(e) => setEditAltId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Alt Text (EN)</label>
                <input
                  type="text"
                  value={editAltEn}
                  onChange={(e) => setEditAltEn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
