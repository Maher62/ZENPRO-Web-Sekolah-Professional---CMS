import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Plus,
  Search,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import {
  ALUMNI_CATEGORIES,
  PROFILE_FOCAL_POINT_LABELS,
  PROFILE_FOCAL_POINTS,
  type AlumniMemoryItem,
  type ProfileFocalPoint,
} from '../../shared/phase102bTypes';
import { MediaPickerModal } from '../components/MediaPickerModal';
import { CircularPortrait } from '../components/SchoolCommunitySections';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

const STATUS_STYLE: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  PENDING_REVIEW: 'bg-amber-100 text-amber-800',
  PUBLISHED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-700',
  ARCHIVED: 'bg-slate-200 text-slate-600',
};

interface AlumniSummary {
  totalCount: number;
  pendingCount: number;
  publishedCount: number;
  rejectedCount: number;
  archivedCount: number;
}

export function AdminAlumniPage({ mode }: { mode: 'all' | 'pending' | 'published' }) {
  const { hasPermission } = useAuth();

  const canReview = hasPermission('alumni.review') || hasPermission('alumni.publish');
  const canPublish = hasPermission('alumni.publish');
  const canDelete = hasPermission('alumni.delete');

  const [summary, setSummary] = useState<AlumniSummary | null>(null);
  const [items, setItems] = useState<AlumniMemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit / Create modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AlumniMemoryItem | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    alumniName: '',
    batchYear: new Date().getFullYear() - 3,
    graduationYear: '' as string,
    category: ALUMNI_CATEGORIES[0] as string,
    message: '',
    photoMediaId: null as string | null,
    photoUrl: null as string | null,
    photoFocalPoint: 'top' as ProfileFocalPoint,
    isFeatured: false,
    isVisible: true,
    displayOrder: 0,
  });

  // Reject / Delete modals
  const [rejectTarget, setRejectTarget] = useState<AlumniMemoryItem | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AlumniMemoryItem | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (mode === 'pending') qs.set('status', 'PENDING_REVIEW');
      if (mode === 'published') qs.set('status', 'PUBLISHED');
      if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
      if (search.trim()) qs.set('search', search.trim());

      const [sumRes, listRes] = await Promise.all([
        apiRequest<AlumniSummary>('/api/v1/admin/alumni/summary'),
        apiRequest<{ items: AlumniMemoryItem[] }>(`/api/v1/admin/alumni?${qs.toString()}`),
      ]);
      setSummary(sumRes);
      setItems(listRes.items || []);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat data Chapters & Memories Alumni.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [mode, categoryFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      alumniName: '',
      batchYear: new Date().getFullYear() - 3,
      graduationYear: '',
      category: ALUMNI_CATEGORIES[0],
      message: '',
      photoMediaId: null,
      photoUrl: null,
      photoFocalPoint: 'top',
      isFeatured: false,
      isVisible: true,
      displayOrder: 0,
    });
    setEditorOpen(true);
  };

  const openEdit = (item: AlumniMemoryItem) => {
    setEditing(item);
    setForm({
      alumniName: item.alumniName,
      batchYear: item.batchYear,
      graduationYear: item.graduationYear ? String(item.graduationYear) : '',
      category: item.category,
      message: item.message,
      photoMediaId: item.photoMediaId,
      photoUrl: item.photoUrl,
      photoFocalPoint: item.photoFocalPoint || 'top',
      isFeatured: item.isFeatured,
      isVisible: item.isVisible,
      displayOrder: item.displayOrder,
    });
    setEditorOpen(true);
  };

  const handleSave = async (submitAction: 'DRAFT' | 'PUBLISHED') => {
    setFeedback(null);
    setSaving(true);
    try {
      const payload = {
        alumniName: form.alumniName.trim(),
        batchYear: Number(form.batchYear),
        graduationYear: form.graduationYear.trim() ? Number(form.graduationYear) : null,
        category: form.category,
        message: form.message.trim(),
        photoMediaId: form.photoMediaId,
        photoFocalPoint: form.photoFocalPoint,
        isFeatured: form.isFeatured,
        isVisible: form.isVisible,
        displayOrder: Number(form.displayOrder) || 0,
        submitAction,
      };
      if (editing) {
        await apiRequest(`/api/v1/admin/alumni/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Data kenangan alumni berhasil diperbarui.' });
      } else {
        await apiRequest('/api/v1/admin/alumni', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({
          type: 'ok',
          text:
            submitAction === 'PUBLISHED'
              ? 'Kenangan alumni ditambahkan dan langsung diterbitkan.'
              : 'Kenangan alumni disimpan sebagai draf.',
        });
      }
      setEditorOpen(false);
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan kenangan alumni.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleModerate = async (
    item: AlumniMemoryItem,
    decision: 'APPROVE_PUBLISH' | 'REJECT' | 'ARCHIVE',
    moderationNote?: string
  ) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/alumni/${item.id}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ decision, moderationNote }),
      });
      setFeedback({
        type: 'ok',
        text:
          decision === 'APPROVE_PUBLISH'
            ? `Kenangan dari ${item.alumniName} disetujui dan tampil di Chapters & Memories.`
            : decision === 'REJECT'
              ? `Kiriman dari ${item.alumniName} ditolak dengan catatan.`
              : `Kenangan dari ${item.alumniName} diarsipkan.`,
      });
      setRejectTarget(null);
      setRejectNote('');
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses moderasi.',
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/alumni/${deleteTarget.id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: `Kenangan dari ${deleteTarget.alumniName} dihapus.` });
      setDeleteTarget(null);
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus data alumni.',
      });
    }
  };

  const heading =
    mode === 'pending'
      ? 'Alumni · Kiriman Menunggu Moderasi'
      : mode === 'published'
        ? 'Alumni · Konten Alumni Terbit'
        : 'Alumni · Chapters & Memories';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">{heading}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Moderasi kiriman publik alumni sebelum terbit di halaman utama. Semua foto profil ditampilkan berbentuk lingkaran.
          </p>
        </div>

        {canReview && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Kenangan (Kurasi)</span>
          </button>
        )}
      </div>

      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatBox label="Total Kiriman" value={summary.totalCount} />
          <StatBox label="Menunggu Moderasi" value={summary.pendingCount} tone="amber" />
          <StatBox label="Terbit di Publik" value={summary.publishedCount} tone="emerald" />
          <StatBox label="Ditolak / Diarsipkan" value={summary.rejectedCount + summary.archivedCount} />
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
        >
          <option value="ALL">Semua Kategori Pesan</option>
          {ALUMNI_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadAll();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, angkatan, atau pesan..."
              className="rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cari
          </button>
        </form>
      </div>

      {loading ? (
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-600">
          {mode === 'pending'
            ? 'Tidak ada kiriman alumni yang menunggu moderasi saat ini.'
            : 'Belum ada data kenangan alumni pada filter ini.'}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-start gap-4">
                  <CircularPortrait
                    src={item.photoUrl}
                    alt={item.alumniName}
                    name={item.alumniName}
                    focalPoint={item.photoFocalPoint}
                    sizeClass="h-16 w-16"
                    ringClass="ring-2 ring-sky-50 border border-slate-200"
                    textSizeClass="text-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          STATUS_STYLE[item.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {item.sourceChannel === 'PUBLIC_FORM' ? 'Formulir Publik' : 'Kurasi Admin'}
                      </span>
                      {item.isFeatured && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                          <Star className="h-3 w-3" /> Sorotan
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 truncate font-display text-base font-bold text-[#0B1F3A]">
                      {item.alumniName}
                    </h3>
                    <p className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                      Angkatan {item.batchYear}
                      {item.graduationYear ? ` · Lulus ${item.graduationYear}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500">{item.category}</p>
                  </div>
                </div>

                <blockquote className="mt-4 whitespace-pre-line rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                  “{item.message}”
                </blockquote>

                {item.moderationNote && (
                  <p className="mt-2 text-[11px] text-amber-800">
                    <strong>Catatan Moderasi:</strong> {item.moderationNote}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                {canReview && (
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}

                {canPublish && item.status !== 'PUBLISHED' && (
                  <button
                    type="button"
                    onClick={() => void handleModerate(item, 'APPROVE_PUBLISH')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Setujui & Terbitkan</span>
                  </button>
                )}

                {canReview && item.status === 'PENDING_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRejectTarget(item);
                      setRejectNote('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Tolak</span>
                  </button>
                )}

                {canPublish && item.status === 'PUBLISHED' && (
                  <button
                    type="button"
                    onClick={() => void handleModerate(item, 'ARCHIVE')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>Arsipkan</span>
                  </button>
                )}

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="inline-flex items-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setEditorOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              {editing ? `Edit Kenangan: ${editing.alumniName}` : 'Tambah Kenangan Alumni'}
            </h2>

            <div className="mt-4 space-y-4">
              <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row">
                <CircularPortrait
                  src={form.photoUrl}
                  alt={form.alumniName || 'Alumni'}
                  name={form.alumniName || 'AL'}
                  focalPoint={form.photoFocalPoint}
                  sizeClass="h-20 w-20"
                  ringClass="ring-2 ring-white border border-slate-300"
                  textSizeClass="text-xl"
                />
                <div className="flex-1 space-y-2 text-center sm:text-left">
                  <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Pilih Foto dari Media Library</span>
                    </button>
                    {form.photoMediaId && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, photoMediaId: null, photoUrl: null }))}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                  <select
                    value={form.photoFocalPoint}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, photoFocalPoint: e.target.value as ProfileFocalPoint }))
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  >
                    {PROFILE_FOCAL_POINTS.map((fp) => (
                      <option key={fp} value={fp}>
                        Fokus Foto: {PROFILE_FOCAL_POINT_LABELS[fp]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Nama Alumni *</label>
                <input
                  type="text"
                  value={form.alumniName}
                  onChange={(e) => setForm((p) => ({ ...p, alumniName: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tahun Angkatan *</label>
                  <input
                    type="number"
                    value={form.batchYear}
                    onChange={(e) => setForm((p) => ({ ...p, batchYear: Number(e.target.value) || 2020 }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tahun Kelulusan (Opsional)</label>
                  <input
                    type="number"
                    value={form.graduationYear}
                    onChange={(e) => setForm((p) => ({ ...p, graduationYear: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Kategori Pesan</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {ALUMNI_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Isi Pesan / Kenangan *</label>
                <textarea
                  rows={4}
                  value={form.message}
                  onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Urutan</label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={form.displayOrder}
                    onChange={(e) => setForm((p) => ({ ...p, displayOrder: Number(e.target.value) || 0 }))}
                    className="mt-1 w-24 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => setForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                  />
                  <span>Tandai Sorotan (Featured)</span>
                </label>
                <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isVisible}
                    onChange={(e) => setForm((p) => ({ ...p, isVisible: e.target.checked }))}
                  />
                  <span>Tampilkan</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                {editing ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave('DRAFT')}
                    className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave('DRAFT')}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                    >
                      Simpan Draf
                    </button>
                    {canPublish && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSave('PUBLISHED')}
                        className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                      >
                        Simpan & Terbitkan
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setRejectTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">
              Tolak Kiriman Alumni: {rejectTarget.alumniName}
            </h3>
            <textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Tuliskan alasan penolakan minimal 3 karakter..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={rejectNote.trim().length < 3}
                onClick={() => void handleModerate(rejectTarget, 'REJECT', rejectNote.trim())}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Tolak Kiriman
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">Hapus Kenangan Alumni?</h3>
            <p className="text-xs text-slate-600">
              Kiriman dari <strong>{deleteTarget.alumniName}</strong> akan dihapus dari CMS dan website publik.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(asset: MediaAssetItem) => {
          setForm((p) => ({ ...p, photoMediaId: asset.id, photoUrl: asset.publicUrl }));
        }}
      />
    </div>
  );
}

function StatBox({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'amber' | 'emerald';
}) {
  const color =
    tone === 'amber' ? 'text-amber-700' : tone === 'emerald' ? 'text-emerald-700' : 'text-[#0B1F3A]';
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}
