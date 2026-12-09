import React, { useEffect, useRef, useState } from 'react';
import {
  FolderOpen,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  Palette,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MediaAssetItem } from '../../shared/cmsTypes';
import type { BrandingStateResponse, SchoolStatus } from '../../shared/phase101Types';
import type {
  PublicChannelsPayload,
  SocialMediaLinkItem,
  WhatsAppChannelItem,
} from '../../shared/ppdbTypes';
import type { Locale, SchoolIdentity, WebsiteSettings } from '../../shared/types';
import { SchoolLogoMark } from '../components/ExternalAppIcon';
import { ToastBanner, type ToastMessage } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { ApiClientError, apiRequest, apiUpload } from '../lib/api';

interface IdentityApiResponse {
  school: SchoolIdentity;
  website: WebsiteSettings;
}

type AdminIdentityTab = 'IDENTITY' | 'BRANDING' | 'CHANNELS';

const DEFAULT_PRIMARY = '#0B1F3A';
const DEFAULT_ACCENT = '#1D4ED8';

export function AdminIdentityPage() {
  const { hasPermission } = useAuth();
  const { reload: reloadPublicIdentity } = usePublicIdentity();
  const canEdit = hasPermission('settings.update');

  const [activeTab, setActiveTab] = useState<AdminIdentityTab>('IDENTITY');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [form, setForm] = useState({
    schoolName: '',
    shortName: '',
    npsn: '',
    educationLevel: 'SMK',
    schoolStatus: 'SWASTA' as SchoolStatus,
    accreditation: '',
    streetAddress: '',
    rtRw: '',
    village: '',
    district: '',
    city: '',
    province: '',
    country: 'Indonesia',
    postalCode: '',
    phone: '',
    whatsappPrimary: '',
    email: '',
    websiteUrl: '',
    establishedYear: '',
    principalName: '',
    foundationName: '',
    primaryColor: DEFAULT_PRIMARY,
    accentColor: DEFAULT_ACCENT,
    defaultLocale: 'id' as Locale,
    siteTitleId: '',
    siteTitleEn: '',
    taglineId: '',
    taglineEn: '',
    metaDescriptionId: '',
    metaDescriptionEn: '',
    footerNoteId: '',
    footerNoteEn: '',
    schoolCopyright: '',
  });

  const [branding, setBranding] = useState<BrandingStateResponse | null>(null);
  const [brandingBusy, setBrandingBusy] = useState<string | null>(null);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [mediaImages, setMediaImages] = useState<MediaAssetItem[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const customFaviconInputRef = useRef<HTMLInputElement | null>(null);

  const [waChannels, setWaChannels] = useState<WhatsAppChannelItem[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialMediaLinkItem[]>([]);
  const [mapLat, setMapLat] = useState('');
  const [mapLng, setMapLng] = useState('');
  const [savingChannelKey, setSavingChannelKey] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [identityRes, channelsRes, brandingRes] = await Promise.all([
        apiRequest<IdentityApiResponse>('/api/v1/admin/school-identity'),
        apiRequest<PublicChannelsPayload>('/api/v1/admin/channels'),
        apiRequest<{ branding: BrandingStateResponse }>('/api/v1/admin/branding'),
      ]);
      setForm({
        schoolName: identityRes.school.schoolName,
        shortName: identityRes.school.shortName || '',
        npsn: identityRes.school.npsn,
        educationLevel: identityRes.school.educationLevel,
        schoolStatus: identityRes.school.schoolStatus || 'SWASTA',
        accreditation: identityRes.school.accreditation || '',
        streetAddress: identityRes.school.streetAddress || '',
        rtRw: identityRes.school.rtRw || '',
        village: identityRes.school.village || '',
        district: identityRes.school.district || '',
        city: identityRes.school.city,
        province: identityRes.school.province,
        country: identityRes.school.country,
        postalCode: identityRes.school.postalCode || '',
        phone: identityRes.school.phone || '',
        whatsappPrimary: identityRes.school.whatsappPrimary || '',
        email: identityRes.school.email || '',
        websiteUrl: identityRes.school.websiteUrl || '',
        establishedYear: identityRes.school.establishedYear ? String(identityRes.school.establishedYear) : '',
        principalName: identityRes.school.principalName || '',
        foundationName: identityRes.school.foundationName || '',
        primaryColor: identityRes.website.primaryColor || DEFAULT_PRIMARY,
        accentColor: identityRes.website.accentColor || DEFAULT_ACCENT,
        defaultLocale: identityRes.website.defaultLocale,
        siteTitleId: identityRes.website.siteTitleId,
        siteTitleEn: identityRes.website.siteTitleEn,
        taglineId: identityRes.website.taglineId,
        taglineEn: identityRes.website.taglineEn,
        metaDescriptionId: identityRes.website.metaDescriptionId,
        metaDescriptionEn: identityRes.website.metaDescriptionEn,
        footerNoteId: identityRes.website.footerNoteId || '',
        footerNoteEn: identityRes.website.footerNoteEn || '',
        schoolCopyright: identityRes.website.schoolCopyright || '',
      });
      setBranding(brandingRes.branding);
      setWaChannels(channelsRes.whatsapp);
      setSocialLinks(channelsRes.socialLinks);
      setMapLat(channelsRes.map.latitude != null ? String(channelsRes.map.latitude) : '');
      setMapLng(channelsRes.map.longitude != null ? String(channelsRes.map.longitude) : '');
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat konfigurasi sekolah.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Identitas Website & Branding Sekolah — ZENPRO School CMS';
    void loadAll();
  }, []);

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const buildIdentityPayload = () => {
    const yearNum = form.establishedYear.trim() ? Number(form.establishedYear.trim()) : null;
    return {
      ...form,
      establishedYear: yearNum && !Number.isNaN(yearNum) ? yearNum : null,
      setupCompleted: true,
    };
  };

  const handleSubmitIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setToast(null);
    try {
      await apiRequest('/api/v1/admin/school-identity', {
        method: 'PATCH',
        body: buildIdentityPayload(),
      });
      await reloadPublicIdentity();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Identitas sekolah, branding warna, dan metadata website berhasil disimpan dan langsung aktif di portal publik.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menyimpan identitas sekolah.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canEdit) return;

    setBrandingBusy('logo-upload');
    setToast(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiUpload<{ branding: BrandingStateResponse }>('/api/v1/admin/branding/logo', fd);
      setBranding(res.branding);
      await reloadPublicIdentity();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Logo resmi sekolah diunggah dan favicon persegi 128×128 PNG berhasil dibuat otomatis.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengunggah logo sekolah.',
      });
    } finally {
      setBrandingBusy(null);
    }
  };

  const openLogoMediaPicker = async () => {
    setShowMediaPicker(true);
    setMediaLoading(true);
    try {
      const res = await apiRequest<{ items: MediaAssetItem[] }>('/api/v1/admin/media?visibility=PUBLIC');
      setMediaImages(
        res.items.filter((m) => ['image/png', 'image/jpeg', 'image/webp'].includes(m.mimeType))
      );
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat Media Library.',
      });
    } finally {
      setMediaLoading(false);
    }
  };

  const handleSelectLibraryLogo = async (mediaAssetId: string) => {
    if (!canEdit) return;
    setBrandingBusy('logo-select');
    setToast(null);
    try {
      const res = await apiRequest<{ branding: BrandingStateResponse }>('/api/v1/admin/branding/logo/select', {
        method: 'PUT',
        body: { mediaAssetId },
      });
      setBranding(res.branding);
      setShowMediaPicker(false);
      await reloadPublicIdentity();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Logo sekolah diterapkan dari Media Library dan favicon diperbarui otomatis.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memilih logo dari Media Library.',
      });
    } finally {
      setBrandingBusy(null);
    }
  };

  const handleResetLogo = async () => {
    if (!canEdit) return;
    setBrandingBusy('logo-reset');
    setToast(null);
    try {
      const res = await apiRequest<{ branding: BrandingStateResponse }>('/api/v1/admin/branding/logo', {
        method: 'DELETE',
      });
      setBranding(res.branding);
      await reloadPublicIdentity();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Logo sekolah dikembalikan ke monogram default.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menghapus logo.',
      });
    } finally {
      setBrandingBusy(null);
    }
  };

  const handleCustomFaviconSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canEdit) return;

    setBrandingBusy('favicon-upload');
    setToast(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiUpload<{ branding: BrandingStateResponse }>('/api/v1/admin/branding/favicon/custom', fd);
      setBranding(res.branding);
      await reloadPublicIdentity();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Favicon kustom berhasil disimpan dan langsung aktif pada tab browser.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengunggah favicon kustom.',
      });
    } finally {
      setBrandingBusy(null);
    }
  };

  const handleRevertAutoFavicon = async () => {
    if (!canEdit) return;
    setBrandingBusy('favicon-revert');
    setToast(null);
    try {
      const res = await apiRequest<{ branding: BrandingStateResponse }>('/api/v1/admin/branding/favicon/custom', {
        method: 'DELETE',
      });
      setBranding(res.branding);
      await reloadPublicIdentity();
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Favicon dikembalikan ke versi otomatis yang dihasilkan dari logo sekolah.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengembalikan favicon otomatis.',
      });
    } finally {
      setBrandingBusy(null);
    }
  };

  const saveWhatsAppChannel = async (ch: WhatsAppChannelItem) => {
    if (!canEdit) return;
    setSavingChannelKey(`wa-${ch.channelCode}`);
    setToast(null);
    try {
      await apiRequest(`/api/v1/admin/channels/whatsapp/${encodeURIComponent(ch.channelCode)}`, {
        method: 'PUT',
        body: {
          labelId: ch.labelId,
          labelEn: ch.labelEn,
          phoneNumberE164: ch.phoneNumberE164 || null,
          defaultMessageId: ch.defaultMessageId || null,
          defaultMessageEn: ch.defaultMessageEn || null,
          isActive: ch.isActive,
        },
      });
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Saluran WhatsApp ${ch.channelCode} berhasil disimpan.`,
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menyimpan saluran WhatsApp.',
      });
    } finally {
      setSavingChannelKey(null);
    }
  };

  const saveSocialLink = async (soc: SocialMediaLinkItem) => {
    if (!canEdit) return;
    setSavingChannelKey(`soc-${soc.platform}`);
    setToast(null);
    try {
      await apiRequest(`/api/v1/admin/channels/social/${encodeURIComponent(soc.platform)}`, {
        method: 'PUT',
        body: {
          label: soc.label,
          url: soc.url || null,
          isVisible: soc.isVisible,
        },
      });
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Tautan media sosial ${soc.label} berhasil disimpan.`,
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menyimpan media sosial.',
      });
    } finally {
      setSavingChannelKey(null);
    }
  };

  const saveMapCoordinates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSavingChannelKey('map');
    setToast(null);
    try {
      const latitude = mapLat.trim() === '' ? null : Number(mapLat);
      const longitude = mapLng.trim() === '' ? null : Number(mapLng);
      if ((latitude !== null && Number.isNaN(latitude)) || (longitude !== null && Number.isNaN(longitude))) {
        throw new Error('Koordinat lintang dan bujur harus berupa angka desimal valid.');
      }
      await apiRequest('/api/v1/admin/channels/map', {
        method: 'PUT',
        body: { latitude, longitude },
      });
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Koordinat peta lokasi sekolah berhasil diperbarui.',
      });
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan koordinat peta.',
      });
    } finally {
      setSavingChannelKey(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-72 animate-pulse rounded bg-slate-200" />
        <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
          Identitas Resmi Sekolah, Logo & Branding
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Konfigurasi penuh identitas sekolah, logo & favicon otomatis, warna tema, bilingual SEO, WhatsApp, media sosial, dan peta lokasi.
        </p>
      </div>

      <div role="tablist" aria-label="Pengaturan Identitas & Branding" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'IDENTITY'}
          onClick={() => setActiveTab('IDENTITY')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'IDENTITY'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Identitas Sekolah, SEO & Footer
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'BRANDING'}
          onClick={() => setActiveTab('BRANDING')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'BRANDING'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Logo, Favicon & Tema Warna
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'CHANNELS'}
          onClick={() => setActiveTab('CHANNELS')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'CHANNELS'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          WhatsApp, Media Sosial & Peta
        </button>
      </div>

      {activeTab === 'IDENTITY' && (
        <form onSubmit={handleSubmitIdentity} className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              01. Identitas Instansi Sekolah
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="school-name" className="block text-xs font-semibold text-slate-700">
                  Nama Resmi Sekolah *
                </label>
                <input
                  id="school-name"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={form.schoolName}
                  onChange={(e) => updateField('schoolName', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-short-name" className="block text-xs font-semibold text-slate-700">
                  Nama Singkat / Akronim
                </label>
                <input
                  id="school-short-name"
                  type="text"
                  disabled={!canEdit}
                  value={form.shortName}
                  onChange={(e) => updateField('shortName', e.target.value)}
                  placeholder="Contoh: SMKN 1 / SMA Harapan"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-npsn" className="block text-xs font-semibold text-slate-700">
                  NPSN *
                </label>
                <input
                  id="school-npsn"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={form.npsn}
                  onChange={(e) => updateField('npsn', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="school-level" className="block text-xs font-semibold text-slate-700">
                    Jenjang Pendidikan *
                  </label>
                  <input
                    id="school-level"
                    type="text"
                    required
                    disabled={!canEdit}
                    value={form.educationLevel}
                    onChange={(e) => updateField('educationLevel', e.target.value)}
                    placeholder="SD / SMP / SMA / SMK / MA"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="school-status" className="block text-xs font-semibold text-slate-700">
                    Status Sekolah
                  </label>
                  <select
                    id="school-status"
                    disabled={!canEdit}
                    value={form.schoolStatus}
                    onChange={(e) => updateField('schoolStatus', e.target.value as SchoolStatus)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                  >
                    <option value="SWASTA">SWASTA</option>
                    <option value="NEGERI">NEGERI</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="school-accreditation" className="block text-xs font-semibold text-slate-700">
                  Akreditasi
                </label>
                <input
                  id="school-accreditation"
                  type="text"
                  disabled={!canEdit}
                  value={form.accreditation}
                  onChange={(e) => updateField('accreditation', e.target.value)}
                  placeholder="Kosongkan jika belum diverifikasi"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-established-year" className="block text-xs font-semibold text-slate-700">
                  Tahun Berdiri
                </label>
                <input
                  id="school-established-year"
                  type="number"
                  min={1900}
                  max={2100}
                  disabled={!canEdit}
                  value={form.establishedYear}
                  onChange={(e) => updateField('establishedYear', e.target.value)}
                  placeholder="Contoh: 2015"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-principal" className="block text-xs font-semibold text-slate-700">
                  Nama Kepala Sekolah
                </label>
                <input
                  id="school-principal"
                  type="text"
                  disabled={!canEdit}
                  value={form.principalName}
                  onChange={(e) => updateField('principalName', e.target.value)}
                  placeholder="Isi dengan nama resmi kepala sekolah"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-foundation" className="block text-xs font-semibold text-slate-700">
                  Yayasan / Instansi Naungan
                </label>
                <input
                  id="school-foundation"
                  type="text"
                  disabled={!canEdit}
                  value={form.foundationName}
                  onChange={(e) => updateField('foundationName', e.target.value)}
                  placeholder="Opsional (Yayasan / Dinas Pendidikan)"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="school-address" className="block text-xs font-semibold text-slate-700">
                  Alamat Jalan Lengkap
                </label>
                <textarea
                  id="school-address"
                  rows={2}
                  disabled={!canEdit}
                  value={form.streetAddress}
                  onChange={(e) => updateField('streetAddress', e.target.value)}
                  placeholder="Masukkan alamat resmi sekolah..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-rtrw" className="block text-xs font-semibold text-slate-700">
                  RT / RW
                </label>
                <input
                  id="school-rtrw"
                  type="text"
                  disabled={!canEdit}
                  value={form.rtRw}
                  onChange={(e) => updateField('rtRw', e.target.value)}
                  placeholder="Contoh: RT 02 / RW 05"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-village" className="block text-xs font-semibold text-slate-700">
                  Desa / Kelurahan
                </label>
                <input
                  id="school-village"
                  type="text"
                  disabled={!canEdit}
                  value={form.village}
                  onChange={(e) => updateField('village', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-district" className="block text-xs font-semibold text-slate-700">
                  Kecamatan
                </label>
                <input
                  id="school-district"
                  type="text"
                  disabled={!canEdit}
                  value={form.district}
                  onChange={(e) => updateField('district', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-city" className="block text-xs font-semibold text-slate-700">
                  Kota / Kabupaten *
                </label>
                <input
                  id="school-city"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={form.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-province" className="block text-xs font-semibold text-slate-700">
                  Provinsi *
                </label>
                <input
                  id="school-province"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={form.province}
                  onChange={(e) => updateField('province', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="school-country" className="block text-xs font-semibold text-slate-700">
                    Negara *
                  </label>
                  <input
                    id="school-country"
                    type="text"
                    required
                    disabled={!canEdit}
                    value={form.country}
                    onChange={(e) => updateField('country', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="school-postal" className="block text-xs font-semibold text-slate-700">
                    Kode Pos
                  </label>
                  <input
                    id="school-postal"
                    type="text"
                    disabled={!canEdit}
                    value={form.postalCode}
                    onChange={(e) => updateField('postalCode', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="school-phone" className="block text-xs font-semibold text-slate-700">
                  Nomor Telepon Resmi
                </label>
                <input
                  id="school-phone"
                  type="text"
                  disabled={!canEdit}
                  value={form.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  placeholder="Contoh: (031) ..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-whatsapp-primary" className="block text-xs font-semibold text-slate-700">
                  Nomor WhatsApp Utama
                </label>
                <input
                  id="school-whatsapp-primary"
                  type="text"
                  disabled={!canEdit}
                  value={form.whatsappPrimary}
                  onChange={(e) => updateField('whatsappPrimary', e.target.value)}
                  placeholder="+62812..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-email" className="block text-xs font-semibold text-slate-700">
                  Email Resmi Sekolah
                </label>
                <input
                  id="school-email"
                  type="email"
                  disabled={!canEdit}
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="info@sekolah.sch.id"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-website" className="block text-xs font-semibold text-slate-700">
                  Domain / Website URL (https://...)
                </label>
                <input
                  id="school-website"
                  type="url"
                  disabled={!canEdit}
                  value={form.websiteUrl}
                  onChange={(e) => updateField('websiteUrl', e.target.value)}
                  placeholder="https://sekolah.sch.id"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              02. Pengaturan Bilingual, SEO & Footer Sekolah
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="site-title-id" className="block text-xs font-semibold text-slate-700">
                  Judul Website (Bahasa Indonesia)
                </label>
                <input
                  id="site-title-id"
                  type="text"
                  disabled={!canEdit}
                  value={form.siteTitleId}
                  onChange={(e) => updateField('siteTitleId', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="site-title-en" className="block text-xs font-semibold text-slate-700">
                  Website Title (English)
                </label>
                <input
                  id="site-title-en"
                  type="text"
                  disabled={!canEdit}
                  value={form.siteTitleEn}
                  onChange={(e) => updateField('siteTitleEn', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="tagline-id" className="block text-xs font-semibold text-slate-700">
                  Tagline / Motto (Bahasa Indonesia)
                </label>
                <input
                  id="tagline-id"
                  type="text"
                  disabled={!canEdit}
                  value={form.taglineId}
                  onChange={(e) => updateField('taglineId', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="tagline-en" className="block text-xs font-semibold text-slate-700">
                  Tagline / Motto (English)
                </label>
                <input
                  id="tagline-en"
                  type="text"
                  disabled={!canEdit}
                  value={form.taglineEn}
                  onChange={(e) => updateField('taglineEn', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="meta-desc-id" className="block text-xs font-semibold text-slate-700">
                  Meta Description SEO (ID)
                </label>
                <textarea
                  id="meta-desc-id"
                  rows={2}
                  disabled={!canEdit}
                  value={form.metaDescriptionId}
                  onChange={(e) => updateField('metaDescriptionId', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="meta-desc-en" className="block text-xs font-semibold text-slate-700">
                  SEO Meta Description (EN)
                </label>
                <textarea
                  id="meta-desc-en"
                  rows={2}
                  disabled={!canEdit}
                  value={form.metaDescriptionEn}
                  onChange={(e) => updateField('metaDescriptionEn', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="footer-note-id" className="block text-xs font-semibold text-slate-700">
                  Deskripsi Singkat Footer (ID)
                </label>
                <textarea
                  id="footer-note-id"
                  rows={2}
                  disabled={!canEdit}
                  value={form.footerNoteId}
                  onChange={(e) => updateField('footerNoteId', e.target.value)}
                  placeholder="Kosongkan untuk menggunakan tagline otomatis"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="footer-note-en" className="block text-xs font-semibold text-slate-700">
                  Footer Short Description (EN)
                </label>
                <textarea
                  id="footer-note-en"
                  rows={2}
                  disabled={!canEdit}
                  value={form.footerNoteEn}
                  onChange={(e) => updateField('footerNoteEn', e.target.value)}
                  placeholder="Leave blank to use tagline automatically"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="school-copyright" className="block text-xs font-semibold text-slate-700">
                  Teks Hak Cipta Sekolah (Footer)
                </label>
                <input
                  id="school-copyright"
                  type="text"
                  disabled={!canEdit}
                  value={form.schoolCopyright}
                  onChange={(e) => updateField('schoolCopyright', e.target.value)}
                  placeholder="Contoh: © 2026 Nama Sekolah Anda"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                />
              </div>

              <div>
                <label htmlFor="default-locale" className="block text-xs font-semibold text-slate-700">
                  Bahasa Default Portal
                </label>
                <select
                  id="default-locale"
                  disabled={!canEdit}
                  value={form.defaultLocale}
                  onChange={(e) => updateField('defaultLocale', e.target.value as Locale)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                >
                  <option value="id">Bahasa Indonesia (ID)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>
            </div>
          </section>

          {canEdit && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Identitas Sekolah'}</span>
              </button>
            </div>
          )}
        </form>
      )}

      {activeTab === 'BRANDING' && (
        <div className="space-y-6">
          {/* Logo Upload & Library Selection */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                    Logo Resmi Sekolah
                  </h2>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Format PNG (transparan disarankan), JPG, atau WebP (maks. 5 MB). Mengunggah atau memilih logo akan otomatis memperbarui Header, Footer, Login Admin, Sidebar, serta menghasilkan favicon persegi 128×128 PNG.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-2">
                  <SchoolLogoMark
                    logoUrl={branding?.logoUrl}
                    schoolName={form.schoolName || 'Sekolah'}
                    size="lg"
                  />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#0B1F3A]">
                    {branding?.logoUrl ? 'Logo Resmi Aktif' : 'Menggunakan Monogram Default'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Versi cache branding: <span className="font-mono">{branding?.brandingVersion || '-'}</span>
                  </p>
                </div>
              </div>

              {canEdit && (
                <div className="flex flex-wrap gap-2.5 sm:ml-auto">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleLogoFileSelected(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={brandingBusy !== null}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{brandingBusy === 'logo-upload' ? 'Mengunggah...' : 'Unggah Logo Baru'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={brandingBusy !== null}
                    onClick={() => void openLogoMediaPicker()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pilih dari Media Library</span>
                  </button>
                  {branding?.logoUrl && (
                    <button
                      type="button"
                      disabled={brandingBusy !== null}
                      onClick={() => void handleResetLogo()}
                      className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Logo</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {showMediaPicker && (
              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#0B1F3A]">Pilih Gambar PUBLIC dari Media Library</p>
                  <button
                    type="button"
                    onClick={() => setShowMediaPicker(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Tutup
                  </button>
                </div>
                {mediaLoading ? (
                  <p className="py-6 text-center text-xs text-slate-500">Memuat gambar...</p>
                ) : mediaImages.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    Belum ada gambar PNG/JPG/WebP berstatus PUBLIC di Media Library.
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                    {mediaImages.map((img) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => void handleSelectLibraryLogo(img.id)}
                        className="group flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-2 text-left transition hover:border-[#1D4ED8]"
                      >
                        <img
                          src={`/api/v1/public/media/${img.id}`}
                          alt={img.altTextId || img.originalFilename}
                          className="h-14 w-14 object-contain"
                        />
                        <span className="w-full truncate text-center text-[10px] font-medium text-slate-600 group-hover:text-[#1D4ED8]">
                          {img.originalFilename}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Auto-Generated & Custom Favicon */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                Favicon Browser (Otomatis & Override Kustom)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Favicon diperbarui otomatis setiap kali logo diganti (rasio 1:1 proporsional dengan latar transparan). Anda juga dapat mengunggah favicon kustom jika diinginkan.
            </p>

            <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5">
                  <p className="text-[10px] font-semibold text-slate-500">Pratinjau Tab Browser</p>
                  <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5">
                    {branding?.faviconUrl ? (
                      <img src={branding.faviconUrl} alt="Active Favicon" className="h-4 w-4 object-contain" />
                    ) : (
                      <div className="h-4 w-4 rounded bg-[#0B1F3A]" />
                    )}
                    <span className="max-w-[170px] truncate text-xs font-medium text-slate-800">
                      {form.siteTitleId || form.schoolName || 'Website Sekolah'}
                    </span>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-[#0B1F3A]">
                    Mode Aktif:{' '}
                    <span className="text-[#1D4ED8]">
                      {branding?.useCustomFavicon
                        ? 'Favicon Kustom'
                        : branding?.faviconUrl
                          ? 'Otomatis dari Logo Sekolah'
                          : 'Belum Diatur'}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Cache-busting URL otomatis memperbarui ikon tab tanpa perlu membersihkan cache manual.
                  </p>
                </div>
              </div>

              {canEdit && (
                <div className="flex flex-wrap gap-2.5 sm:ml-auto">
                  <input
                    ref={customFaviconInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleCustomFaviconSelected(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={brandingBusy !== null}
                    onClick={() => customFaviconInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{brandingBusy === 'favicon-upload' ? 'Mengunggah...' : 'Unggah Favicon Kustom'}</span>
                  </button>
                  {branding?.useCustomFavicon && (
                    <button
                      type="button"
                      disabled={brandingBusy !== null}
                      onClick={() => void handleRevertAutoFavicon()}
                      className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-100 disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Kembalikan ke Otomatis</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* School Brand Theme Colors */}
          <form onSubmit={handleSubmitIdentity} className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                Palet Warna & Gradient Brand Sekolah
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Sesuaikan warna primer (Deep Navy default) dan warna aksen (Royal Blue default) sekolah. Gradient signature dihitung otomatis dari kedua warna ini.
            </p>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="brand-primary-color" className="block text-xs font-semibold text-slate-700">
                  Warna Primer Sekolah (Hex)
                </label>
                <div className="mt-1.5 flex items-center gap-2.5">
                  <input
                    id="brand-primary-color"
                    type="color"
                    disabled={!canEdit}
                    value={form.primaryColor}
                    onChange={(e) => updateField('primaryColor', e.target.value.toUpperCase())}
                    className="h-10 w-12 cursor-pointer rounded border border-slate-300 bg-white p-1"
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={form.primaryColor}
                    onChange={(e) => updateField('primaryColor', e.target.value)}
                    placeholder="#0B1F3A"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="brand-accent-color" className="block text-xs font-semibold text-slate-700">
                  Warna Aksen CTA (Hex)
                </label>
                <div className="mt-1.5 flex items-center gap-2.5">
                  <input
                    id="brand-accent-color"
                    type="color"
                    disabled={!canEdit}
                    value={form.accentColor}
                    onChange={(e) => updateField('accentColor', e.target.value.toUpperCase())}
                    className="h-10 w-12 cursor-pointer rounded border border-slate-300 bg-white p-1"
                  />
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={form.accentColor}
                    onChange={(e) => updateField('accentColor', e.target.value)}
                    placeholder="#1D4ED8"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-[#1D4ED8] focus:outline-none disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            <div
              className="mt-5 rounded-xl p-5 text-white"
              style={{
                background: `linear-gradient(115deg, ${form.primaryColor} 0%, ${form.accentColor} 65%, #38BDF8 100%)`,
              }}
            >
              <p className="text-[11px] font-semibold tracking-wider text-sky-200 uppercase">
                Pratinjau Gradient Signature
              </p>
              <p className="mt-1 font-display text-lg font-bold">
                {form.schoolName || 'Portal Resmi Sekolah'}
              </p>
              <p className="mt-1 text-xs text-slate-200">
                {form.taglineId || 'Official School Website & Integrated Content Management System'}
              </p>
            </div>

            {canEdit && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    updateField('primaryColor', DEFAULT_PRIMARY);
                    updateField('accentColor', DEFAULT_ACCENT);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset ke Default ZENPRO (#0B1F3A / #1D4ED8)</span>
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Tema Warna'}</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {activeTab === 'CHANNELS' && (
        <div className="space-y-6">
          {/* WhatsApp Channels */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                Saluran WhatsApp Click-to-Chat
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Tombol WhatsApp pada halaman publik hanya akan tampil untuk saluran yang memiliki nomor valid dan status aktif.
            </p>

            <div className="mt-5 space-y-4">
              {waChannels.map((ch, idx) => (
                <div
                  key={ch.id}
                  data-testid={`admin-wa-card-${ch.channelCode.toLowerCase()}`}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-xs font-bold text-[#0B1F3A]">
                      {ch.channelCode} · {ch.labelId}
                    </p>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={ch.isActive}
                        onChange={(e) => {
                          const next = [...waChannels];
                          next[idx] = { ...ch, isActive: e.target.checked };
                          setWaChannels(next);
                        }}
                      />
                      <span>Aktifkan di Portal Publik</span>
                    </label>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Nomor WhatsApp (Format Internasional, mis. +62812...)
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={ch.phoneNumberE164 || ''}
                        placeholder="+6281234567890"
                        onChange={(e) => {
                          const next = [...waChannels];
                          next[idx] = { ...ch, phoneNumberE164: e.target.value };
                          setWaChannels(next);
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Pesan Pembuka Otomatis (ID)
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={ch.defaultMessageId || ''}
                        onChange={(e) => {
                          const next = [...waChannels];
                          next[idx] = { ...ch, defaultMessageId: e.target.value };
                          setWaChannels(next);
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                  </div>

                  {canEdit && (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        disabled={savingChannelKey === `wa-${ch.channelCode}`}
                        onClick={() => void saveWhatsAppChannel(ch)}
                        className="rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        {savingChannelKey === `wa-${ch.channelCode}` ? 'Menyimpan...' : `Simpan ${ch.channelCode}`}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Social Media Links */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <Share2 className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                Tautan Media Sosial Resmi
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              {socialLinks.map((soc, idx) => (
                <div
                  key={soc.id}
                  className="grid items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-12"
                >
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      {soc.platform} Label
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={soc.label}
                      onChange={(e) => {
                        const next = [...socialLinks];
                        next[idx] = { ...soc, label: e.target.value };
                        setSocialLinks(next);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      URL Resmi (https://...)
                    </label>
                    <input
                      type="url"
                      disabled={!canEdit}
                      value={soc.url || ''}
                      placeholder="https://..."
                      onChange={(e) => {
                        const next = [...socialLinks];
                        next[idx] = { ...soc, url: e.target.value };
                        setSocialLinks(next);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:col-span-4">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={soc.isVisible}
                        onChange={(e) => {
                          const next = [...socialLinks];
                          next[idx] = { ...soc, isVisible: e.target.checked };
                          setSocialLinks(next);
                        }}
                      />
                      <span>Tampilkan</span>
                    </label>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={savingChannelKey === `soc-${soc.platform}`}
                        onClick={() => void saveSocialLink(soc)}
                        className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        Simpan
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* OpenStreetMap Coordinates */}
          <form onSubmit={saveMapCoordinates} className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                Koordinat Peta Lokasi Sekolah (OpenStreetMap)
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Masukkan koordinat lintang (latitude) dan bujur (longitude) kampus sekolah. Kosongkan keduanya untuk menyembunyikan peta.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="map-lat" className="block text-xs font-semibold text-slate-700">
                  Latitude (Lintang)
                </label>
                <input
                  id="map-lat"
                  type="text"
                  disabled={!canEdit}
                  value={mapLat}
                  onChange={(e) => setMapLat(e.target.value)}
                  placeholder="Contoh: -7.4072"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="map-lng" className="block text-xs font-semibold text-slate-700">
                  Longitude (Bujur)
                </label>
                <input
                  id="map-lng"
                  type="text"
                  disabled={!canEdit}
                  value={mapLng}
                  onChange={(e) => setMapLng(e.target.value)}
                  placeholder="Contoh: 112.5835"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
            {canEdit && (
              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={savingChannelKey === 'map'}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingChannelKey === 'map' ? 'Menyimpan...' : 'Simpan Koordinat Peta'}</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
