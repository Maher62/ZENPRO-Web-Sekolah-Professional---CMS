import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderHeart,
  Plus,
  Send,
  Share2,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  MultimediaStatus,
  MultimediaVideoItem,
  SocialMediaPostItem,
  SocialPreviewResponse,
  YouTubePreviewResponse,
} from '../../shared/multimediaTypes';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

type MultimediaPageMode = 'videos' | 'social' | 'mine' | 'pending';

interface MultimediaSummary {
  pendingVideos: number;
  pendingSocial: number;
  myVideos: number;
  mySocial: number;
}

const STATUS_META: Record<MultimediaStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Draft', className: 'border-slate-300 bg-slate-100 text-slate-700' },
  PENDING_REVIEW: {
    label: 'Menunggu Persetujuan',
    className: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  PUBLISHED: {
    label: 'Terbit',
    className: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
  REJECTED: { label: 'Perlu Revisi', className: 'border-red-300 bg-red-50 text-red-700' },
  ARCHIVED: { label: 'Diarsipkan', className: 'border-slate-300 bg-slate-200 text-slate-600' },
};

const VIDEO_CATEGORIES = [
  'Kegiatan Sekolah',
  'Profil Sekolah',
  'Prestasi Siswa',
  'Pembelajaran & Praktik',
  'Ekstrakurikuler',
  'PPDB / SPMB',
];

const SOCIAL_CATEGORIES = [
  'Aktivitas Sekolah',
  'Prestasi',
  'Pengumuman Singkat',
  'Karya Siswa',
  'Agenda Kegiatan',
];

export function AdminMultimediaPage({ mode }: { mode: MultimediaPageMode }) {
  const { user, hasPermission } = useAuth();

  const [videos, setVideos] = useState<MultimediaVideoItem[]>([]);
  const [socials, setSocials] = useState<SocialMediaPostItem[]>([]);
  const [summary, setSummary] = useState<MultimediaSummary>({
    pendingVideos: 0,
    pendingSocial: 0,
    myVideos: 0,
    mySocial: 0,
  });
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Video form state
  const [showVideoForm, setShowVideoForm] = useState(false);
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [videoDesc, setVideoDesc] = useState('');
  const [videoCategory, setVideoCategory] = useState('Kegiatan Sekolah');
  const [videoOrder, setVideoOrder] = useState(0);
  const [videoFeatured, setVideoFeatured] = useState(false);
  const [videoVisible, setVideoVisible] = useState(true);
  const [videoPreview, setVideoPreview] = useState<YouTubePreviewResponse | null>(null);
  const [videoPreviewLoading, setVideoPreviewLoading] = useState(false);
  const [videoSaving, setVideoSaving] = useState(false);

  // Social form state
  const [showSocialForm, setShowSocialForm] = useState(false);
  const [editingSocialId, setEditingSocialId] = useState<string | null>(null);
  const [socialUrl, setSocialUrl] = useState('');
  const [socialTitle, setSocialTitle] = useState('');
  const [socialCaption, setSocialCaption] = useState('');
  const [socialCategory, setSocialCategory] = useState('Aktivitas Sekolah');
  const [socialOrder, setSocialOrder] = useState(0);
  const [socialFeatured, setSocialFeatured] = useState(false);
  const [socialVisible, setSocialVisible] = useState(true);
  const [socialPreview, setSocialPreview] = useState<SocialPreviewResponse | null>(null);
  const [socialPreviewLoading, setSocialPreviewLoading] = useState(false);
  const [socialSaving, setSocialSaving] = useState(false);

  // Modals (Reject & Delete)
  const [rejectTarget, setRejectTarget] = useState<{
    kind: 'video' | 'social';
    id: string;
    title: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'video' | 'social';
    id: string;
    title: string;
  } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const canViewVideo = hasPermission('multimedia.view');
  const canCreateVideo = hasPermission('multimedia.create');
  const canEditOwnVideo = hasPermission('multimedia.edit_own');
  const canEditAllVideo = hasPermission('multimedia.edit_all');
  const canDeleteOwnVideo = hasPermission('multimedia.delete_own');
  const canDeleteAllVideo = hasPermission('multimedia.delete_all');
  const canReviewVideo = hasPermission('multimedia.review') || hasPermission('multimedia.publish');
  const canPublishVideo = hasPermission('multimedia.publish');
  const canManageVideoOrder = hasPermission('multimedia.manage_order');
  const canManageVideoFeatured = hasPermission('multimedia.manage_featured');

  const canViewSocial = hasPermission('social_media.view');
  const canCreateSocial = hasPermission('social_media.create');
  const canEditOwnSocial = hasPermission('social_media.edit_own');
  const canEditAllSocial = hasPermission('social_media.edit_all');
  const canDeleteOwnSocial = hasPermission('social_media.delete_own');
  const canDeleteAllSocial = hasPermission('social_media.delete_all');
  const canReviewSocial = hasPermission('social_media.review') || hasPermission('social_media.publish');
  const canPublishSocial = hasPermission('social_media.publish');
  const canManageSocialOrder = hasPermission('social_media.manage_order');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const scopeParam = mode === 'mine' ? 'mine' : mode === 'pending' ? 'pending' : 'all';
      const tasks: Promise<void>[] = [
        apiRequest<MultimediaSummary>('/api/v1/admin/multimedia/summary')
          .then((res) => setSummary(res))
          .catch(() => {}),
      ];

      const needVideos =
        (mode === 'videos' && canViewVideo) ||
        (mode === 'mine' && canViewVideo) ||
        (mode === 'pending' && canReviewVideo && canViewVideo);

      const needSocial =
        (mode === 'social' && canViewSocial) ||
        (mode === 'mine' && canViewSocial) ||
        (mode === 'pending' && canReviewSocial && canViewSocial);

      if (needVideos) {
        tasks.push(
          apiRequest<{ items: MultimediaVideoItem[] }>(
            `/api/v1/admin/multimedia/videos?scope=${scopeParam}`
          ).then((res) => setVideos(res.items || []))
        );
      } else {
        setVideos([]);
      }

      if (needSocial) {
        tasks.push(
          apiRequest<{ items: SocialMediaPostItem[] }>(
            `/api/v1/admin/multimedia/social?scope=${scopeParam}`
          ).then((res) => setSocials(res.items || []))
        );
      } else {
        setSocials([]);
      }

      await Promise.all(tasks);
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat data multimedia.',
      });
    } finally {
      setLoading(false);
    }
  }, [mode, canViewVideo, canViewSocial, canReviewVideo, canReviewSocial]);

  useEffect(() => {
    const titleMap: Record<MultimediaPageMode, string> = {
      videos: 'Video YouTube — Multimedia CMS',
      social: 'Social Media — Multimedia CMS',
      mine: 'Konten Saya — Multimedia CMS',
      pending: 'Menunggu Persetujuan — Multimedia CMS',
    };
    document.title = titleMap[mode];
    setStatusFilter('ALL');
    void loadData();
  }, [mode, loadData]);

  // Video Form Helpers
  const resetVideoForm = () => {
    setEditingVideoId(null);
    setVideoUrl('');
    setVideoTitle('');
    setVideoDesc('');
    setVideoCategory('Kegiatan Sekolah');
    setVideoOrder(0);
    setVideoFeatured(false);
    setVideoVisible(true);
    setVideoPreview(null);
    setShowVideoForm(false);
  };

  const openEditVideo = (v: MultimediaVideoItem) => {
    setEditingVideoId(v.id);
    setVideoUrl(v.youtubeUrl);
    setVideoTitle(v.title);
    setVideoDesc(v.description);
    setVideoCategory(v.category);
    setVideoOrder(v.displayOrder);
    setVideoFeatured(v.isFeatured);
    setVideoVisible(v.isVisible);
    setVideoPreview({
      valid: true,
      videoId: v.videoId,
      contentType: 'VIDEO',
      canonicalUrl: v.youtubeUrl,
      embedUrl: v.embedUrl,
      thumbnailUrl: v.thumbnailUrl || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
      suggestedTitle: v.title,
      authorName: v.authorName,
      embedAvailable: v.embedAvailable,
      metadataStatus: v.embedAvailable ? 'OEMBED_VERIFIED' : 'FALLBACK_BASIC',
      fallbackNotice: v.embedAvailable
        ? null
        : 'Video ini disimpan dalam mode fallback dan akan diarahkan ke tautan YouTube asli.',
    });
    setShowVideoForm(true);
    setShowSocialForm(false);
  };

  const handlePreviewVideo = async () => {
    if (!videoUrl.trim()) {
      setBanner({ kind: 'err', text: 'Tempel link video YouTube terlebih dahulu.' });
      return;
    }
    setVideoPreviewLoading(true);
    setBanner(null);
    try {
      const data = await apiRequest<YouTubePreviewResponse>('/api/v1/admin/multimedia/videos/preview', {
        method: 'POST',
        body: JSON.stringify({ url: videoUrl.trim() }),
      });
      setVideoPreview(data);
      if (!videoTitle.trim() && data.suggestedTitle) {
        setVideoTitle(data.suggestedTitle);
      }
    } catch (err) {
      setVideoPreview(null);
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Link YouTube tidak valid.',
      });
    } finally {
      setVideoPreviewLoading(false);
    }
  };

  const handleSaveVideo = async (submitAction: 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED') => {
    if (!videoUrl.trim() || !videoTitle.trim()) {
      setBanner({ kind: 'err', text: 'Link YouTube dan judul video wajib diisi.' });
      return;
    }
    setVideoSaving(true);
    setBanner(null);
    try {
      if (editingVideoId) {
        const payload: Record<string, unknown> = {
          youtubeUrl: videoUrl.trim(),
          title: videoTitle.trim(),
          description: videoDesc.trim(),
          category: videoCategory.trim() || 'Kegiatan Sekolah',
          thumbnailUrl: videoPreview?.thumbnailUrl || undefined,
          embedAvailable: videoPreview ? videoPreview.embedAvailable : true,
        };
        if (canManageVideoOrder) {
          payload.displayOrder = videoOrder;
          payload.isVisible = videoVisible;
        }
        if (canManageVideoFeatured) {
          payload.isFeatured = videoFeatured;
        }
        await apiRequest(`/api/v1/admin/multimedia/videos/${editingVideoId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (submitAction === 'PENDING_REVIEW') {
          await apiRequest(`/api/v1/admin/multimedia/videos/${editingVideoId}/submit`, {
            method: 'POST',
          });
        } else if (submitAction === 'PUBLISHED' && canPublishVideo) {
          await apiRequest(`/api/v1/admin/multimedia/videos/${editingVideoId}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
          });
        }
        setBanner({ kind: 'ok', text: 'Perubahan video YouTube berhasil disimpan.' });
      } else {
        await apiRequest('/api/v1/admin/multimedia/videos', {
          method: 'POST',
          body: JSON.stringify({
            youtubeUrl: videoUrl.trim(),
            title: videoTitle.trim(),
            description: videoDesc.trim(),
            category: videoCategory.trim() || 'Kegiatan Sekolah',
            thumbnailUrl: videoPreview?.thumbnailUrl || undefined,
            submitAction,
            displayOrder: canManageVideoOrder ? videoOrder : 0,
            isFeatured: canManageVideoFeatured ? videoFeatured : false,
            isVisible: canManageVideoOrder || canPublishVideo ? videoVisible : true,
            embedAvailable: videoPreview ? videoPreview.embedAvailable : true,
          }),
        });
        setBanner({
          kind: 'ok',
          text:
            submitAction === 'PUBLISHED'
              ? 'Video YouTube berhasil diterbitkan ke halaman publik.'
              : submitAction === 'PENDING_REVIEW'
                ? 'Video berhasil diajukan dan menunggu persetujuan pengelola konten.'
                : 'Video YouTube disimpan sebagai draft.',
        });
      }
      resetVideoForm();
      await loadData();
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan video YouTube.',
      });
    } finally {
      setVideoSaving(false);
    }
  };

  // Social Form Helpers
  const resetSocialForm = () => {
    setEditingSocialId(null);
    setSocialUrl('');
    setSocialTitle('');
    setSocialCaption('');
    setSocialCategory('Aktivitas Sekolah');
    setSocialOrder(0);
    setSocialFeatured(false);
    setSocialVisible(true);
    setSocialPreview(null);
    setShowSocialForm(false);
  };

  const openEditSocial = (s: SocialMediaPostItem) => {
    setEditingSocialId(s.id);
    setSocialUrl(s.originalUrl);
    setSocialTitle(s.title);
    setSocialCaption(s.caption);
    setSocialCategory(s.category);
    setSocialOrder(s.displayOrder);
    setSocialFeatured(s.isFeatured);
    setSocialVisible(s.isVisible);
    setSocialPreview({
      valid: true,
      platform: s.platform,
      platformLabel: s.platformLabel,
      contentType: s.contentType,
      canonicalUrl: s.originalUrl,
      embedUrl: s.embedUrl,
      externalId: null,
      suggestedTitle: s.title,
      suggestedCaption: s.caption,
      authorName: s.authorName,
      thumbnailUrl: s.thumbnailUrl,
      embedAvailable: s.embedAvailable,
      metadataStatus: s.embedAvailable ? 'OFFICIAL_EMBED_READY' : 'FALLBACK_ONLY',
      fallbackNotice: s.embedAvailable
        ? null
        : 'Tautan ini menggunakan tampilan kartu ringkasan dengan tombol buka postingan asli.',
    });
    setShowSocialForm(true);
    setShowVideoForm(false);
  };

  const handlePreviewSocial = async () => {
    if (!socialUrl.trim()) {
      setBanner({ kind: 'err', text: 'Tempel link postingan media sosial terlebih dahulu.' });
      return;
    }
    setSocialPreviewLoading(true);
    setBanner(null);
    try {
      const data = await apiRequest<SocialPreviewResponse>('/api/v1/admin/multimedia/social/preview', {
        method: 'POST',
        body: JSON.stringify({ url: socialUrl.trim() }),
      });
      setSocialPreview(data);
      if (!socialTitle.trim() && data.suggestedTitle) {
        setSocialTitle(data.suggestedTitle);
      }
      if (!socialCaption.trim() && data.suggestedCaption) {
        setSocialCaption(data.suggestedCaption);
      }
    } catch (err) {
      setSocialPreview(null);
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Link media sosial tidak didukung.',
      });
    } finally {
      setSocialPreviewLoading(false);
    }
  };

  const handleSaveSocial = async (submitAction: 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED') => {
    if (!socialUrl.trim() || !socialTitle.trim()) {
      setBanner({ kind: 'err', text: 'Link postingan dan judul wajib diisi.' });
      return;
    }
    setSocialSaving(true);
    setBanner(null);
    try {
      if (editingSocialId) {
        const payload: Record<string, unknown> = {
          originalUrl: socialUrl.trim(),
          title: socialTitle.trim(),
          caption: socialCaption.trim(),
          category: socialCategory.trim() || 'Aktivitas Sekolah',
          thumbnailUrl: socialPreview?.thumbnailUrl || undefined,
          embedAvailable: socialPreview ? socialPreview.embedAvailable : true,
        };
        if (canManageSocialOrder) {
          payload.displayOrder = socialOrder;
          payload.isFeatured = socialFeatured;
          payload.isVisible = socialVisible;
        }
        await apiRequest(`/api/v1/admin/multimedia/social/${editingSocialId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (submitAction === 'PENDING_REVIEW') {
          await apiRequest(`/api/v1/admin/multimedia/social/${editingSocialId}/submit`, {
            method: 'POST',
          });
        } else if (submitAction === 'PUBLISHED' && canPublishSocial) {
          await apiRequest(`/api/v1/admin/multimedia/social/${editingSocialId}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision: 'APPROVE_PUBLISH' }),
          });
        }
        setBanner({ kind: 'ok', text: 'Perubahan postingan media sosial berhasil disimpan.' });
      } else {
        await apiRequest('/api/v1/admin/multimedia/social', {
          method: 'POST',
          body: JSON.stringify({
            originalUrl: socialUrl.trim(),
            title: socialTitle.trim(),
            caption: socialCaption.trim(),
            category: socialCategory.trim() || 'Aktivitas Sekolah',
            thumbnailUrl: socialPreview?.thumbnailUrl || undefined,
            submitAction,
            displayOrder: canManageSocialOrder ? socialOrder : 0,
            isFeatured: canManageSocialOrder ? socialFeatured : false,
            isVisible: canManageSocialOrder || canPublishSocial ? socialVisible : true,
            embedAvailable: socialPreview ? socialPreview.embedAvailable : true,
          }),
        });
        setBanner({
          kind: 'ok',
          text:
            submitAction === 'PUBLISHED'
              ? 'Postingan media sosial berhasil diterbitkan ke website publik.'
              : submitAction === 'PENDING_REVIEW'
                ? 'Postingan diajukan dan menunggu persetujuan pengelola konten.'
                : 'Postingan disimpan sebagai draft.',
        });
      }
      resetSocialForm();
      await loadData();
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan postingan media sosial.',
      });
    } finally {
      setSocialSaving(false);
    }
  };

  // Workflow Actions
  const handleSubmitForReview = async (kind: 'video' | 'social', id: string) => {
    setBusyActionId(id);
    setBanner(null);
    try {
      const seg = kind === 'video' ? 'videos' : 'social';
      await apiRequest(`/api/v1/admin/multimedia/${seg}/${id}/submit`, { method: 'POST' });
      setBanner({ kind: 'ok', text: 'Konten berhasil diajukan untuk persetujuan.' });
      await loadData();
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal mengajukan konten.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleReviewDecision = async (
    kind: 'video' | 'social',
    id: string,
    decision: 'APPROVE_PUBLISH' | 'REJECT' | 'ARCHIVE' | 'RESTORE_DRAFT',
    reason = ''
  ) => {
    setBusyActionId(id);
    setBanner(null);
    try {
      const seg = kind === 'video' ? 'videos' : 'social';
      await apiRequest(`/api/v1/admin/multimedia/${seg}/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, rejectionReason: reason }),
      });
      setBanner({
        kind: 'ok',
        text:
          decision === 'APPROVE_PUBLISH'
            ? 'Konten disetujui dan diterbitkan ke halaman publik.'
            : decision === 'REJECT'
              ? 'Konten dikembalikan ke kontributor beserta catatan revisi.'
              : decision === 'ARCHIVE'
                ? 'Konten berhasil diarsipkan dari halaman publik.'
                : 'Konten dikembalikan ke status draft.',
      });
      setRejectTarget(null);
      setRejectReason('');
      await loadData();
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal memproses persetujuan.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleQuickFlag = async (
    kind: 'video' | 'social',
    id: string,
    patch: Record<string, unknown>
  ) => {
    setBusyActionId(id);
    setBanner(null);
    try {
      const seg = kind === 'video' ? 'videos' : 'social';
      await apiRequest(`/api/v1/admin/multimedia/${seg}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadData();
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal memperbarui pengaturan.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyActionId(deleteTarget.id);
    setBanner(null);
    try {
      const seg = deleteTarget.kind === 'video' ? 'videos' : 'social';
      await apiRequest(`/api/v1/admin/multimedia/${seg}/${deleteTarget.id}`, { method: 'DELETE' });
      setBanner({ kind: 'ok', text: `"${deleteTarget.title}" berhasil dihapus.` });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'Gagal menghapus konten.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const canEditVideoItem = (v: MultimediaVideoItem) => {
    if (canEditAllVideo) return true;
    return canEditOwnVideo && v.authorId === user?.id && v.status !== 'PUBLISHED';
  };
  const canDeleteVideoItem = (v: MultimediaVideoItem) => {
    if (canDeleteAllVideo) return true;
    return canDeleteOwnVideo && v.authorId === user?.id && v.status !== 'PUBLISHED';
  };
  const canEditSocialItem = (s: SocialMediaPostItem) => {
    if (canEditAllSocial) return true;
    return canEditOwnSocial && s.authorId === user?.id && s.status !== 'PUBLISHED';
  };
  const canDeleteSocialItem = (s: SocialMediaPostItem) => {
    if (canDeleteAllSocial) return true;
    return canDeleteOwnSocial && s.authorId === user?.id && s.status !== 'PUBLISHED';
  };

  const filteredVideos = videos.filter((v) =>
    statusFilter === 'ALL' ? true : v.status === statusFilter
  );
  const filteredSocials = socials.filter((s) =>
    statusFilter === 'ALL' ? true : s.status === statusFilter
  );

  const totalPending = summary.pendingVideos + summary.pendingSocial;

  const headingInfo: Record<MultimediaPageMode, { title: string; subtitle: string }> = {
    videos: {
      title: 'Video YouTube Sekolah',
      subtitle:
        'Cukup tempel link YouTube resmi sekolah untuk menampilkan video kegiatan di website tanpa menulis kode apa pun.',
    },
    social: {
      title: 'Postingan Media Sosial Sekolah',
      subtitle:
        'Tampilkan pratinjau postingan Instagram, Facebook, TikTok, dan X resmi sekolah hanya dengan menempelkan tautan.',
    },
    mine: {
      title: 'Konten Multimedia Saya',
      subtitle:
        'Daftar video YouTube dan postingan media sosial yang Anda buat, lengkap dengan status peninjauan dan catatan revisi.',
    },
    pending: {
      title: 'Antrean Persetujuan Multimedia',
      subtitle:
        'Tinjau kiriman video YouTube dan postingan media sosial dari guru atau kontributor sebelum diterbitkan ke halaman publik.',
    },
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Sub-Navigation */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
            {headingInfo[mode].title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{headingInfo[mode].subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(mode === 'videos' || mode === 'mine') && canCreateVideo && (
            <button
              type="button"
              onClick={() => {
                resetVideoForm();
                setShowVideoForm(true);
                setShowSocialForm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#132F55]"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Video YouTube</span>
            </button>
          )}
          {(mode === 'social' || mode === 'mine') && canCreateSocial && (
            <button
              type="button"
              onClick={() => {
                resetSocialForm();
                setShowSocialForm(true);
                setShowVideoForm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Postingan Social Media</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 text-xs font-semibold">
        {canViewVideo && (
          <Link
            to="/admin/multimedia/videos"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
              mode === 'videos'
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>Video YouTube</span>
          </Link>
        )}
        {canViewSocial && (
          <Link
            to="/admin/multimedia/social"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
              mode === 'social'
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Social Media</span>
          </Link>
        )}
        <Link
          to="/admin/multimedia/mine"
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
            mode === 'mine'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <FolderHeart className="h-3.5 w-3.5" />
          <span>Konten Saya ({summary.myVideos + summary.mySocial})</span>
        </Link>
        {(canReviewVideo || canReviewSocial) && (
          <Link
            to="/admin/multimedia/pending"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
              mode === 'pending'
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            <span>Menunggu Persetujuan</span>
            {totalPending > 0 && (
              <span className="ml-1 rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950">
                {totalPending}
              </span>
            )}
          </Link>
        )}
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.kind === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} aria-label="Tutup pesan">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* YOUTUBE FORM PANEL */}
      {showVideoForm && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                {editingVideoId ? 'Edit Video YouTube' : 'Tambah Video YouTube Baru'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Mendukung tautan youtube.com/watch, youtu.be, youtube.com/shorts, dan youtube.com/embed.
              </p>
            </div>
            <button
              type="button"
              onClick={resetVideoForm}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tempel Link Video YouTube *
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={videoPreviewLoading}
                    onClick={() => void handlePreviewVideo()}
                    className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {videoPreviewLoading ? 'Memeriksa...' : 'Lihat Preview'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Judul Video *</label>
                <input
                  type="text"
                  value={videoTitle}
                  onChange={(e) => setVideoTitle(e.target.value)}
                  placeholder="Contoh: Dokumentasi Praktik Kejuruan Tahun 2026"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Deskripsi Singkat</label>
                <textarea
                  rows={3}
                  value={videoDesc}
                  onChange={(e) => setVideoDesc(e.target.value)}
                  placeholder="Jelaskan secara ringkas isi kegiatan pada video ini..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kategori Kegiatan</label>
                  <select
                    value={VIDEO_CATEGORIES.includes(videoCategory) ? videoCategory : 'Kegiatan Sekolah'}
                    onChange={(e) => setVideoCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {VIDEO_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {canManageVideoOrder && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Urutan Tampil</label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={videoOrder}
                      onChange={(e) => setVideoOrder(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                )}
              </div>

              {(canManageVideoFeatured || canManageVideoOrder) && (
                <div className="flex flex-wrap gap-5 pt-1">
                  {canManageVideoFeatured && (
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={videoFeatured}
                        onChange={(e) => setVideoFeatured(e.target.checked)}
                      />
                      <span>Jadikan Video Pilihan (Featured)</span>
                    </label>
                  )}
                  {canManageVideoOrder && (
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={videoVisible}
                        onChange={(e) => setVideoVisible(e.target.checked)}
                      />
                      <span>Tampilkan di Halaman Publik</span>
                    </label>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={videoSaving}
                  onClick={() => void handleSaveVideo('DRAFT')}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  disabled={videoSaving}
                  onClick={() => void handleSaveVideo('PENDING_REVIEW')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Ajukan Publikasi</span>
                </button>
                {canPublishVideo && (
                  <button
                    type="button"
                    disabled={videoSaving}
                    onClick={() => void handleSaveVideo('PUBLISHED')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132F55] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Terbitkan Sekarang</span>
                  </button>
                )}
              </div>
            </div>

            {/* Live Video Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Preview Sebelum Disimpan
                </p>
                {videoPreview ? (
                  <div className="mt-3 space-y-3">
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                      <img
                        src={videoPreview.thumbnailUrl}
                        alt={videoTitle || videoPreview.suggestedTitle}
                        className="aspect-video w-full object-cover"
                      />
                    </div>
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-slate-900">
                        {videoTitle || videoPreview.suggestedTitle}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        ID Video: {videoPreview.videoId} · Mode Privasi YouTube Aktif
                      </p>
                      {videoPreview.authorName && (
                        <p className="text-[11px] text-slate-600">Kanal: {videoPreview.authorName}</p>
                      )}
                      {videoPreview.fallbackNotice && (
                        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                          {videoPreview.fallbackNotice}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex aspect-video flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-4 text-center text-xs text-slate-500">
                    <Film className="h-8 w-8 text-slate-300" />
                    <p className="mt-2">
                      Tempel link YouTube lalu klik <strong>Lihat Preview</strong> untuk memastikan video valid.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SOCIAL MEDIA FORM PANEL */}
      {showSocialForm && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                {editingSocialId ? 'Edit Postingan Media Sosial' : 'Tambah Postingan Media Sosial'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Mendukung tautan publik dari Instagram (Post/Reels), Facebook (Post/Video), TikTok, dan X (Twitter).
              </p>
            </div>
            <button
              type="button"
              onClick={resetSocialForm}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tempel Link Postingan Media Sosial *
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="url"
                    value={socialUrl}
                    onChange={(e) => setSocialUrl(e.target.value)}
                    placeholder="https://www.instagram.com/p/... atau TikTok / Facebook / X"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={socialPreviewLoading}
                    onClick={() => void handlePreviewSocial()}
                    className="shrink-0 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {socialPreviewLoading ? 'Memeriksa...' : 'Lihat Preview'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Judul Postingan *</label>
                <input
                  type="text"
                  value={socialTitle}
                  onChange={(e) => setSocialTitle(e.target.value)}
                  placeholder="Contoh: Prestasi Lomba Kompetensi Siswa Tingkat Kabupaten"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Keterangan / Ringkasan
                </label>
                <textarea
                  rows={3}
                  value={socialCaption}
                  onChange={(e) => setSocialCaption(e.target.value)}
                  placeholder="Tulis ringkasan singkat agar pengunjung tetap mendapat informasi lengkap..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kategori</label>
                  <select
                    value={SOCIAL_CATEGORIES.includes(socialCategory) ? socialCategory : 'Aktivitas Sekolah'}
                    onChange={(e) => setSocialCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {SOCIAL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {canManageSocialOrder && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Urutan Tampil</label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={socialOrder}
                      onChange={(e) => setSocialOrder(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                )}
              </div>

              {canManageSocialOrder && (
                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={socialFeatured}
                      onChange={(e) => setSocialFeatured(e.target.checked)}
                    />
                    <span>Jadikan Sorotan Utama (Featured)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={socialVisible}
                      onChange={(e) => setSocialVisible(e.target.checked)}
                    />
                    <span>Tampilkan di Halaman Publik</span>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={socialSaving}
                  onClick={() => void handleSaveSocial('DRAFT')}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Simpan Draft
                </button>
                <button
                  type="button"
                  disabled={socialSaving}
                  onClick={() => void handleSaveSocial('PENDING_REVIEW')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Ajukan Publikasi</span>
                </button>
                {canPublishSocial && (
                  <button
                    type="button"
                    disabled={socialSaving}
                    onClick={() => void handleSaveSocial('PUBLISHED')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132F55] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Terbitkan Sekarang</span>
                  </button>
                )}
              </div>
            </div>

            {/* Live Social Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Preview Sebelum Disimpan
                </p>
                {socialPreview ? (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1D4ED8]">
                        {socialPreview.platformLabel} · {socialPreview.contentType}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {socialPreview.embedAvailable ? 'Pratinjau Resmi Siap' : 'Mode Kartu Fallback'}
                      </span>
                    </div>
                    {socialPreview.thumbnailUrl && (
                      <img
                        src={socialPreview.thumbnailUrl}
                        alt={socialTitle || socialPreview.suggestedTitle}
                        className="aspect-[16/10] w-full rounded-lg border border-slate-200 object-cover"
                      />
                    )}
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-slate-900">
                        {socialTitle || socialPreview.suggestedTitle}
                      </p>
                      {(socialCaption || socialPreview.suggestedCaption) && (
                        <p className="line-clamp-3 text-slate-600">
                          {socialCaption || socialPreview.suggestedCaption}
                        </p>
                      )}
                      {socialPreview.fallbackNotice && (
                        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
                          {socialPreview.fallbackNotice}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex aspect-[16/10] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-4 text-center text-xs text-slate-500">
                    <Sparkles className="h-8 w-8 text-slate-300" />
                    <p className="mt-2">
                      Tempel link Instagram, Facebook, TikTok, atau X lalu klik <strong>Lihat Preview</strong>.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Status Filter (for Videos, Social, and Mine) */}
      {mode !== 'pending' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-500">Filter Status:</span>
          {(['ALL', 'DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md border px-2.5 py-1 font-medium transition-colors ${
                  statusFilter === st
                    ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {st === 'ALL' ? 'Semua' : STATUS_META[st].label}
              </button>
            )
          )}
        </div>
      )}

      {loading ? (
        <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : (
        <div className="space-y-8">
          {/* VIDEOS LIST */}
          {(mode === 'videos' || mode === 'mine' || mode === 'pending') && (
            <section className="space-y-3">
              {(mode === 'mine' || mode === 'pending') && (
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
                  <Film className="h-4 w-4 text-[#1D4ED8]" />
                  <span>Video YouTube ({filteredVideos.length})</span>
                </h2>
              )}

              {filteredVideos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                  {mode === 'pending'
                    ? 'Tidak ada video YouTube yang menunggu persetujuan.'
                    : 'Belum ada video YouTube pada daftar ini.'}
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredVideos.map((v) => {
                    const st = STATUS_META[v.status];
                    const busy = busyActionId === v.id;
                    return (
                      <article
                        key={v.id}
                        className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <div className="flex flex-col gap-4 p-4 sm:flex-row">
                          <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-lg bg-slate-900 sm:w-44">
                            <img
                              src={
                                v.thumbnailUrl ||
                                `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`
                              }
                              alt={v.title}
                              className="h-full w-full object-cover"
                            />
                            {v.isFeatured && (
                              <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                                <Star className="h-3 w-3 fill-current" /> Pilihan
                              </span>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${st.className}`}
                              >
                                {st.label}
                              </span>
                              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                                {v.category}
                              </span>
                              {!v.isVisible && (
                                <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                  Disembunyikan
                                </span>
                              )}
                            </div>

                            <h3 className="line-clamp-2 font-display text-sm font-bold text-slate-900">
                              {v.title}
                            </h3>
                            {v.description && (
                              <p className="line-clamp-2 text-xs text-slate-600">{v.description}</p>
                            )}
                            <p className="text-[11px] text-slate-500">
                              Kontributor: <strong className="text-slate-700">{v.authorName || '—'}</strong>
                              {v.publishedAt && (
                                <>
                                  {' · Terbit '}
                                  {new Date(v.publishedAt).toLocaleDateString('id-ID')}
                                </>
                              )}
                            </p>

                            {v.status === 'REJECTED' && v.rejectionReason && (
                              <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-800">
                                <strong>Catatan Revisi:</strong> {v.rejectionReason}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs">
                          <a
                            href={v.youtubeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:underline"
                          >
                            <span>Buka YouTube</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {canEditVideoItem(v) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEditVideo(v)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                            )}

                            {(v.status === 'DRAFT' || v.status === 'REJECTED') &&
                              (v.authorId === user?.id || canEditAllVideo) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSubmitForReview('video', v.id)}
                                  className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                                >
                                  <Send className="h-3 w-3" /> Ajukan
                                </button>
                              )}

                            {canPublishVideo && v.status !== 'PUBLISHED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewDecision('video', v.id, 'APPROVE_PUBLISH')
                                }
                                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Terbitkan
                              </button>
                            )}

                            {canReviewVideo && v.status === 'PENDING_REVIEW' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejectTarget({ kind: 'video', id: v.id, title: v.title });
                                  setRejectReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50"
                              >
                                <XCircle className="h-3 w-3" /> Tolak
                              </button>
                            )}

                            {canReviewVideo && v.status === 'PUBLISHED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewDecision('video', v.id, 'ARCHIVE')}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-slate-600 hover:bg-slate-100"
                                title="Arsipkan dari publik"
                              >
                                <Archive className="h-3 w-3" /> Arsip
                              </button>
                            )}

                            {canManageVideoFeatured && v.status === 'PUBLISHED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleToggleQuickFlag('video', v.id, {
                                    isFeatured: !v.isFeatured,
                                  })
                                }
                                className={`inline-flex items-center gap-1 rounded border px-2 py-1 ${
                                  v.isFeatured
                                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                                }`}
                                title="Atur Video Pilihan"
                              >
                                <Star className="h-3 w-3" />
                              </button>
                            )}

                            {canManageVideoOrder && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleToggleQuickFlag('video', v.id, {
                                    isVisible: !v.isVisible,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-slate-600 hover:bg-slate-100"
                                title={v.isVisible ? 'Sembunyikan' : 'Tampilkan'}
                              >
                                {v.isVisible ? (
                                  <Eye className="h-3 w-3" />
                                ) : (
                                  <EyeOff className="h-3 w-3" />
                                )}
                              </button>
                            )}

                            {canDeleteVideoItem(v) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setDeleteTarget({ kind: 'video', id: v.id, title: v.title })
                                }
                                className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-red-600 hover:bg-red-50"
                                title="Hapus video"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* SOCIAL MEDIA POSTS LIST */}
          {(mode === 'social' || mode === 'mine' || mode === 'pending') && (
            <section className="space-y-3">
              {(mode === 'mine' || mode === 'pending') && (
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
                  <Share2 className="h-4 w-4 text-[#1D4ED8]" />
                  <span>Postingan Media Sosial ({filteredSocials.length})</span>
                </h2>
              )}

              {filteredSocials.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                  {mode === 'pending'
                    ? 'Tidak ada postingan media sosial yang menunggu persetujuan.'
                    : 'Belum ada postingan media sosial pada daftar ini.'}
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredSocials.map((s) => {
                    const st = STATUS_META[s.status];
                    const busy = busyActionId === s.id;
                    return (
                      <article
                        key={s.id}
                        className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <div className="space-y-2 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D4ED8]">
                                {s.platformLabel} · {s.contentType}
                              </span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${st.className}`}
                              >
                                {st.label}
                              </span>
                              {s.isFeatured && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  <Star className="h-3 w-3 fill-current" /> Sorotan
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[10px] text-slate-500">
                              {s.embedAvailable ? 'Pratinjau Resmi' : 'Kartu Fallback'}
                            </span>
                          </div>

                          <h3 className="font-display text-sm font-bold text-slate-900">{s.title}</h3>
                          {s.caption && (
                            <p className="line-clamp-2 text-xs text-slate-600">{s.caption}</p>
                          )}
                          <p className="text-[11px] text-slate-500">
                            Kontributor: <strong className="text-slate-700">{s.authorName || '—'}</strong>
                            {' · '}
                            <span>{s.category}</span>
                            {s.publishedAt && (
                              <>
                                {' · Terbit '}
                                {new Date(s.publishedAt).toLocaleDateString('id-ID')}
                              </>
                            )}
                          </p>

                          {s.status === 'REJECTED' && s.rejectionReason && (
                            <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-800">
                              <strong>Catatan Revisi:</strong> {s.rejectionReason}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs">
                          <a
                            href={s.originalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] hover:underline"
                          >
                            <span>Buka Postingan Asli</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {canEditSocialItem(s) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEditSocial(s)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                            )}

                            {(s.status === 'DRAFT' || s.status === 'REJECTED') &&
                              (s.authorId === user?.id || canEditAllSocial) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSubmitForReview('social', s.id)}
                                  className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 font-semibold text-white hover:bg-amber-700"
                                >
                                  <Send className="h-3 w-3" /> Ajukan
                                </button>
                              )}

                            {canPublishSocial && s.status !== 'PUBLISHED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewDecision('social', s.id, 'APPROVE_PUBLISH')
                                }
                                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Terbitkan
                              </button>
                            )}

                            {canReviewSocial && s.status === 'PENDING_REVIEW' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejectTarget({ kind: 'social', id: s.id, title: s.title });
                                  setRejectReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50"
                              >
                                <XCircle className="h-3 w-3" /> Tolak
                              </button>
                            )}

                            {canReviewSocial && s.status === 'PUBLISHED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewDecision('social', s.id, 'ARCHIVE')}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-slate-600 hover:bg-slate-100"
                                title="Arsipkan"
                              >
                                <Archive className="h-3 w-3" /> Arsip
                              </button>
                            )}

                            {canManageSocialOrder && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleToggleQuickFlag('social', s.id, {
                                    isVisible: !s.isVisible,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-slate-600 hover:bg-slate-100"
                                title={s.isVisible ? 'Sembunyikan' : 'Tampilkan'}
                              >
                                {s.isVisible ? (
                                  <Eye className="h-3 w-3" />
                                ) : (
                                  <EyeOff className="h-3 w-3" />
                                )}
                              </button>
                            )}

                            {canDeleteSocialItem(s) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setDeleteTarget({ kind: 'social', id: s.id, title: s.title })
                                }
                                className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-red-600 hover:bg-red-50"
                                title="Hapus postingan"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* REJECTION REASON MODAL */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="font-display text-base font-bold text-[#0B1F3A]">
              Kembalikan untuk Revisi
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Berikan alasan atau masukan singkat untuk <strong>{rejectTarget.title}</strong> agar
              kontributor dapat memperbaikinya.
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Contoh: Mohon lengkapi judul kegiatan dan tanggal pelaksanaan."
              className="mt-3 w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={rejectReason.trim().length < 3 || busyActionId === rejectTarget.id}
                onClick={() =>
                  void handleReviewDecision(
                    rejectTarget.kind,
                    rejectTarget.id,
                    'REJECT',
                    rejectReason.trim()
                  )
                }
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Kirim Catatan Revisi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="font-display text-base font-bold text-slate-900">Hapus Konten?</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Anda yakin ingin menghapus <strong>{deleteTarget.title}</strong>? Konten tidak akan lagi
              tampil pada daftar maupun website publik.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyActionId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Helpful Workflow Hint Footer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
        <p className="leading-relaxed">
          <strong>Alur Kerja Kolaboratif:</strong> Guru &amp; kontributor dapat menyimpan konten
          sebagai <em>Draft</em> lalu klik <em>Ajukan Publikasi</em>. Pengelola Konten atau
          Administrator akan meninjau dan menerbitkannya melalui menu <em>Menunggu Persetujuan</em>.
        </p>
      </div>
    </div>
  );
}
