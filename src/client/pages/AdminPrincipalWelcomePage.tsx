import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Monitor,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import {
  PROFILE_FOCAL_POINT_LABELS,
  PROFILE_FOCAL_POINTS,
  type PrincipalWelcomeDetail,
  type ProfileFocalPoint,
} from '../../shared/phase102bTypes';
import { MediaPickerModal } from '../components/MediaPickerModal';
import { CircularPortrait, PrincipalWelcomeSection } from '../components/SchoolCommunitySections';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  PENDING_REVIEW: 'bg-amber-100 text-amber-800',
  PUBLISHED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-700',
  ARCHIVED: 'bg-slate-200 text-slate-600',
};

export function AdminPrincipalWelcomePage() {
  const { hasPermission } = useAuth();
  const { identity, reload: refreshIdentity } = usePublicIdentity();

  const canEdit =
    hasPermission('principal_welcome.edit') ||
    hasPermission('principal_welcome.publish') ||
    hasPermission('school_profile.manage');
  const canPublish =
    hasPermission('principal_welcome.publish') || hasPermission('school_profile.manage');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [form, setForm] = useState<{
    principalName: string;
    personTitle: string;
    titleId: string;
    contentId: string;
    titleEn: string;
    contentEn: string;
    closingSignature: string;
    mediaId: string | null;
    photoUrl: string | null;
    photoFocalPoint: ProfileFocalPoint;
    isActive: boolean;
    status: PrincipalWelcomeDetail['status'];
    rejectionReason: string | null;
  }>({
    principalName: '',
    personTitle: 'Kepala Sekolah',
    titleId: 'Sambutan Kepala Sekolah',
    contentId: '',
    titleEn: 'Principal Welcome Message',
    contentEn: '',
    closingSignature: '',
    mediaId: null,
    photoUrl: null,
    photoFocalPoint: 'top',
    isActive: true,
    status: 'DRAFT',
    rejectionReason: null,
  });

  const load = () => {
    setLoading(true);
    apiRequest<{ item: PrincipalWelcomeDetail }>('/api/v1/admin/principal-welcome')
      .then((res) => {
        const it = res.item;
        setForm({
          principalName: it.principalName || '',
          personTitle: it.personTitle || 'Kepala Sekolah',
          titleId: it.titleId || 'Sambutan Kepala Sekolah',
          contentId: it.contentId || '',
          titleEn: it.titleEn || '',
          contentEn: it.contentEn || '',
          closingSignature: it.closingSignature || '',
          mediaId: it.mediaId,
          photoUrl: it.photoUrl,
          photoFocalPoint: it.photoFocalPoint || 'top',
          isActive: it.isActive,
          status: it.status,
          rejectionReason: it.rejectionReason,
        });
      })
      .catch((err: unknown) => {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memuat Sambutan Kepala Sekolah.',
        });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (submitAction: 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'ARCHIVED') => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ item: PrincipalWelcomeDetail }>('/api/v1/admin/principal-welcome', {
        method: 'PUT',
        body: JSON.stringify({
          principalName: form.principalName.trim(),
          personTitle: form.personTitle.trim() || 'Kepala Sekolah',
          titleId: form.titleId.trim(),
          contentId: form.contentId.trim(),
          titleEn: form.titleEn.trim(),
          contentEn: form.contentEn.trim(),
          closingSignature: form.closingSignature.trim() || null,
          mediaId: form.mediaId,
          photoFocalPoint: form.photoFocalPoint,
          isActive: form.isActive,
          submitAction,
        }),
      });
      setForm((prev) => ({
        ...prev,
        status: res.item.status,
        photoUrl: res.item.photoUrl,
        rejectionReason: res.item.rejectionReason,
      }));
      refreshIdentity();
      setFeedback({
        type: 'ok',
        text:
          submitAction === 'PUBLISHED'
            ? 'Sambutan Kepala Sekolah berhasil diterbitkan dan disinkronkan dengan Identitas Sekolah.'
            : submitAction === 'PENDING_REVIEW'
              ? 'Sambutan Kepala Sekolah diajukan untuk peninjauan.'
              : 'Perubahan Sambutan Kepala Sekolah berhasil disimpan.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan Sambutan Kepala Sekolah.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Sambutan Kepala Sekolah</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola foto profil lingkaran, nama Kepala Sekolah (otomatis sinkron dengan Identitas Sekolah), dan teks sambutan resmi pada halaman utama.
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded-lg px-3 py-1 font-mono text-xs font-semibold ${
            STATUS_BADGE[form.status] || 'bg-slate-100 text-slate-700'
          }`}
        >
          Status: {form.status}
        </span>
      </div>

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

      {form.rejectionReason && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Catatan Peninjau:</strong> {form.rejectionReason}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Editor Column */}
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          {/* Circular Photo Picker */}
          <div className="flex flex-col items-center gap-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row">
            <CircularPortrait
              src={form.photoUrl}
              alt={form.principalName || 'Kepala Sekolah'}
              name={form.principalName || 'KS'}
              focalPoint={form.photoFocalPoint}
              sizeClass="h-28 w-28"
              ringClass="ring-4 ring-white border border-slate-300 shadow-sm"
              textSizeClass="text-2xl"
            />
            <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
              <p className="text-xs font-semibold text-slate-800">Foto Kepala Sekolah (Lingkaran 1:1)</p>
              <p className="text-[11px] text-slate-500">
                Pilih foto dari Media Library. Foto akan ditampilkan berbentuk lingkaran proporsional tanpa distorsi.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>{form.mediaId ? 'Ganti dari Media Library' : 'Pilih dari Media Library'}</span>
                </button>
                {form.mediaId && canEdit && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, mediaId: null, photoUrl: null }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Foto</span>
                  </button>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Titik Fokus Wajah</label>
                <select
                  disabled={!canEdit}
                  value={form.photoFocalPoint}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, photoFocalPoint: e.target.value as ProfileFocalPoint }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {PROFILE_FOCAL_POINTS.map((fp) => (
                    <option key={fp} value={fp}>
                      {PROFILE_FOCAL_POINT_LABELS[fp]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nama Kepala Sekolah <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.principalName}
                onChange={(e) => setForm((prev) => ({ ...prev, principalName: e.target.value }))}
                placeholder="Drs. H. Nama Kepala Sekolah, M.Pd."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Tersinkronisasi otomatis dengan Identitas Sekolah.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Jabatan</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.personTitle}
                onChange={(e) => setForm((prev) => ({ ...prev, personTitle: e.target.value }))}
                placeholder="Kepala Sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Judul Sambutan (Bahasa Indonesia) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={form.titleId}
              onChange={(e) => setForm((prev) => ({ ...prev, titleId: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Isi Sambutan (Bahasa Indonesia) <span className="text-red-600">*</span>
            </label>
            <textarea
              rows={6}
              disabled={!canEdit}
              value={form.contentId}
              onChange={(e) => setForm((prev) => ({ ...prev, contentId: e.target.value }))}
              placeholder="Assalamu'alaikum warahmatullahi wabarakatuh..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <p className="text-xs font-semibold text-slate-700">Terjemahan Bahasa Inggris (Opsional)</p>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Welcome Title (EN)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.titleEn}
                onChange={(e) => setForm((prev) => ({ ...prev, titleEn: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600">Welcome Message (EN)</label>
              <textarea
                rows={4}
                disabled={!canEdit}
                value={form.contentEn}
                onChange={(e) => setForm((prev) => ({ ...prev, contentEn: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Penutup / Nama Tanda Tangan (Opsional)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.closingSignature}
                onChange={(e) => setForm((prev) => ({ ...prev, closingSignature: e.target.value }))}
                placeholder="Kosongkan untuk menggunakan Nama Kepala Sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-end">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 w-full">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                />
                <span>Tampilkan Section di Halaman Utama</span>
              </label>
            </div>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('DRAFT')}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Simpan Draf
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave('PENDING_REVIEW')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Ajukan Publikasi</span>
              </button>
              {canPublish && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('PUBLISHED')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan & Terbitkan'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Live Desktop & Mobile Preview Column */}
        <div className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A]">
              <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
              <span>Pratinjau Langsung</span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                  previewDevice === 'desktop' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ${
                  previewDevice === 'mobile' ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mobile</span>
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-3">
            <div
              className={`mx-auto overflow-hidden rounded-xl border border-slate-200 bg-white transition-all ${
                previewDevice === 'mobile' ? 'max-w-[360px]' : 'w-full'
              }`}
            >
              <PrincipalWelcomeSection
                welcome={{
                  principalName: form.principalName || 'Nama Kepala Sekolah',
                  personTitle: form.personTitle || 'Kepala Sekolah',
                  title: form.titleId || 'Sambutan Kepala Sekolah',
                  content: form.contentId || 'Tuliskan sambutan resmi Kepala Sekolah di panel kiri untuk melihat pratinjau.',
                  closingSignature: form.closingSignature || null,
                  photoUrl: form.photoUrl,
                  photoFocalPoint: form.photoFocalPoint,
                }}
                locale="id"
                schoolName={identity?.school.schoolName}
                previewMode
              />
            </div>
          </div>
        </div>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(asset: MediaAssetItem) => {
          setForm((prev) => ({
            ...prev,
            mediaId: asset.id,
            photoUrl: asset.publicUrl,
          }));
        }}
      />
    </div>
  );
}
