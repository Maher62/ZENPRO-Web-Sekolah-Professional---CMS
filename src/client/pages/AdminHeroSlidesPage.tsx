import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import {
  resolveHeroObjectPosition,
  type HeroFocalPoint,
  type HeroSlideItem,
} from '../../shared/phase101Types';
import { ApiClientError, apiRequest, apiUpload } from '../lib/api';

const FOCAL_POINT_OPTIONS: Array<{ value: HeroFocalPoint; label: string; hint: string }> = [
  { value: 'center', label: 'Center', hint: 'Tengah (Default)' },
  { value: 'left', label: 'Center Left', hint: 'Fokus Sisi Kiri' },
  { value: 'right', label: 'Center Right', hint: 'Fokus Sisi Kanan' },
  { value: 'top', label: 'Top Center', hint: 'Fokus Bagian Atas' },
  { value: 'bottom', label: 'Bottom Center', hint: 'Fokus Bagian Bawah' },
];

const FOCAL_POINT_LABELS: Record<HeroFocalPoint, string> = {
  center: 'Center',
  left: 'Center Left',
  right: 'Center Right',
  top: 'Top Center',
  bottom: 'Bottom Center',
};

interface SlideFormState {
  id: string | null;
  mediaId: string | null;
  imageUrl: string | null;
  titleId: string;
  titleEn: string;
  descriptionId: string;
  descriptionEn: string;
  ctaLabelId: string;
  ctaLabelEn: string;
  ctaUrl: string;
  focalPoint: HeroFocalPoint;
  isActive: boolean;
}

const EMPTY_FORM: SlideFormState = {
  id: null,
  mediaId: null,
  imageUrl: null,
  titleId: '',
  titleEn: '',
  descriptionId: '',
  descriptionEn: '',
  ctaLabelId: '',
  ctaLabelEn: '',
  ctaUrl: '',
  focalPoint: 'center',
  isActive: true,
};

export function AdminHeroSlidesPage() {
  const [slides, setSlides] = useState<HeroSlideItem[]>([]);
  const [mediaImages, setMediaImages] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [form, setForm] = useState<SlideFormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [slidesRes, mediaRes] = await Promise.all([
        apiRequest<{ items: HeroSlideItem[] }>('/api/v1/admin/hero-slides'),
        apiRequest<{ items: MediaAssetItem[] }>('/api/v1/admin/media?visibility=PUBLIC&type=image'),
      ]);
      setSlides(slidesRes.items);
      setMediaImages(mediaRes.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal memuat data Hero Carousel.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('visibility', 'PUBLIC');
      fd.append('altTextId', form.titleId || 'Banner Hero Sekolah');
      fd.append('altTextEn', form.titleEn || 'School Hero Banner');
      const uploaded = await apiUpload<{ item: MediaAssetItem }>('/api/v1/admin/media/upload', fd);
      setMediaImages((prev) => [uploaded.item, ...prev]);
      setForm((prev) => ({
        ...prev,
        mediaId: uploaded.item.id,
        imageUrl: uploaded.item.publicUrl,
      }));
      setSuccess('Gambar banner berhasil diunggah ke Media Library dan dipilih untuk slide ini.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal mengunggah gambar slide.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        mediaId: form.mediaId,
        titleId: form.titleId,
        titleEn: form.titleEn,
        descriptionId: form.descriptionId,
        descriptionEn: form.descriptionEn,
        ctaLabelId: form.ctaLabelId || null,
        ctaLabelEn: form.ctaLabelEn || null,
        ctaUrl: form.ctaUrl || null,
        focalPoint: form.focalPoint,
        isActive: form.isActive,
        sortOrder: form.id ? undefined : slides.length + 1,
      };
      if (form.id) {
        await apiRequest(`/api/v1/admin/hero-slides/${form.id}`, {
          method: 'PATCH',
          body: payload,
        });
        setSuccess('Slide Hero Carousel berhasil diperbarui.');
      } else {
        await apiRequest('/api/v1/admin/hero-slides', {
          method: 'POST',
          body: payload,
        });
        setSuccess('Slide Hero Carousel baru berhasil ditambahkan.');
      }
      setForm(EMPTY_FORM);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan slide Hero Carousel.');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (slide: HeroSlideItem) => {
    setForm({
      id: slide.id,
      mediaId: slide.mediaId,
      imageUrl: slide.imageUrl,
      titleId: slide.titleId,
      titleEn: slide.titleEn,
      descriptionId: slide.descriptionId,
      descriptionEn: slide.descriptionEn,
      ctaLabelId: slide.ctaLabelId || '',
      ctaLabelEn: slide.ctaLabelEn || '',
      ctaUrl: slide.ctaUrl || '',
      focalPoint: slide.focalPoint || 'center',
      isActive: slide.isActive,
    });
    setError(null);
    setSuccess(null);
  };

  const handleToggleActive = async (slide: HeroSlideItem) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/hero-slides/${slide.id}`, {
        method: 'PATCH',
        body: { isActive: !slide.isActive },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal mengubah status slide.');
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setSlides(next);
    try {
      await apiRequest('/api/v1/admin/hero-slides/reorder', {
        method: 'POST',
        body: { orderedIds: next.map((s) => s.id) },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal mengubah urutan slide.');
    }
  };

  const handleDelete = async (slide: HeroSlideItem) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/hero-slides/${slide.id}`, { method: 'DELETE' });
      if (form.id === slide.id) setForm(EMPTY_FORM);
      setSuccess(`Slide "${slide.titleId}" berhasil dihapus.`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal menghapus slide.');
    }
  };

  const activeCount = slides.filter((s) => s.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Hero Carousel / Sliding Banner</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola banner geser utama pada halaman beranda. Rekomendasi: 5–7 slide aktif dengan rasio 16:9.
            Saat slide aktif tersedia, Hero Carousel otomatis menjadi hero utama beranda tanpa duplikasi.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700">
          Slide Aktif: <span className="font-mono font-bold text-[#1D4ED8]">{activeCount}</span> / {slides.length}
        </div>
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

      {/* Create / Edit Slide Form */}
      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">
            {form.id ? 'Edit Slide Hero Carousel' : 'Tambah Slide Baru'}
          </h2>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(EMPTY_FORM)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              <span>Batal Edit</span>
            </button>
          )}
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          {/* Visual Preview & Media Controls */}
          <div className="space-y-3 lg:col-span-5">
            <div className="relative aspect-[21/9] w-full overflow-hidden rounded-xl border border-slate-200 bg-[#0B1F3A] text-white">
              {form.imageUrl ? (
                <img
                  src={form.imageUrl}
                  alt="Preview wide-angle slide"
                  className="h-full w-full object-cover transition-all duration-300"
                  style={{ objectPosition: resolveHeroObjectPosition(form.focalPoint) }}
                />
              ) : (
                <div className="bg-school-gradient h-full w-full" />
              )}
              <div
                className="absolute inset-0 flex flex-col justify-end p-4"
                style={{
                  background: form.imageUrl
                    ? 'linear-gradient(95deg, rgba(11,31,58,0.78) 0%, rgba(11,31,58,0.40) 46%, rgba(11,31,58,0.08) 80%), linear-gradient(180deg, rgba(11,31,58,0.04) 0%, rgba(11,31,58,0.54) 100%)'
                    : 'linear-gradient(115deg, rgba(11,31,58,0.28) 0%, rgba(11,31,58,0.10) 100%)',
                }}
              >
                <p className="font-display text-sm font-bold leading-snug">
                  {form.titleId || 'Pratinjau Wide-Angle Slide'}
                </p>
                <p className="mt-1 line-clamp-2 max-w-xs text-[11px] text-slate-100">
                  {form.descriptionId || 'Foto panorama sekolah tampil penuh dengan overlay navy halus.'}
                </p>
              </div>
            </div>

            {/* Focal Point Selector */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-700">
                Posisi Fokus Foto (Focal Point):{' '}
                <span className="text-[#1D4ED8]">{FOCAL_POINT_LABELS[form.focalPoint]}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Atur bagian foto sekolah (gedung utama, lapangan, fasad) yang tetap terlihat pada potongan wide-angle.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Posisi fokus foto slide">
                {FOCAL_POINT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={form.focalPoint === opt.value}
                    title={opt.hint}
                    onClick={() => setForm((p) => ({ ...p, focalPoint: opt.value }))}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      form.focalPoint === opt.value
                        ? 'bg-[#0B1F3A] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Mengunggah...' : 'Unggah Gambar 16:9'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploading}
                  onChange={handleUploadImage}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setShowMediaPicker((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Pilih dari Media Library</span>
              </button>
              {form.mediaId && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, mediaId: null, imageUrl: null }))}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Pakai Gradient
                </button>
              )}
            </div>

            {showMediaPicker && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-700">Media Gambar PUBLIC</p>
                {mediaImages.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">Belum ada gambar PUBLIC di Media Library.</p>
                ) : (
                  <div className="mt-2 grid max-h-44 grid-cols-3 gap-2 overflow-y-auto">
                    {mediaImages.map((img) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => {
                          setForm((p) => ({ ...p, mediaId: img.id, imageUrl: img.publicUrl }));
                          setShowMediaPicker(false);
                        }}
                        className={`overflow-hidden rounded-lg border text-left ${
                          form.mediaId === img.id ? 'border-[#1D4ED8] ring-2 ring-blue-500/30' : 'border-slate-200'
                        }`}
                      >
                        {img.publicUrl && (
                          <img src={img.publicUrl} alt={img.originalFilename} className="aspect-video w-full object-cover" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bilingual Fields */}
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Judul Slide (ID) *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.titleId}
                onChange={(e) => setForm((p) => ({ ...p, titleId: e.target.value }))}
                placeholder="Contoh: Penerimaan Peserta Didik Baru 2026/2027"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Slide Title (EN)</label>
              <input
                type="text"
                value={form.titleEn}
                onChange={(e) => setForm((p) => ({ ...p, titleEn: e.target.value }))}
                placeholder="Example: New Student Admissions 2026/2027"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Deskripsi Singkat (ID)</label>
              <textarea
                rows={3}
                value={form.descriptionId}
                onChange={(e) => setForm((p) => ({ ...p, descriptionId: e.target.value }))}
                placeholder="Ringkasan informasi penting untuk pengunjung..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Short Description (EN)</label>
              <textarea
                rows={3}
                value={form.descriptionEn}
                onChange={(e) => setForm((p) => ({ ...p, descriptionEn: e.target.value }))}
                placeholder="Concise highlight summary for visitors..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Label Tombol CTA (ID)</label>
              <input
                type="text"
                value={form.ctaLabelId}
                onChange={(e) => setForm((p) => ({ ...p, ctaLabelId: e.target.value }))}
                placeholder="Contoh: Daftar PPDB Sekarang"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">CTA Button Label (EN)</label>
              <input
                type="text"
                value={form.ctaLabelEn}
                onChange={(e) => setForm((p) => ({ ...p, ctaLabelEn: e.target.value }))}
                placeholder="Example: Apply for Admissions"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Tautan Tombol CTA (Rute internal /... atau HTTPS)
              </label>
              <input
                type="text"
                value={form.ctaUrl}
                onChange={(e) => setForm((p) => ({ ...p, ctaUrl: e.target.value }))}
                placeholder="/ppdb atau https://portal.sekolah.sch.id"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="flex items-center justify-between sm:col-span-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Aktifkan slide ini di beranda publik</span>
              </label>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>{saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Tambahkan Slide'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Slide List */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">Daftar Slide Hero Carousel</h2>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Memuat daftar slide...</div>
        ) : slides.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada slide Hero Carousel. Beranda saat ini menampilkan hero institusional bawaan sekolah.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {slides.map((slide, idx) => (
              <div key={slide.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <div className="aspect-[21/9] w-40 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-[#0B1F3A]">
                    {slide.imageUrl ? (
                      <img
                        src={slide.imageUrl}
                        alt={slide.titleId}
                        className="h-full w-full object-cover"
                        style={{ objectPosition: resolveHeroObjectPosition(slide.focalPoint) }}
                      />
                    ) : (
                      <div className="bg-school-gradient flex h-full w-full items-center justify-center text-[10px] font-bold text-white">
                        GRADIENT
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-400">#{idx + 1}</span>
                      <p className="font-display text-sm font-bold text-[#0B1F3A]">{slide.titleId}</p>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          slide.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {slide.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D4ED8]">
                        Fokus: {FOCAL_POINT_LABELS[slide.focalPoint || 'center']}
                      </span>
                    </div>
                    {slide.titleEn && <p className="mt-0.5 text-xs text-slate-500">EN: {slide.titleEn}</p>}
                    {slide.descriptionId && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">{slide.descriptionId}</p>
                    )}
                    {slide.ctaUrl && (
                      <p className="mt-1 font-mono text-[11px] text-[#1D4ED8]">
                        CTA: {slide.ctaLabelId || 'Link'} → {slide.ctaUrl}
                      </p>
                    )}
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
                    disabled={idx === slides.length - 1}
                    title="Turunkan urutan"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(slide)}
                    title={slide.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    {slide.isActive ? <Eye className="h-3.5 w-3.5 text-emerald-600" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(slide)}
                    title="Edit slide"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(slide)}
                    title="Hapus slide"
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
