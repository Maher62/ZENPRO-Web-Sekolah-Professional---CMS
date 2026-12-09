import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Image as ImageIcon,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import {
  PROFILE_FOCAL_POINT_LABELS,
  PROFILE_FOCAL_POINTS,
  type GtkCategoryItem,
  type GtkProfileItem,
  type GtkStaffType,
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

interface GtkSummary {
  totalCount: number;
  publishedCount: number;
  draftCount: number;
  pendingProfilesCount: number;
  pendingChangesCount: number;
  categoriesCount: number;
}

export function AdminGtkPage({ mode }: { mode: 'profiles' | 'categories' | 'pending' }) {
  const { user, hasPermission } = useAuth();

  const canCreate = hasPermission('gtk.create') || hasPermission('school_profile.manage');
  const canEditAll = hasPermission('gtk.edit_all') || hasPermission('school_profile.manage');
  const canEditOwn = hasPermission('gtk.edit_own');
  const canPublish = hasPermission('gtk.publish') || hasPermission('school_profile.manage');
  const canReview = hasPermission('gtk.review') || canPublish;
  const canDeleteAll = hasPermission('gtk.delete_all') || hasPermission('school_profile.manage');
  const canManageCategories = hasPermission('gtk.manage_categories') || hasPermission('school_profile.manage');

  const [summary, setSummary] = useState<GtkSummary | null>(null);
  const [profiles, setProfiles] = useState<GtkProfileItem[]>([]);
  const [myProfile, setMyProfile] = useState<GtkProfileItem | null>(null);
  const [categories, setCategories] = useState<GtkCategoryItem[]>([]);
  const [usersLookup, setUsersLookup] = useState<Array<{ id: string; email: string; fullName: string }>>([]);

  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'ALL' | GtkStaffType>('ALL');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Profile editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GtkProfileItem | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    staffType: 'TEACHER' as GtkStaffType,
    fullName: '',
    positionId: '',
    userId: '',
    department: '',
    subjectArea: '',
    nip: '',
    nuptk: '',
    photoMediaId: null as string | null,
    photoUrl: null as string | null,
    photoFocalPoint: 'top' as ProfileFocalPoint,
    bioId: '',
    messageId: '',
    messageEn: '',
    sortOrder: 0,
    isActive: true,
    isVisible: true,
  });

  // Category modal state
  const [catForm, setCatForm] = useState({
    id: '' as string,
    code: '',
    nameId: '',
    nameEn: '',
    staffType: 'TEACHER' as GtkStaffType,
    sortOrder: 10,
    isActive: true,
  });
  const [catModalOpen, setCatModalOpen] = useState(false);

  // Reject / Delete confirmation modal state
  const [rejectTarget, setRejectTarget] = useState<GtkProfileItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<GtkProfileItem | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (mode === 'pending') qs.set('pending', 'true');
      if (filterType !== 'ALL') qs.set('staffType', filterType);
      if (search.trim()) qs.set('search', search.trim());

      const [sumRes, catRes, profRes, myRes] = await Promise.all([
        apiRequest<GtkSummary>('/api/v1/admin/gtk/summary'),
        apiRequest<{ items: GtkCategoryItem[] }>('/api/v1/admin/gtk/categories'),
        apiRequest<{ items: GtkProfileItem[] }>(`/api/v1/admin/gtk/profiles?${qs.toString()}`),
        apiRequest<{ item: GtkProfileItem | null }>('/api/v1/admin/gtk/my-profile').catch(() => ({ item: null })),
      ]);

      setSummary(sumRes);
      setCategories(catRes.items || []);
      setProfiles(profRes.items || []);
      setMyProfile(myRes.item);

      if (canCreate || canEditAll) {
        apiRequest<{ items: Array<{ id: string; email: string; fullName: string }> }>(
          '/api/v1/admin/gtk/users-lookup'
        )
          .then((u) => setUsersLookup(u.items || []))
          .catch(() => {});
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat data GTK.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [mode, filterType]);

  const openCreateProfile = () => {
    setEditingItem(null);
    setForm({
      staffType: 'TEACHER',
      fullName: '',
      positionId: categories.find((c) => c.staffType === 'TEACHER')?.id || '',
      userId: '',
      department: '',
      subjectArea: '',
      nip: '',
      nuptk: '',
      photoMediaId: null,
      photoUrl: null,
      photoFocalPoint: 'top',
      bioId: '',
      messageId: '',
      messageEn: '',
      sortOrder: profiles.length + 1,
      isActive: true,
      isVisible: true,
    });
    setEditorOpen(true);
  };

  const openEditProfile = (item: GtkProfileItem) => {
    setEditingItem(item);
    const base = item.pendingChanges && !canEditAll ? item.pendingChanges : null;
    setForm({
      staffType: item.staffType,
      fullName: base?.fullName ?? item.fullName,
      positionId: (base?.positionId !== undefined ? base.positionId : item.positionId) || '',
      userId: item.userId || '',
      department: (base?.department !== undefined ? base.department : item.department) || '',
      subjectArea: (base?.subjectArea !== undefined ? base.subjectArea : item.subjectArea) || '',
      nip: item.nip || '',
      nuptk: item.nuptk || '',
      photoMediaId: base?.photoMediaId !== undefined ? base.photoMediaId : item.photoMediaId,
      photoUrl: base?.photoMediaId ? item.pendingPhotoUrl : item.photoUrl,
      photoFocalPoint: base?.photoFocalPoint ?? item.photoFocalPoint ?? 'top',
      bioId: (base?.bioId !== undefined ? base.bioId : item.bioId) || '',
      messageId: (base?.messageId !== undefined ? base.messageId : item.messageId) || '',
      messageEn: (base?.messageEn !== undefined ? base.messageEn : item.messageEn) || '',
      sortOrder: item.sortOrder,
      isActive: item.isActive,
      isVisible: item.isVisible,
    });
    setEditorOpen(true);
  };

  const handleSaveProfile = async (submitAction: 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED') => {
    setFeedback(null);
    setSaving(true);
    try {
      const payload = {
        staffType: form.staffType,
        fullName: form.fullName.trim(),
        positionId: form.positionId || null,
        userId: canEditAll ? form.userId || null : undefined,
        department: form.department.trim() || null,
        subjectArea: form.subjectArea.trim() || null,
        nip: canEditAll ? form.nip.trim() || null : undefined,
        nuptk: canEditAll ? form.nuptk.trim() || null : undefined,
        photoMediaId: form.photoMediaId,
        photoFocalPoint: form.photoFocalPoint,
        bioId: form.bioId.trim() || null,
        messageId: form.messageId.trim() || null,
        messageEn: form.messageEn.trim() || null,
        sortOrder: Number(form.sortOrder) || 0,
        isActive: form.isActive,
        isVisible: form.isVisible,
        submitAction,
      };

      if (editingItem) {
        const res = await apiRequest<{ mode?: string; message?: string }>(
          `/api/v1/admin/gtk/profiles/${editingItem.id}`,
          { method: 'PATCH', body: JSON.stringify(payload) }
        );
        setFeedback({
          type: 'ok',
          text:
            res.message ||
            (res.mode === 'PENDING_CHANGE_REQUEST'
              ? 'Perubahan profil Anda telah dikirim untuk moderasi. Profil publik saat ini tetap terjaga sampai disetujui.'
              : 'Profil GTK berhasil diperbarui.'),
        });
      } else {
        await apiRequest('/api/v1/admin/gtk/profiles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({
          type: 'ok',
          text:
            submitAction === 'PUBLISHED'
              ? 'Profil GTK baru berhasil dibuat dan diterbitkan.'
              : 'Profil GTK baru berhasil disimpan.',
        });
      }

      setEditorOpen(false);
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan profil GTK.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (
    item: GtkProfileItem,
    decision: 'APPROVE_PUBLISH' | 'REJECT' | 'ARCHIVE',
    reason?: string
  ) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/gtk/profiles/${item.id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      setFeedback({
        type: 'ok',
        text:
          decision === 'APPROVE_PUBLISH'
            ? `Profil ${item.fullName} disetujui dan diterbitkan ke website publik.`
            : decision === 'REJECT'
              ? `Pengajuan ${item.fullName} ditolak dengan catatan.`
              : `Profil ${item.fullName} diarsipkan.`,
      });
      setRejectTarget(null);
      setRejectReason('');
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses peninjauan.',
      });
    }
  };

  const handleDeleteProfile = async () => {
    if (!deleteTarget) return;
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/gtk/profiles/${deleteTarget.id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: `Profil ${deleteTarget.fullName} berhasil dihapus.` });
      setDeleteTarget(null);
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus profil GTK.',
      });
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const payload = {
        code: catForm.code.trim().toUpperCase(),
        nameId: catForm.nameId.trim(),
        nameEn: catForm.nameEn.trim() || catForm.nameId.trim(),
        staffType: catForm.staffType,
        sortOrder: Number(catForm.sortOrder) || 0,
        isActive: catForm.isActive,
      };
      if (catForm.id) {
        await apiRequest(`/api/v1/admin/gtk/categories/${catForm.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Kategori GTK diperbarui.' });
      } else {
        await apiRequest('/api/v1/admin/gtk/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Kategori GTK baru ditambahkan.' });
      }
      setCatModalOpen(false);
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan kategori GTK.',
      });
    }
  };

  const handleDeleteCategory = async (cat: GtkCategoryItem) => {
    setFeedback(null);
    try {
      await apiRequest(`/api/v1/admin/gtk/categories/${cat.id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: `Kategori ${cat.nameId} dihapus.` });
      await loadAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kategori masih digunakan atau gagal dihapus.',
      });
    }
  };

  const headingText =
    mode === 'categories'
      ? 'Kategori Guru & Tenaga Kependidikan (GTK)'
      : mode === 'pending'
        ? 'Pengajuan Perubahan & Moderasi Profil GTK'
        : 'Data Guru & Tenaga Kependidikan (GTK)';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">{headingText}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === 'categories'
              ? 'Atur kategori jabatan Guru dan Tenaga Kependidikan sesuai struktur sekolah Anda.'
              : mode === 'pending'
                ? 'Tinjau profil GTK baru atau pengajuan pembaruan profil dari guru sebelum tampil di website publik.'
                : 'Kelola profil lingkaran, jabatan, bidang ajar, serta pesan/kesan/harapan GTK. NIP dan NUPTK bersifat internal dan tidak ditampilkan ke publik.'}
          </p>
        </div>

        {mode === 'profiles' && canCreate && (
          <button
            type="button"
            onClick={openCreateProfile}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Profil GTK</span>
          </button>
        )}

        {mode === 'categories' && canManageCategories && (
          <button
            type="button"
            onClick={() => {
              setCatForm({
                id: '',
                code: '',
                nameId: '',
                nameEn: '',
                staffType: 'TEACHER',
                sortOrder: categories.length + 1,
                isActive: true,
              });
              setCatModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Kategori GTK</span>
          </button>
        )}
      </div>

      {/* Summary Strip */}
      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Total Profil GTK" value={summary.totalCount} />
          <StatCard label="Terbit di Website" value={summary.publishedCount} accent="emerald" />
          <StatCard
            label="Menunggu Moderasi"
            value={summary.pendingProfilesCount + summary.pendingChangesCount}
            accent="amber"
          />
          <StatCard label="Kategori GTK" value={summary.categoriesCount} />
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

      {/* Teacher / GTK Self-Profile Quick Card */}
      {mode === 'profiles' && myProfile && (canEditOwn || canEditAll) && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50/70 p-5">
          <div className="flex items-center gap-4">
            <CircularPortrait
              src={myProfile.photoUrl}
              alt={myProfile.fullName}
              name={myProfile.fullName}
              focalPoint={myProfile.photoFocalPoint}
              sizeClass="h-16 w-16"
              ringClass="ring-2 ring-white border border-blue-200"
              textSizeClass="text-lg"
            />
            <div>
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#1D4ED8]" />
                <span className="text-xs font-bold text-[#0B1F3A]">Profil GTK Saya ({myProfile.fullName})</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                {myProfile.changeStatus === 'PENDING_REVIEW'
                  ? 'Pengajuan pembaruan profil Anda sedang menunggu persetujuan Pengelola Konten.'
                  : 'Anda dapat memperbarui foto profil, bidang ajar, dan pesan/kesan Anda di sini.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openEditProfile(myProfile)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Perbarui Profil Saya</span>
          </button>
        </div>
      )}

      {/* CATEGORIES MODE */}
      {mode === 'categories' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Kategori (ID / EN)</th>
                  <th className="px-4 py-3">Kelompok</th>
                  <th className="px-4 py-3">Profil</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">{cat.code}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{cat.nameId}</p>
                      <p className="text-[11px] text-slate-500">{cat.nameEn}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          cat.staffType === 'TEACHER'
                            ? 'bg-blue-50 text-[#1D4ED8]'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {cat.staffType === 'TEACHER' ? 'Guru' : 'Tenaga Kependidikan'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">{cat.profilesCount}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          cat.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {cat.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManageCategories && (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCatForm({
                                id: cat.id,
                                code: cat.code,
                                nameId: cat.nameId,
                                nameEn: cat.nameEn,
                                staffType: cat.staffType,
                                sortOrder: cat.sortOrder,
                                isActive: cat.isActive,
                              });
                              setCatModalOpen(true);
                            }}
                            className="rounded border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCategory(cat)}
                            className="rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50"
                          >
                            Hapus
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* PROFILES & PENDING MODERATION MODE */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              {(['ALL', 'TEACHER', 'STAFF'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`rounded-md px-3 py-1 ${
                    filterType === t ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                  }`}
                >
                  {t === 'ALL' ? 'Semua' : t === 'TEACHER' ? 'Guru' : 'Tenaga Kependidikan'}
                </button>
              ))}
            </div>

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
                  placeholder="Cari nama / mapel..."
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
          ) : profiles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-600">
              {mode === 'pending'
                ? 'Tidak ada profil GTK atau pengajuan perubahan yang menunggu moderasi saat ini.'
                : 'Belum ada data GTK. Klik "Tambah Profil GTK" untuk menambahkan profil pertama.'}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {profiles.map((item) => {
                const isOwn = item.userId === user?.id;
                const canEditThis = canEditAll || (canEditOwn && isOwn);
                const hasPending = item.status === 'PENDING_REVIEW' || item.changeStatus === 'PENDING_REVIEW';

                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="flex items-start gap-4">
                        <CircularPortrait
                          src={item.photoUrl}
                          alt={item.fullName}
                          name={item.fullName}
                          focalPoint={item.photoFocalPoint}
                          sizeClass="h-16 w-16"
                          ringClass="ring-2 ring-slate-100 border border-slate-200"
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
                            {item.changeStatus === 'PENDING_REVIEW' && (
                              <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                                Perubahan Menunggu Review
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 truncate font-display text-base font-bold text-[#0B1F3A]">
                            {item.fullName}
                          </h3>
                          <p className="text-xs font-semibold text-[#1D4ED8]">
                            {item.positionNameId || (item.staffType === 'TEACHER' ? 'Guru' : 'Tenaga Kependidikan')}
                          </p>
                          {(item.subjectArea || item.department) && (
                            <p className="text-xs text-slate-500">
                              {[item.subjectArea, item.department].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          {item.linkedUserEmail && (
                            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                              Akun tertaut: {item.linkedUserEmail}
                            </p>
                          )}
                        </div>
                      </div>

                      {(item.messageId || item.bioId) && (
                        <p className="mt-3 line-clamp-3 rounded-lg bg-slate-50 px-3 py-2 text-xs italic text-slate-600">
                          “{item.messageId || item.bioId}”
                        </p>
                      )}

                      {/* Pending Changes Preview Box */}
                      {item.changeStatus === 'PENDING_REVIEW' && item.pendingChanges && (
                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
                          <p className="font-semibold">Pengajuan Pembaruan Profil:</p>
                          <div className="mt-2 flex items-start gap-3">
                            {item.pendingPhotoUrl && (
                              <CircularPortrait
                                src={item.pendingPhotoUrl}
                                alt="Foto baru"
                                name={item.pendingChanges.fullName || item.fullName}
                                focalPoint={item.pendingChanges.photoFocalPoint || item.photoFocalPoint}
                                sizeClass="h-12 w-12"
                                ringClass="ring-2 ring-amber-200"
                                textSizeClass="text-sm"
                              />
                            )}
                            <div className="space-y-1 text-[11px]">
                              {item.pendingChanges.fullName && <p>Nama: {item.pendingChanges.fullName}</p>}
                              {item.pendingChanges.subjectArea && <p>Bidang/Mapel: {item.pendingChanges.subjectArea}</p>}
                              {item.pendingChanges.messageId && (
                                <p className="italic">Pesan: “{item.pendingChanges.messageId}”</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {item.rejectionReason && (
                        <p className="mt-2 text-[11px] text-red-600">Catatan penolakan: {item.rejectionReason}</p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                      {canEditThis && (
                        <button
                          type="button"
                          onClick={() => openEditProfile(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      {canReview && hasPending && (
                        <>
                          {canPublish && (
                            <button
                              type="button"
                              onClick={() => void handleReview(item, 'APPROVE_PUBLISH')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Setujui & Terbitkan</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(item);
                              setRejectReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Tolak</span>
                          </button>
                        </>
                      )}
                      {canDeleteAll && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* GTK Profile Editor Modal */}
      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setEditorOpen(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>

            <h2 className="font-display text-lg font-bold text-[#0B1F3A]">
              {editingItem ? `Edit Profil GTK: ${editingItem.fullName}` : 'Tambah Profil GTK Baru'}
            </h2>
            {!canPublish && editingItem?.status === 'PUBLISHED' && (
              <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Profil ini sudah terbit. Perubahan Anda akan dikirim sebagai pengajuan moderasi tanpa menimpa tampilan publik sampai disetujui.
              </p>
            )}

            <div className="mt-4 space-y-4">
              {/* Circular Photo Selection */}
              <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row">
                <CircularPortrait
                  src={form.photoUrl}
                  alt={form.fullName || 'GTK'}
                  name={form.fullName || 'GT'}
                  focalPoint={form.photoFocalPoint}
                  sizeClass="h-24 w-24"
                  ringClass="ring-2 ring-white border border-slate-300"
                  textSizeClass="text-2xl"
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
                        onClick={() => setForm((prev) => ({ ...prev, photoMediaId: null, photoUrl: null }))}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                  <select
                    value={form.photoFocalPoint}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, photoFocalPoint: e.target.value as ProfileFocalPoint }))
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

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nama Lengkap *</label>
                  <input
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kelompok GTK</label>
                  <select
                    disabled={!canEditAll}
                    value={form.staffType}
                    onChange={(e) => setForm((prev) => ({ ...prev, staffType: e.target.value as GtkStaffType }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="TEACHER">Guru / Pendidik</option>
                    <option value="STAFF">Tenaga Kependidikan</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Jabatan / Kategori GTK</label>
                  <select
                    value={form.positionId}
                    onChange={(e) => setForm((prev) => ({ ...prev, positionId: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">-- Pilih Jabatan / Kategori --</option>
                    {categories
                      .filter((c) => c.isActive)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameId} ({c.staffType === 'TEACHER' ? 'Guru' : 'Tendik'})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Mata Pelajaran / Bidang Tugas</label>
                  <input
                    type="text"
                    value={form.subjectArea}
                    onChange={(e) => setForm((prev) => ({ ...prev, subjectArea: e.target.value }))}
                    placeholder="Misal: Teknik Komputer & Jaringan / Tata Usaha"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Unit / Program Keahlian (Opsional)</label>
                  <input
                    type="text"
                    value={form.department}
                    onChange={(e) => setForm((prev) => ({ ...prev, department: e.target.value }))}
                    placeholder="Misal: Produktif TKJ / Kesiswaan"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                {canEditAll && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Tautkan Akun CMS (Untuk Edit Mandiri)
                    </label>
                    <select
                      value={form.userId}
                      onChange={(e) => setForm((prev) => ({ ...prev, userId: e.target.value }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">-- Tidak Ditautkan --</option>
                      {usersLookup.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} ({u.email})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {canEditAll && (
                <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      NIP (Internal — Tidak Ditampilkan Publik)
                    </label>
                    <input
                      type="text"
                      value={form.nip}
                      onChange={(e) => setForm((prev) => ({ ...prev, nip: e.target.value }))}
                      className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      NUPTK (Internal — Tidak Ditampilkan Publik)
                    </label>
                    <input
                      type="text"
                      value={form.nuptk}
                      onChange={(e) => setForm((prev) => ({ ...prev, nuptk: e.target.value }))}
                      className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Pesan / Kesan / Harapan / Motivasi (Bahasa Indonesia)
                </label>
                <textarea
                  rows={3}
                  value={form.messageId}
                  onChange={(e) => setForm((prev) => ({ ...prev, messageId: e.target.value }))}
                  placeholder="Tuliskan pesan singkat, motivasi, atau harapan untuk siswa dan sekolah..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Message / Motivation (English — Opsional)
                </label>
                <textarea
                  rows={2}
                  value={form.messageEn}
                  onChange={(e) => setForm((prev) => ({ ...prev, messageEn: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {canEditAll && (
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Urutan Tampil</label>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={form.sortOrder}
                      onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: Number(e.target.value) || 0 }))}
                      className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                    />
                    <span>Status Aktif</span>
                  </label>
                  <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.isVisible}
                      onChange={(e) => setForm((prev) => ({ ...prev, isVisible: e.target.checked }))}
                    />
                    <span>Tampilkan di Publik</span>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                {!canPublish ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveProfile('PENDING_REVIEW')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{saving ? 'Mengirim...' : 'Ajukan untuk Moderasi'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveProfile('DRAFT')}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Simpan Draf
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveProfile('PUBLISHED')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>{saving ? 'Menyimpan...' : 'Simpan & Terbitkan'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setCatModalOpen(false)}
        >
          <form
            onSubmit={handleSaveCategory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-[#0B1F3A]">
              {catForm.id ? 'Edit Kategori GTK' : 'Tambah Kategori GTK'}
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kode (Huruf Besar/Underscore)</label>
              <input
                type="text"
                required
                value={catForm.code}
                onChange={(e) => setCatForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="GURU_PRODUKTIF"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nama Kategori (ID)</label>
              <input
                type="text"
                required
                value={catForm.nameId}
                onChange={(e) => setCatForm((p) => ({ ...p, nameId: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Category Name (EN)</label>
              <input
                type="text"
                required
                value={catForm.nameEn}
                onChange={(e) => setCatForm((p) => ({ ...p, nameEn: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kelompok</label>
                <select
                  value={catForm.staffType}
                  onChange={(e) => setCatForm((p) => ({ ...p, staffType: e.target.value as GtkStaffType }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="TEACHER">Guru</option>
                  <option value="STAFF">Tenaga Kependidikan</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Urutan</label>
                <input
                  type="number"
                  value={catForm.sortOrder}
                  onChange={(e) => setCatForm((p) => ({ ...p, sortOrder: Number(e.target.value) || 0 }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={catForm.isActive}
                onChange={(e) => setCatForm((p) => ({ ...p, isActive: e.target.checked }))}
              />
              <span>Kategori Aktif</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                Simpan Kategori
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Reason Modal */}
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
              Tolak Pengajuan: {rejectTarget.fullName}
            </h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Tuliskan catatan perbaikan minimal 3 karakter..."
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
                disabled={rejectReason.trim().length < 3}
                onClick={() => void handleReview(rejectTarget, 'REJECT', rejectReason.trim())}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Tolak Pengajuan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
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
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">Hapus Profil GTK?</h3>
            <p className="text-xs text-slate-600">
              Profil <strong>{deleteTarget.fullName}</strong> akan dihapus dari direktori publik dan CMS.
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
                onClick={() => void handleDeleteProfile()}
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
          setForm((prev) => ({ ...prev, photoMediaId: asset.id, photoUrl: asset.publicUrl }));
        }}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number;
  accent?: 'emerald' | 'amber';
}) {
  const numColor =
    accent === 'emerald'
      ? 'text-emerald-700'
      : accent === 'amber'
        ? 'text-amber-700'
        : 'text-[#0B1F3A]';
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${numColor}`}>{value}</p>
    </div>
  );
}
