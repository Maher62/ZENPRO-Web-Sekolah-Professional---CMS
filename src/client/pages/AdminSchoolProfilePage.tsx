import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Plus, Save, Trash2 } from 'lucide-react';
import type { AchievementItem, FacilityItem, SchoolProfileSection } from '../../shared/cmsTypes';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

const SECTION_LABELS: Record<SchoolProfileSection['sectionKey'], string> = {
  HISTORY: 'Sejarah Sekolah',
  VISION_MISSION: 'Visi & Misi',
  PRINCIPAL_MESSAGE: 'Sambutan Kepala Sekolah',
};

export function AdminSchoolProfilePage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('school_profile.manage');

  const [tab, setTab] = useState<'PROFILES' | 'FACILITIES' | 'ACHIEVEMENTS'>('PROFILES');
  const [profiles, setProfiles] = useState<SchoolProfileSection[]>([]);
  const [facilities, setFacilities] = useState<FacilityItem[]>([]);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Facility form
  const [facNameId, setFacNameId] = useState('');
  const [facDescId, setFacDescId] = useState('');
  const [facNameEn, setFacNameEn] = useState('');
  const [facDescEn, setFacDescEn] = useState('');

  // Achievement form
  const [achTitleId, setAchTitleId] = useState('');
  const [achDescId, setAchDescId] = useState('');
  const [achTitleEn, setAchTitleEn] = useState('');
  const [achLevel, setAchLevel] = useState('Kabupaten/Kota');
  const [achDate, setAchDate] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, fRes, aRes] = await Promise.all([
        apiRequest<{ items: SchoolProfileSection[] }>('/api/v1/admin/school/profiles'),
        apiRequest<{ items: FacilityItem[] }>('/api/v1/admin/school/facilities'),
        apiRequest<{ items: AchievementItem[] }>('/api/v1/admin/school/achievements'),
      ]);
      setProfiles(pRes.items);
      setFacilities(fRes.items);
      setAchievements(aRes.items);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat profil sekolah.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const updateProfileLocal = (
    sectionKey: SchoolProfileSection['sectionKey'],
    patch: Partial<SchoolProfileSection>
  ) => {
    setProfiles((prev) => prev.map((p) => (p.sectionKey === sectionKey ? { ...p, ...patch } : p)));
  };

  const handleSaveProfile = async (sec: SchoolProfileSection) => {
    try {
      await apiRequest(`/api/v1/admin/school/profiles/${sec.sectionKey}`, {
        method: 'PUT',
        body: {
          status: sec.status,
          mediaId: sec.mediaId,
          titleId: sec.titleId,
          contentId: sec.contentId,
          titleEn: sec.titleEn,
          contentEn: sec.contentEn,
        },
      });
      setToast({ type: 'success', message: `${SECTION_LABELS[sec.sectionKey]} berhasil disimpan.` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menyimpan profil.' });
    }
  };

  const handleCreateFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/admin/school/facilities', {
        method: 'POST',
        body: {
          nameId: facNameId.trim(),
          descriptionId: facDescId.trim(),
          nameEn: facNameEn.trim(),
          descriptionEn: facDescEn.trim(),
          isVisible: true,
        },
      });
      setFacNameId('');
      setFacDescId('');
      setFacNameEn('');
      setFacDescEn('');
      setToast({ type: 'success', message: 'Fasilitas sekolah berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menambahkan fasilitas.' });
    }
  };

  const handleCreateAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/admin/school/achievements', {
        method: 'POST',
        body: {
          titleId: achTitleId.trim(),
          descriptionId: achDescId.trim(),
          titleEn: achTitleEn.trim(),
          descriptionEn: '',
          level: achLevel.trim(),
          achievedDate: achDate || null,
          isVisible: true,
        },
      });
      setAchTitleId('');
      setAchDescId('');
      setAchTitleEn('');
      setAchDate('');
      setToast({ type: 'success', message: 'Prestasi sekolah berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menambahkan prestasi.' });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl font-bold text-slate-900">Profil Sekolah, Fasilitas & Prestasi</h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola konten Sejarah, Visi & Misi, Sambutan Kepala Sekolah, Fasilitas, dan Prestasi secara bilingual. Hanya bagian berstatus Published/Tampil yang muncul di website publik.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['PROFILES', 'Sejarah, Visi & Sambutan'],
            ['FACILITIES', `Fasilitas (${facilities.length})`],
            ['ACHIEVEMENTS', `Prestasi (${achievements.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === key
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Memuat data profil sekolah...
        </div>
      ) : tab === 'PROFILES' ? (
        <div className="space-y-5">
          {profiles.map((sec) => (
            <section key={sec.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <h2 className="font-display text-base font-bold text-slate-900">
                  {SECTION_LABELS[sec.sectionKey]}
                </h2>
                <div className="flex items-center gap-3">
                  <select
                    aria-label={`Status ${sec.sectionKey}`}
                    value={sec.status}
                    disabled={!canManage}
                    onChange={(e) =>
                      updateProfileLocal(sec.sectionKey, {
                        status: e.target.value as 'DRAFT' | 'PUBLISHED',
                      })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="DRAFT">DRAFT (Tersembunyi)</option>
                    <option value="PUBLISHED">PUBLISHED (Tampil Publik)</option>
                  </select>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void handleSaveProfile(sec)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Simpan</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-700">Judul (ID)</label>
                  <input
                    type="text"
                    value={sec.titleId}
                    disabled={!canManage}
                    onChange={(e) => updateProfileLocal(sec.sectionKey, { titleId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <label className="block text-xs font-semibold text-slate-700">Konten (ID)</label>
                  <textarea
                    rows={4}
                    value={sec.contentId}
                    disabled={!canManage}
                    onChange={(e) => updateProfileLocal(sec.sectionKey, { contentId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-700">Title (EN)</label>
                  <input
                    type="text"
                    value={sec.titleEn}
                    disabled={!canManage}
                    onChange={(e) => updateProfileLocal(sec.sectionKey, { titleEn: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <label className="block text-xs font-semibold text-slate-700">Content (EN)</label>
                  <textarea
                    rows={4}
                    value={sec.contentEn}
                    disabled={!canManage}
                    onChange={(e) => updateProfileLocal(sec.sectionKey, { contentEn: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </section>
          ))}
        </div>
      ) : tab === 'FACILITIES' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {canManage && (
            <form
              onSubmit={(e) => void handleCreateFacility(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-display text-sm font-bold text-slate-900">Tambah Fasilitas</h2>
              <input
                type="text"
                required
                placeholder="Nama Fasilitas (ID) *"
                value={facNameId}
                onChange={(e) => setFacNameId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                required
                placeholder="Deskripsi Fasilitas (ID) *"
                value={facDescId}
                onChange={(e) => setFacDescId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Facility Name (EN)"
                value={facNameEn}
                onChange={(e) => setFacNameEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                placeholder="Facility Description (EN)"
                value={facDescEn}
                onChange={(e) => setFacDescEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Simpan Fasilitas</span>
              </button>
            </form>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Daftar Fasilitas Sekolah</h2>
            {facilities.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">Belum ada fasilitas terdaftar.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {facilities.map((f) => (
                  <li key={f.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{f.nameId}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{f.descriptionId}</p>
                    </div>
                    {canManage && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/school/facilities/${f.id}`, {
                              method: 'PATCH',
                              body: { isVisible: !f.isVisible },
                            });
                            await loadAll();
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600"
                        >
                          {f.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/school/facilities/${f.id}`, { method: 'DELETE' });
                            await loadAll();
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {canManage && (
            <form
              onSubmit={(e) => void handleCreateAchievement(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-display text-sm font-bold text-slate-900">Tambah Prestasi</h2>
              <input
                type="text"
                required
                placeholder="Judul Prestasi (ID) *"
                value={achTitleId}
                onChange={(e) => setAchTitleId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Achievement Title (EN)"
                value={achTitleEn}
                onChange={(e) => setAchTitleEn(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Tingkat (Kabupaten/Provinsi/Nasional)"
                value={achLevel}
                onChange={(e) => setAchLevel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                type="date"
                value={achDate}
                onChange={(e) => setAchDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                required
                placeholder="Keterangan Prestasi (ID) *"
                value={achDescId}
                onChange={(e) => setAchDescId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Simpan Prestasi</span>
              </button>
            </form>
          )}
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Daftar Prestasi</h2>
            {achievements.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">Belum ada prestasi tercatat.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {achievements.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{a.titleId}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {a.level} {a.achievedDate ? `· ${a.achievedDate}` : ''}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{a.descriptionId}</p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/v1/admin/school/achievements/${a.id}`, { method: 'DELETE' });
                          await loadAll();
                        }}
                        className="rounded-lg border border-slate-200 p-1.5 text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
