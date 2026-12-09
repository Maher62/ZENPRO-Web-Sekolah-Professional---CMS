import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import {
  BLOCK_CATALOG,
  extractYouTubeVideoId,
  isSafeUrl,
  type BuilderBlock,
} from '../../../shared/builderSchema';
import type { MediaAssetItem } from '../../../shared/cmsTypes';
import type { PublicMultimediaVideo, PublicSocialMediaPost } from '../../../shared/multimediaTypes';
import { apiRequest } from '../../lib/api';
import { MediaPickerModal } from '../MediaPickerModal';

interface BlockInspectorProps {
  block: BuilderBlock | null;
  onChangeProps: (blockId: string, nextProps: Record<string, unknown>) => void;
}

type Bilingual = { id: string; en?: string };

export function BlockInspector({ block, onChangeProps }: BlockInspectorProps) {
  const [mediaFieldTarget, setMediaFieldTarget] = useState<string | null>(null);
  const [publishedVideos, setPublishedVideos] = useState<PublicMultimediaVideo[]>([]);
  const [publishedSocials, setPublishedSocials] = useState<PublicSocialMediaPost[]>([]);

  useEffect(() => {
    if (!block) return;
    if (block.blockType === 'youtube_featured_video') {
      apiRequest<{ items: PublicMultimediaVideo[] }>('/api/v1/public/multimedia/videos?limit=24')
        .then((res) => setPublishedVideos(res.items || []))
        .catch(() => {});
    } else if (block.blockType === 'social_media_featured_post') {
      apiRequest<{ items: PublicSocialMediaPost[] }>('/api/v1/public/multimedia/social?limit=24')
        .then((res) => setPublishedSocials(res.items || []))
        .catch(() => {});
    }
  }, [block?.blockType]);

  if (!block) {
    return (
      <div className="p-5 text-center text-xs text-slate-500">
        Pilih salah satu blok pada kanvas untuk mengedit propertinya.
      </div>
    );
  }

  const meta = BLOCK_CATALOG.find((c) => c.type === block.blockType);
  const p = block.props;

  const setField = (key: string, value: unknown) => {
    onChangeProps(block.id, { ...p, [key]: value });
  };

  const setBilingual = (key: string, lang: 'id' | 'en', value: string) => {
    const cur = (p[key] as Bilingual | undefined) || { id: '', en: '' };
    setField(key, { ...cur, [lang]: value });
  };

  const renderBilingualInput = (key: string, label: string, multiline = false) => {
    const cur = (p[key] as Bilingual | undefined) || { id: '', en: '' };
    const InputComp = multiline ? 'textarea' : 'input';
    return (
      <div key={key} className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
        <p className="text-[11px] font-semibold text-slate-700">{label}</p>
        <div>
          <label className="block font-mono text-[10px] text-slate-500">ID</label>
          <InputComp
            rows={multiline ? 3 : undefined}
            value={cur.id || ''}
            onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setBilingual(key, 'id', e.target.value)
            }
            className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label className="block font-mono text-[10px] text-slate-500">EN</label>
          <InputComp
            rows={multiline ? 3 : undefined}
            value={cur.en || ''}
            onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setBilingual(key, 'en', e.target.value)
            }
            className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      </div>
    );
  };

  const renderUrlInput = (key: string, label: string, allowMediaPicker = false) => {
    const val = typeof p[key] === 'string' ? (p[key] as string) : '';
    const valid = isSafeUrl(val);
    return (
      <div key={key} className="space-y-1">
        <label className="block text-[11px] font-semibold text-slate-700">{label}</label>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={val}
            onChange={(e) => setField(key, e.target.value)}
            className={`w-full rounded border px-2.5 py-1.5 font-mono text-xs ${
              valid ? 'border-slate-300' : 'border-red-500 bg-red-50'
            }`}
          />
          {allowMediaPicker && (
            <button
              type="button"
              onClick={() => setMediaFieldTarget(key)}
              title="Pilih dari Media Library"
              className="shrink-0 rounded border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-50"
            >
              <ImageIcon className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {!valid && (
          <p className="text-[11px] text-red-600">URL harus diawali /, #, http://, atau https://.</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 p-4">
      <div className="border-b border-slate-200 pb-3">
        <p className="font-mono text-[10px] font-semibold uppercase text-[#1D4ED8]">{block.blockType}</p>
        <h3 className="font-display text-sm font-bold text-slate-900">{meta?.labelId || block.blockType}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{meta?.description}</p>
      </div>

      {block.blockType === 'hero_banner' && (
        <div className="space-y-3">
          {renderBilingualInput('kicker', 'Kicker / Label Atas')}
          {renderBilingualInput('headline', 'Judul Utama (Headline)')}
          {renderBilingualInput('subheadline', 'Subjudul', true)}
          {renderBilingualInput('primaryCtaLabel', 'Tombol Utama')}
          {renderUrlInput('primaryCtaUrl', 'URL Tombol Utama')}
          {renderBilingualInput('secondaryCtaLabel', 'Tombol Sekunder')}
          {renderUrlInput('secondaryCtaUrl', 'URL Tombol Sekunder')}
          {renderUrlInput('imageUrl', 'URL Gambar Hero', true)}
          {renderBilingualInput('imageCaption', 'Keterangan Gambar')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Tema Latar</label>
            <select
              value={p.theme === 'light' ? 'light' : 'navy'}
              onChange={(e) => setField('theme', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="navy">Institutional Navy (#0B1F3A)</option>
              <option value="light">Light Clean Surface</option>
            </select>
          </div>
        </div>
      )}

      {block.blockType === 'heading' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Level</label>
              <select
                value={String(p.level || 'h2')}
                onChange={(e) => setField('level', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="h1">H1</option>
                <option value="h2">H2</option>
                <option value="h3">H3</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Perataan</label>
              <select
                value={String(p.align || 'left')}
                onChange={(e) => setField('align', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="left">Rata Kiri</option>
                <option value="center">Tengah</option>
              </select>
            </div>
          </div>
          {renderBilingualInput('text', 'Teks Judul')}
          {renderBilingualInput('subtitle', 'Subjudul')}
        </div>
      )}

      {block.blockType === 'rich_text' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Bagian')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Paragraf (ID — pisahkan baris kosong)
            </label>
            <textarea
              rows={5}
              value={(Array.isArray(p.paragraphsId) ? p.paragraphsId : []).join('\n\n')}
              onChange={(e) =>
                setField(
                  'paragraphsId',
                  e.target.value
                    .split(/\n{2,}/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Paragraphs (EN — blank line separated)
            </label>
            <textarea
              rows={4}
              value={(Array.isArray(p.paragraphsEn) ? p.paragraphsEn : []).join('\n\n')}
              onChange={(e) =>
                setField(
                  'paragraphsEn',
                  e.target.value
                    .split(/\n{2,}/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          {renderBilingualInput('callout', 'Catatan Sorotan (Opsional)')}
        </div>
      )}

      {block.blockType === 'image' && (
        <div className="space-y-3">
          {renderUrlInput('imageUrl', 'URL Gambar', true)}
          {renderBilingualInput('alt', 'Alt Text')}
          {renderBilingualInput('caption', 'Keterangan Gambar')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Rasio Aspek</label>
            <select
              value={String(p.aspectRatio || '16:9')}
              onChange={(e) => setField('aspectRatio', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="16:9">16:9 Widescreen</option>
              <option value="4:3">4:3 Standard</option>
              <option value="auto">Auto</option>
            </select>
          </div>
        </div>
      )}

      {block.blockType === 'image_gallery' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Galeri')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Jumlah Kolom</label>
            <select
              value={String(p.columns || 3)}
              onChange={(e) => setField('columns', Number(e.target.value) === 2 ? 2 : 3)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="2">2 Kolom</option>
              <option value="3">3 Kolom</option>
            </select>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold text-slate-700">Daftar Foto</p>
              <button
                type="button"
                onClick={() => {
                  const cur = Array.isArray(p.items) ? p.items : [];
                  setField('items', [
                    ...cur,
                    {
                      imageUrl: '/src/assets/images/school_lab_facility_1796722758337.jpg',
                      caption: { id: 'Foto Baru', en: 'New Photo' },
                    },
                  ]);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8]"
              >
                <Plus className="h-3 w-3" /> Tambah Foto
              </button>
            </div>
            {(Array.isArray(p.items)
              ? (p.items as Array<{ imageUrl: string; caption: Bilingual }>)
              : []
            ).map((it, idx, arr) => (
              <div key={idx} className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-slate-500">Foto #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => setField('items', arr.filter((_, i) => i !== idx))}
                    className="text-red-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <input
                  type="text"
                  value={it.imageUrl}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...it, imageUrl: e.target.value };
                    setField('items', next);
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px]"
                />
                <input
                  type="text"
                  placeholder="Keterangan (ID)"
                  value={it.caption?.id || ''}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...it, caption: { ...(it.caption || {}), id: e.target.value } };
                    setField('items', next);
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {block.blockType === 'video_embed' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Video')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Tautan YouTube</label>
            <input
              type="text"
              value={String(p.youtubeUrl || '')}
              onChange={(e) => setField('youtubeUrl', e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
            {Boolean(p.youtubeUrl) && !extractYouTubeVideoId(String(p.youtubeUrl)) && (
              <p className="mt-1 text-[11px] text-red-600">Format URL YouTube tidak valid.</p>
            )}
          </div>
          {renderBilingualInput('description', 'Deskripsi Video')}
        </div>
      )}

      {block.blockType === 'button' && (
        <div className="space-y-3">
          {renderBilingualInput('label', 'Teks Tombol')}
          {renderUrlInput('url', 'URL Tujuan')}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Gaya</label>
              <select
                value={String(p.variant || 'primary')}
                onChange={(e) => setField('variant', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="primary">Primary Blue</option>
                <option value="secondary">Institutional Navy</option>
                <option value="outline">Outline</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Perataan</label>
              <select
                value={String(p.align || 'left')}
                onChange={(e) => setField('align', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="left">Kiri</option>
                <option value="center">Tengah</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {(block.blockType === 'news_listing' ||
        block.blockType === 'event_calendar' ||
        block.blockType === 'study_program_cards' ||
        block.blockType === 'download_section') && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Bagian')}
          {renderBilingualInput('subtitle', 'Subjudul')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Jumlah Maksimal Item</label>
            <input
              type="number"
              min={1}
              max={12}
              value={Number(p.limit || 3)}
              onChange={(e) => setField('limit', Math.max(1, Math.min(12, Number(e.target.value) || 3)))}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
        </div>
      )}

      {block.blockType === 'announcement_listing' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Pengumuman')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Jumlah Maksimal</label>
            <input
              type="number"
              min={1}
              max={10}
              value={Number(p.limit || 4)}
              onChange={(e) => setField('limit', Math.max(1, Math.min(10, Number(e.target.value) || 4)))}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>
        </div>
      )}

      {block.blockType === 'teacher_cards' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Direktori GTK')}
          {renderBilingualInput('subtitle', 'Subjudul')}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Filter Personel</label>
            <select
              value={String(p.staffFilter || 'ALL')}
              onChange={(e) => setField('staffFilter', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua GTK</option>
              <option value="TEACHER">Guru Saja</option>
              <option value="STAFF">Tenaga Kependidikan Saja</option>
            </select>
          </div>
        </div>
      )}

      {block.blockType === 'statistics' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Statistik')}
          <div className="space-y-2">
            {(Array.isArray(p.items)
              ? (p.items as Array<{ value: string; label: Bilingual; note?: Bilingual }>)
              : []
            ).map((it, idx, arr) => (
              <div key={idx} className="space-y-1.5 rounded border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-slate-500">Metrik #{idx + 1}</span>
                  {arr.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setField('items', arr.filter((_, i) => i !== idx))}
                      className="text-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Nilai (mis. 10203040)"
                  value={it.value}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...it, value: e.target.value };
                    setField('items', next);
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                />
                <input
                  type="text"
                  placeholder="Label (ID)"
                  value={it.label?.id || ''}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...it, label: { ...(it.label || {}), id: e.target.value } };
                    setField('items', next);
                  }}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                const arr = Array.isArray(p.items) ? p.items : [];
                if (arr.length < 6) {
                  setField('items', [
                    ...arr,
                    { value: '100%', label: { id: 'Label Baru', en: 'New Label' } },
                  ]);
                }
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8]"
            >
              <Plus className="h-3 w-3" /> Tambah Metrik
            </button>
          </div>
        </div>
      )}

      {block.blockType === 'contact_info' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Kontak')}
          {renderBilingualInput('description', 'Deskripsi Singkat', true)}
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(p.showAdminLink)}
              onChange={(e) => setField('showAdminLink', e.target.checked)}
            />
            <span>Tampilkan tautan Portal Admin</span>
          </label>
        </div>
      )}

      {block.blockType === 'map' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Peta')}
          {renderBilingualInput('locationLabel', 'Label Lokasi')}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={Number(p.latitude ?? -7.4063)}
                onChange={(e) => setField('latitude', Number(e.target.value))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={Number(p.longitude ?? 112.5789)}
                onChange={(e) => setField('longitude', Number(e.target.value))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {block.blockType === 'footer' && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(p.showNavigation)}
              onChange={(e) => setField('showNavigation', e.target.checked)}
            />
            <span>Tampilkan tautan Footer dari Menu Navigasi</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(p.showLocaleSwitch)}
              onChange={(e) => setField('showLocaleSwitch', e.target.checked)}
            />
            <span>Tampilkan opsi bahasa</span>
          </label>
        </div>
      )}

      {block.blockType === 'youtube_featured_video' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Bagian')}
          {renderBilingualInput('description', 'Deskripsi Bagian', true)}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Pilih Video YouTube Terbit
            </label>
            <select
              value={String(p.videoIdRef || '')}
              onChange={(e) => setField('videoIdRef', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">Otomatis (Video Pilihan / Terbaru)</option>
              {publishedVideos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title} ({v.category})
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(p.showDescription ?? true)}
              onChange={(e) => setField('showDescription', e.target.checked)}
            />
            <span>Tampilkan deskripsi bagian</span>
          </label>
        </div>
      )}

      {block.blockType === 'youtube_video_gallery' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Galeri Video')}
          {renderBilingualInput('description', 'Deskripsi Singkat', true)}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tata Letak</label>
              <select
                value={p.layout === 'carousel' ? 'carousel' : 'grid'}
                onChange={(e) => setField('layout', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="grid">Grid</option>
                <option value="carousel">Carousel</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Jumlah Video</label>
              <input
                type="number"
                min={1}
                max={12}
                value={Number(p.limit || 6)}
                onChange={(e) => setField('limit', Math.max(1, Math.min(12, Number(e.target.value) || 6)))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Filter Kategori (Opsional)
            </label>
            <input
              type="text"
              placeholder="Kosongkan untuk semua kategori"
              value={String(p.categoryFilter || '')}
              onChange={(e) => setField('categoryFilter', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>
      )}

      {block.blockType === 'social_media_showcase' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Bagian')}
          {renderBilingualInput('description', 'Deskripsi Singkat', true)}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tata Letak</label>
              <select
                value={p.layout === 'carousel' ? 'carousel' : 'grid'}
                onChange={(e) => setField('layout', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="grid">Grid</option>
                <option value="carousel">Carousel</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Jumlah Item</label>
              <input
                type="number"
                min={1}
                max={12}
                value={Number(p.limit || 6)}
                onChange={(e) => setField('limit', Math.max(1, Math.min(12, Number(e.target.value) || 6)))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Filter Platform</label>
            <select
              value={String(p.platformFilter || 'ALL')}
              onChange={(e) => setField('platformFilter', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua Platform</option>
              <option value="INSTAGRAM">Instagram</option>
              <option value="FACEBOOK">Facebook</option>
              <option value="TIKTOK">TikTok</option>
              <option value="X">X (Twitter)</option>
            </select>
          </div>
        </div>
      )}

      {block.blockType === 'social_media_featured_post' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Sorotan')}
          {renderBilingualInput('description', 'Deskripsi Singkat', true)}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Pilih Postingan Media Sosial Terbit
            </label>
            <select
              value={String(p.postIdRef || '')}
              onChange={(e) => setField('postIdRef', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">Otomatis (Postingan Pilihan / Terbaru)</option>
              {publishedSocials.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.platformLabel}] {s.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {block.blockType === 'principal_welcome' && (
        <div className="space-y-3">
          {renderBilingualInput('subtitleOverride', 'Label Atas (Opsional)')}
          {renderBilingualInput('titleOverride', 'Judul Override (Kosongkan untuk judul dari CMS)')}
          <p className="rounded-lg border border-blue-100 bg-blue-50/70 p-2.5 text-[11px] text-slate-700">
            Foto lingkaran, nama Kepala Sekolah, dan isi sambutan diambil otomatis dari modul{' '}
            <strong>Profil Sekolah → Sambutan Kepala Sekolah</strong>.
          </p>
        </div>
      )}

      {block.blockType === 'gtk_directory' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Bagian GTK')}
          {renderBilingualInput('description', 'Deskripsi Singkat', true)}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tata Letak</label>
              <select
                value={p.layout === 'carousel' ? 'carousel' : 'grid'}
                onChange={(e) => setField('layout', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="grid">Grid</option>
                <option value="carousel">Carousel</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Jumlah Tampil</label>
              <input
                type="number"
                min={1}
                max={24}
                value={Number(p.limit || 8)}
                onChange={(e) => setField('limit', Math.max(1, Math.min(24, Number(e.target.value) || 8)))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Filter Awal</label>
            <select
              value={String(p.staffFilter || 'ALL')}
              onChange={(e) => setField('staffFilter', e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="ALL">Semua GTK</option>
              <option value="TEACHER">Guru Saja</option>
              <option value="STAFF">Tenaga Kependidikan Saja</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={Boolean(p.showSeeAll ?? true)}
              onChange={(e) => setField('showSeeAll', e.target.checked)}
            />
            <span>Tampilkan tombol &ldquo;Lihat Semua GTK&rdquo;</span>
          </label>
        </div>
      )}

      {block.blockType === 'alumni_memories' && (
        <div className="space-y-3">
          {renderBilingualInput('title', 'Judul Bagian')}
          {renderBilingualInput('subtitle', 'Subjudul (Alumni)')}
          {renderBilingualInput('description', 'Deskripsi Singkat', true)}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tata Letak</label>
              <select
                value={p.layout === 'carousel' ? 'carousel' : 'grid'}
                onChange={(e) => setField('layout', e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="grid">Grid</option>
                <option value="carousel">Carousel</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Jumlah Cerita</label>
              <input
                type="number"
                min={1}
                max={24}
                value={Number(p.limit || 6)}
                onChange={(e) => setField('limit', Math.max(1, Math.min(24, Number(e.target.value) || 6)))}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono text-xs"
              />
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={Boolean(mediaFieldTarget)}
        onClose={() => setMediaFieldTarget(null)}
        onSelect={(asset: MediaAssetItem) => {
          if (mediaFieldTarget && asset.publicUrl) {
            setField(mediaFieldTarget, asset.publicUrl);
          }
        }}
      />
    </div>
  );
}
