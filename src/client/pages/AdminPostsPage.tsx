import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Plus,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  MediaAssetItem,
  PostCategoryItem,
  PostDetail,
  PostListItem,
  PostStatus,
  PostType,
} from '../../shared/cmsTypes';
import { MediaPickerModal } from '../components/MediaPickerModal';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

const STATUS_TEXT_CLASS: Record<PostStatus, string> = {
  DRAFT: 'text-slate-600',
  PENDING_REVIEW: 'text-amber-700',
  SCHEDULED: 'text-blue-700',
  PUBLISHED: 'text-emerald-700',
  ARCHIVED: 'text-slate-400',
};

export function AdminPostsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('posts.create');
  const canPublish = hasPermission('posts.publish');
  const canDelete = hasPermission('posts.delete');

  const [items, setItems] = useState<PostListItem[]>([]);
  const [categories, setCategories] = useState<PostCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');

  // Editor state
  const [editorMode, setEditorMode] = useState<'LIST' | 'EDIT'>('LIST');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeLocale, setActiveLocale] = useState<'id' | 'en'>('id');
  const [postType, setPostType] = useState<PostType>('NEWS');
  const [slug, setSlug] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [featuredMediaId, setFeaturedMediaId] = useState<string | null>(null);
  const [featuredImageUrl, setFeaturedImageUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<PostStatus>('DRAFT');
  const [tagsText, setTagsText] = useState('');

  const [titleId, setTitleId] = useState('');
  const [excerptId, setExcerptId] = useState('');
  const [bodyId, setBodyId] = useState('');
  const [seoTitleId, setSeoTitleId] = useState('');
  const [seoDescId, setSeoDescId] = useState('');

  const [titleEn, setTitleEn] = useState('');
  const [excerptEn, setExcerptEn] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [seoTitleEn, setSeoTitleEn] = useState('');
  const [seoDescEn, setSeoDescEn] = useState('');
  const [enStatus, setEnStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT');

  const [approvals, setApprovals] = useState<PostDetail['approvals']>([]);
  const [reviewNotes, setReviewNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (typeFilter) qs.set('postType', typeFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [postsRes, catRes] = await Promise.all([
        apiRequest<{ items: PostListItem[] }>(`/api/v1/admin/posts?${qs.toString()}`),
        apiRequest<{ items: PostCategoryItem[] }>('/api/v1/admin/posts/categories'),
      ]);
      setItems(postsRes.items);
      setCategories(catRes.items);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat berita.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, [statusFilter, typeFilter]);

  const openCreate = () => {
    setEditingId(null);
    setActiveLocale('id');
    setPostType('NEWS');
    setSlug('');
    setCategoryId(categories[0]?.id || '');
    setFeaturedMediaId(null);
    setFeaturedImageUrl(null);
    setStatus('DRAFT');
    setTagsText('');
    setTitleId('');
    setExcerptId('');
    setBodyId('');
    setSeoTitleId('');
    setSeoDescId('');
    setTitleEn('');
    setExcerptEn('');
    setBodyEn('');
    setSeoTitleEn('');
    setSeoDescEn('');
    setEnStatus('DRAFT');
    setApprovals([]);
    setReviewNotes('');
    setEditorMode('EDIT');
  };

  const openEdit = async (id: string) => {
    try {
      const res = await apiRequest<{ item: PostDetail }>(`/api/v1/admin/posts/${id}`);
      const p = res.item;
      setEditingId(p.id);
      setActiveLocale('id');
      setPostType(p.postType);
      setSlug(p.slug);
      setCategoryId(p.categoryId || '');
      setFeaturedMediaId(p.featuredMediaId);
      setFeaturedImageUrl(p.featuredImageUrl);
      setStatus(p.status);
      setTagsText(p.tags.join(', '));
      setTitleId(p.translations.id.title);
      setExcerptId(p.translations.id.excerpt);
      setBodyId(p.translations.id.paragraphs.join('\n\n'));
      setSeoTitleId(p.translations.id.seoTitle);
      setSeoDescId(p.translations.id.seoDescription);
      setTitleEn(p.translations.en.title);
      setExcerptEn(p.translations.en.excerpt);
      setBodyEn(p.translations.en.paragraphs.join('\n\n'));
      setSeoTitleEn(p.translations.en.seoTitle);
      setSeoDescEn(p.translations.en.seoDescription);
      setEnStatus(p.translations.en.translationStatus);
      setApprovals(p.approvals);
      setReviewNotes('');
      setEditorMode('EDIT');
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal membuka detail berita.' });
    }
  };

  const buildParagraphs = (raw: string): string[] =>
    raw
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSave = async (e: React.FormEvent, overrideStatus?: PostStatus) => {
    e.preventDefault();
    setSaving(true);
    try {
      const targetStatus = overrideStatus || status;
      const payload = {
        postType,
        slug: slug.trim() || undefined,
        categoryId: categoryId || null,
        featuredMediaId,
        status: targetStatus,
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        translations: {
          id: {
            title: titleId.trim(),
            excerpt: excerptId.trim(),
            paragraphs: buildParagraphs(bodyId),
            seoTitle: seoTitleId.trim(),
            seoDescription: seoDescId.trim(),
            translationStatus: targetStatus === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
          },
          en: {
            title: titleEn.trim(),
            excerpt: excerptEn.trim(),
            paragraphs: buildParagraphs(bodyEn),
            seoTitle: seoTitleEn.trim(),
            seoDescription: seoDescEn.trim(),
            translationStatus: enStatus,
          },
        },
      };

      const res = editingId
        ? await apiRequest<{ item: PostDetail }>(`/api/v1/admin/posts/${editingId}`, {
            method: 'PATCH',
            body: payload,
          })
        : await apiRequest<{ item: PostDetail }>('/api/v1/admin/posts', {
            method: 'POST',
            body: payload,
          });

      setEditingId(res.item.id);
      setSlug(res.item.slug);
      setStatus(res.item.status);
      setApprovals(res.item.approvals);
      setToast({ type: 'success', message: 'Konten berita berhasil disimpan.' });
      void loadList();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menyimpan berita.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!editingId) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ item: PostDetail }>(`/api/v1/admin/posts/${editingId}/submit-review`, {
        method: 'POST',
      });
      setStatus(res.item.status);
      setToast({ type: 'success', message: 'Berita telah dikirim ke Editor untuk peninjauan.' });
      void loadList();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal mengirim review.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED') => {
    if (!editingId) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ item: PostDetail }>(`/api/v1/admin/posts/${editingId}/approve`, {
        method: 'POST',
        body: {
          decision,
          notes: reviewNotes.trim() || undefined,
          publishNow: true,
          publishEnTranslation: enStatus === 'PUBLISHED' && titleEn.trim().length > 0,
        },
      });
      setStatus(res.item.status);
      setApprovals(res.item.approvals);
      setReviewNotes('');
      setToast({
        type: 'success',
        message:
          decision === 'APPROVED'
            ? 'Berita disetujui dan diterbitkan ke website publik.'
            : 'Status peninjauan berita telah diperbarui.',
      });
      void loadList();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memproses persetujuan.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiRequest(`/api/v1/admin/posts/${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((p) => p.id !== id));
      setToast({ type: 'success', message: 'Berita telah diarsipkan/dihapus.' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menghapus berita.' });
    }
  };

  if (editorMode === 'EDIT') {
    return (
      <div className="space-y-6">
        {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEditorMode('LIST')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali</span>
            </button>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                {editingId ? 'Edit Berita / Pengumuman' : 'Buat Konten Baru'}
              </h1>
              <p className="font-mono text-xs text-slate-500">
                Status: <span className={`font-semibold ${STATUS_TEXT_CLASS[status]}`}>{status}</span>
              </p>
            </div>
          </div>

          {editingId && status === 'PUBLISHED' && (
            <Link
              to={`/id/berita/${slug}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span>Lihat di Publik</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="grid gap-6 lg:grid-cols-3">
          {/* Left 2 cols: Bilingual Editor */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveLocale('id')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    activeLocale === 'id' ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Bahasa Indonesia (Default)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLocale('en')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    activeLocale === 'en' ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  English Translation
                </button>
              </div>
              {activeLocale === 'en' && (
                <select
                  aria-label="Status terjemahan Inggris"
                  value={enStatus}
                  onChange={(e) => setEnStatus(e.target.value as 'DRAFT' | 'PUBLISHED')}
                  disabled={!canPublish}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800"
                >
                  <option value="DRAFT">EN: Draft (Fallback ID di Publik)</option>
                  <option value="PUBLISHED">EN: Published (Tampil di /en/)</option>
                </select>
              )}
            </div>

            {activeLocale === 'id' ? (
              <div className="space-y-4">
                <div>
                  <label htmlFor="post-title-id" className="block text-xs font-semibold text-slate-700">
                    Judul (Bahasa Indonesia) *
                  </label>
                  <input
                    id="post-title-id"
                    type="text"
                    required
                    value={titleId}
                    onChange={(e) => setTitleId(e.target.value)}
                    placeholder="Contoh: Kegiatan Uji Kompetensi Keahlian Semester Genap"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="post-excerpt-id" className="block text-xs font-semibold text-slate-700">
                    Ringkasan Singkat (ID)
                  </label>
                  <textarea
                    id="post-excerpt-id"
                    rows={2}
                    value={excerptId}
                    onChange={(e) => setExcerptId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="post-body-id" className="block text-xs font-semibold text-slate-700">
                    Isi Artikel (ID) — pisahkan paragraf dengan baris kosong
                  </label>
                  <textarea
                    id="post-body-id"
                    rows={8}
                    value={bodyId}
                    onChange={(e) => setBodyId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">SEO Title (ID)</label>
                    <input
                      type="text"
                      value={seoTitleId}
                      onChange={(e) => setSeoTitleId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">SEO Meta Description (ID)</label>
                    <input
                      type="text"
                      value={seoDescId}
                      onChange={(e) => setSeoDescId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Terjemahan Bahasa Inggris hanya tampil di URL <span className="font-mono">/en/</span> apabila ditandai <span className="font-semibold">Published</span> setelah diperiksa administrator. Jika masih Draft, sistem otomatis menggunakan konten Bahasa Indonesia sebagai fallback.
                </p>
                <div>
                  <label htmlFor="post-title-en" className="block text-xs font-semibold text-slate-700">
                    Title (English)
                  </label>
                  <input
                    id="post-title-en"
                    type="text"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    placeholder="Optional English title"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="post-excerpt-en" className="block text-xs font-semibold text-slate-700">
                    Short Excerpt (EN)
                  </label>
                  <textarea
                    id="post-excerpt-en"
                    rows={2}
                    value={excerptEn}
                    onChange={(e) => setExcerptEn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="post-body-en" className="block text-xs font-semibold text-slate-700">
                    Article Body (EN)
                  </label>
                  <textarea
                    id="post-body-en"
                    rows={8}
                    value={bodyEn}
                    onChange={(e) => setBodyEn(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed text-slate-900"
                  />
                </div>
                <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">SEO Title (EN)</label>
                    <input
                      type="text"
                      value={seoTitleEn}
                      onChange={(e) => setSeoTitleEn(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">SEO Meta Description (EN)</label>
                    <input
                      type="text"
                      value={seoDescEn}
                      onChange={(e) => setSeoDescEn(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right sidebar: Metadata & Approval Workflow */}
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-display text-sm font-bold text-slate-900">Pengaturan Publikasi</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Jenis Konten</label>
                <select
                  value={postType}
                  onChange={(e) => setPostType(e.target.value as PostType)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="NEWS">Berita (NEWS)</option>
                  <option value="ARTICLE">Artikel (ARTICLE)</option>
                  <option value="ANNOUNCEMENT">Pengumuman (ANNOUNCEMENT)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">URL Slug (otomatis jika kosong)</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="contoh-berita-sekolah"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kategori</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">— Tanpa Kategori —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameId}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Tag (pisahkan koma)</label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="akademik, smk, pengumuman"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Gambar Utama</label>
                {featuredImageUrl ? (
                  <div className="mt-1.5 space-y-2">
                    <img
                      src={featuredImageUrl}
                      alt="Featured preview"
                      className="aspect-[16/9] w-full rounded-lg border border-slate-200 object-cover"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setMediaModalOpen(true)}
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        Ganti Gambar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFeaturedMediaId(null);
                          setFeaturedImageUrl(null);
                        }}
                        className="text-xs font-semibold text-red-600 hover:underline"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMediaModalOpen(true)}
                    className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-4 text-xs font-semibold text-slate-600 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                  >
                    <ImageIcon className="h-4 w-4" />
                    <span>Pilih dari Media Library</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 border-t border-slate-200 pt-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132F55]"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Draft'}
                </button>
                {canPublish && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => void handleSave(e, 'PUBLISHED')}
                    className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    Simpan & Terbitkan Sekarang
                  </button>
                )}
                {editingId && !canPublish && status === 'DRAFT' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSubmitReview()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1D4ED8] px-4 py-2 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Kirim untuk Review Editor</span>
                  </button>
                )}
              </div>
            </div>

            {/* Editor Approval Workflow */}
            {editingId && canPublish && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-display text-sm font-bold text-slate-900">Alur Persetujuan Redaksi</h2>
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Catatan reviewer (opsional)..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDecision('APPROVED')}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Setujui & Terbitkan</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDecision('CHANGES_REQUESTED')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Minta Revisi</span>
                  </button>
                </div>

                {approvals.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-[11px] font-semibold text-slate-500">Riwayat Persetujuan</p>
                    <ul className="mt-2 space-y-2">
                      {approvals.map((a) => (
                        <li key={a.id} className="text-xs text-slate-700">
                          <span className="font-mono font-semibold">{a.decision}</span> ·{' '}
                          <span className="text-slate-500">{a.reviewerEmail || 'Reviewer'}</span>
                          {a.notes && <p className="mt-0.5 text-slate-600">{a.notes}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </form>

        <MediaPickerModal
          open={mediaModalOpen}
          onClose={() => setMediaModalOpen(false)}
          onSelect={(asset: MediaAssetItem) => {
            setFeaturedMediaId(asset.id);
            setFeaturedImageUrl(asset.publicUrl);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Berita, Artikel & Pengumuman</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pengelolaan konten bilingual dengan alur persetujuan Kontributor → Editor serta status kelengkapan terjemahan.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            <span>Tulis Berita Baru</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void loadList();
            }}
            placeholder="Cari judul atau slug..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          aria-label="Filter tipe konten"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="">Semua Tipe</option>
          <option value="NEWS">Berita</option>
          <option value="ARTICLE">Artikel</option>
          <option value="ANNOUNCEMENT">Pengumuman</option>
        </select>
        <select
          aria-label="Filter status publikasi"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="">Semua Status</option>
          <option value="DRAFT">DRAFT</option>
          <option value="PENDING_REVIEW">PENDING_REVIEW</option>
          <option value="PUBLISHED">PUBLISHED</option>
        </select>
        <button
          type="button"
          onClick={() => void loadList()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
        >
          Cari
        </button>
      </div>

      {/* Posts Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Judul & Tipe</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Terjemahan</th>
              <th className="px-4 py-3 font-semibold">Diperbarui</th>
              <th className="px-4 py-3 text-right font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  Memuat daftar konten...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  Belum ada berita atau pengumuman. Klik "Tulis Berita Baru" untuk memulai.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{item.titleId || item.slug}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {item.postType} · /{item.slug}
                      {item.categoryNameId ? ` · ${item.categoryNameId}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`font-mono text-[11px] font-semibold ${STATUS_TEXT_CLASS[item.status]}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                    ID: {item.translationStatusId} · EN: {item.translationStatusEn}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                    {new Date(item.updatedAt).toLocaleDateString('id-ID')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openEdit(item.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Kelola
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          aria-label={`Hapus ${item.titleId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
