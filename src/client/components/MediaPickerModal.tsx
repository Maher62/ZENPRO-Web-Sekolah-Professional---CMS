import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Search, Upload, X } from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import { apiRequest, apiUpload } from '../lib/api';

interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAssetItem) => void;
  title?: string;
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  title = 'Pilih Gambar dari Media Library',
}: MediaPickerModalProps) {
  const [items, setItems] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadItems = async (q = '') => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ visibility: 'PUBLIC', type: 'image' });
      if (q.trim()) qs.set('search', q.trim());
      const res = await apiRequest<{ items: MediaAssetItem[] }>(`/api/v1/admin/media?${qs.toString()}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Media Library.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadItems(search);
    }
  }, [open]);

  if (!open) return null;

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('visibility', 'PUBLIC');
      const res = await apiUpload<{ item: MediaAssetItem }>('/api/v1/admin/media/upload', fd);
      setItems((prev) => [res.item, ...prev]);
      onSelect(res.item);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload gagal.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-base font-bold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal media"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadItems(search);
              }}
              placeholder="Cari nama file atau alt text..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadItems(search)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cari
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]">
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Mengunggah...' : 'Unggah Gambar'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleQuickUpload(e)}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}
          {loading ? (
            <p className="py-10 text-center text-xs text-slate-500">Memuat aset gambar publik...</p>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 py-12 text-center">
              <ImageIcon className="h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-800">Belum ada gambar publik</p>
              <p className="mt-1 text-xs text-slate-500">
                Unggah gambar JPEG, PNG, atau WEBP menggunakan tombol di atas.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {items.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    onSelect(asset);
                    onClose();
                  }}
                  className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left transition-colors hover:border-[#1D4ED8] focus:border-[#1D4ED8] focus:outline-none"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    {asset.publicUrl && (
                      <img
                        src={asset.publicUrl}
                        alt={asset.altTextId || asset.originalFilename}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-semibold text-slate-900">{asset.originalFilename}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {(asset.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
