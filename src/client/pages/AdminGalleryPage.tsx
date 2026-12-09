import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Film, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import type { AdminGalleryAlbum } from '../../shared/phase6Types';
import { Toast } from '../components/Toast';
import { ApiClientError, apiRequest } from '../lib/api';

interface PublicMediaSummary {
  id: string;
  originalFilename: string;
  mimeType: string;
  visibility: string;
  publicUrl: string | null;
}

export function AdminGalleryPage() {
  const [albums, setAlbums] = useState<AdminGalleryAlbum[]>([]);
  const [publicImages, setPublicImages] = useState<PublicMediaSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Create album state
  const [galleryType, setGalleryType] = useState<'PHOTO' | 'VIDEO'>('PHOTO');
  const [titleId, setTitleId] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [category, setCategory] = useState('');
  const [descriptionId, setDescriptionId] = useState('');
  const [isVisible, setIsVisible] = useState(true);
  const [savingAlbum, setSavingAlbum] = useState(false);

  // Per-album quick item addition state
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('');
  const [itemMediaId, setItemMediaId] = useState('');
  const [itemYoutubeUrl, setItemYoutubeUrl] = useState('');
  const [itemCaptionId, setItemCaptionId] = useState('');
  const [addingItem, setAddingItem] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [galRes, medRes] = await Promise.all([
        apiRequest<{ items: AdminGalleryAlbum[] }>('/api/v1/admin/gallery'),
        apiRequest<{ items: PublicMediaSummary[] }>('/api/v1/admin/media').catch(() => ({ items: [] })),
      ]);
      setAlbums(galRes.items || []);
      const imgs = (medRes.items || []).filter(
        (m) => m.visibility === 'PUBLIC' && m.mimeType.startsWith('image/')
      );
      setPublicImages(imgs);
      if (galRes.items.length > 0 && !selectedAlbumId) {
        setSelectedAlbumId(galRes.items[0].id);
      }
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memuat galeri.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAlbum(true);
    try {
      const created = await apiRequest<{ id: string }>('/api/v1/admin/gallery', {
        method: 'POST',
        body: {
          galleryType,
          titleId,
          titleEn,
          category: category.trim() || null,
          descriptionId: descriptionId.trim() || null,
          isVisible,
        },
      });
      setTitleId('');
      setTitleEn('');
      setCategory('');
      setDescriptionId('');
      setSelectedAlbumId(created.id);
      setToast({ tone: 'success', text: 'Album galeri berhasil dibuat.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal membuat album.',
      });
    } finally {
      setSavingAlbum(false);
    }
  };

  const handleToggleVisibility = async (album: AdminGalleryAlbum) => {
    try {
      await apiRequest(`/api/v1/admin/gallery/${album.id}`, {
        method: 'PATCH',
        body: { isVisible: !album.isVisible },
      });
      setToast({
        tone: 'success',
        text: album.isVisible ? 'Album disembunyikan dari publik.' : 'Album dipublikasikan ke website.',
      });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memperbarui visibilitas album.',
      });
    }
  };

  const handleDeleteAlbum = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/gallery/${id}`, { method: 'DELETE' });
      setToast({ tone: 'success', text: 'Album dihapus.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus album.',
      });
    }
  };

  const activeAlbum = albums.find((a) => a.id === selectedAlbumId) || null;

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAlbum) return;
    setAddingItem(true);
    try {
      await apiRequest(`/api/v1/admin/gallery/${activeAlbum.id}/items`, {
        method: 'POST',
        body:
          activeAlbum.galleryType === 'VIDEO'
            ? { youtubeUrl: itemYoutubeUrl.trim(), captionId: itemCaptionId.trim() || null }
            : { mediaId: itemMediaId, captionId: itemCaptionId.trim() || null },
      });
      setItemYoutubeUrl('');
      setItemCaptionId('');
      setToast({ tone: 'success', text: 'Item berhasil ditambahkan ke album.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menambahkan item galeri.',
      });
    } finally {
      setAddingItem(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    try {
      await apiRequest(`/api/v1/admin/gallery/items/${itemId}`, { method: 'DELETE' });
      setToast({ tone: 'success', text: 'Item dihapus dari album.' });
      await loadData();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus item.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Galeri Foto & Video Sekolah</h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola album foto dari Media Library publik dan video resmi menggunakan tautan YouTube tervalidasi.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreateAlbum}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5"
        >
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
            <Plus className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>Buat Album Baru</span>
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Tipe Galeri *</label>
            <select
              value={galleryType}
              onChange={(e) => setGalleryType(e.target.value as 'PHOTO' | 'VIDEO')}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="PHOTO">Galeri Foto (Media Library Publik)</option>
              <option value="VIDEO">Galeri Video (Embed YouTube Resmi)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Judul Album (ID) *</label>
            <input
              type="text"
              required
              minLength={3}
              value={titleId}
              onChange={(e) => setTitleId(e.target.value)}
              placeholder="Contoh: Dokumentasi Praktik Kejuruan"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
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
              <label className="block text-xs font-semibold text-slate-700">Kategori</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Kegiatan / Profil"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Deskripsi Singkat</label>
            <textarea
              rows={2}
              value={descriptionId}
              onChange={(e) => setDescriptionId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isVisible}
              onChange={(e) => setIsVisible(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Langsung tampilkan di halaman publik /galeri</span>
          </label>

          <button
            type="submit"
            disabled={savingAlbum}
            className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {savingAlbum ? 'Menyimpan...' : 'Buat Album'}
          </button>
        </form>

        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Album ({albums.length})</h2>
            {loading ? (
              <p className="mt-4 text-xs text-slate-500">Memuat galeri...</p>
            ) : albums.length === 0 ? (
              <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Belum ada album galeri. Buat album pertama di sebelah kiri.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-200">
                {albums.map((alb) => (
                  <div
                    key={alb.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3 ${
                      alb.id === selectedAlbumId ? 'bg-blue-50/50 -mx-3 px-3 rounded-lg' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAlbumId(alb.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#1D4ED8]">
                        {alb.galleryType === 'VIDEO' ? (
                          <Film className="h-3.5 w-3.5" />
                        ) : (
                          <ImageIcon className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {alb.galleryType} · {alb.isVisible ? 'PUBLIK' : 'TERSEMBUNYI'} · {alb.items.length} item
                        </span>
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">{alb.titleId}</p>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleVisibility(alb)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {alb.isVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{alb.isVisible ? 'Sembunyikan' : 'Tampilkan'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAlbum(alb.id)}
                        aria-label="Hapus album"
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

          {activeAlbum && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-display text-base font-bold text-[#0B1F3A]">
                Kelola Item: {activeAlbum.titleId} ({activeAlbum.galleryType})
              </h3>
              <form onSubmit={handleAddItem} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                {activeAlbum.galleryType === 'VIDEO' ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Tautan YouTube Resmi *
                    </label>
                    <input
                      type="url"
                      required
                      value={itemYoutubeUrl}
                      onChange={(e) => setItemYoutubeUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Pilih Foto Publik dari Media Library *
                    </label>
                    <select
                      required
                      value={itemMediaId}
                      onChange={(e) => setItemMediaId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">— Pilih gambar publik —</option>
                      {publicImages.map((img) => (
                        <option key={img.id} value={img.id}>
                          {img.originalFilename}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Keterangan / Caption</label>
                  <input
                    type="text"
                    value={itemCaptionId}
                    onChange={(e) => setItemCaptionId(e.target.value)}
                    placeholder="Keterangan singkat foto/video..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={addingItem}
                  className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {addingItem ? 'Menambahkan...' : 'Tambahkan Item ke Album'}
                </button>
              </form>

              {activeAlbum.items.length > 0 && (
                <div className="mt-4 divide-y divide-slate-100">
                  {activeAlbum.items.map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">
                          {it.captionId || it.youtubeUrl || it.mediaId}
                        </p>
                        {it.youtubeVideoId && (
                          <p className="font-mono text-[11px] text-[#1D4ED8]">
                            YouTube ID: {it.youtubeVideoId}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteItem(it.id)}
                        className="rounded border border-rose-200 px-2 py-1 text-rose-700 hover:bg-rose-50"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
