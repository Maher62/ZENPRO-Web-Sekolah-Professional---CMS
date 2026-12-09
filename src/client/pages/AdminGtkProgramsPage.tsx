import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import type { StaffPositionItem, StaffProfileItem, StudyProgramItem } from '../../shared/cmsTypes';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

export function AdminGtkProgramsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('school_profile.manage');

  const [tab, setTab] = useState<'PROGRAMS' | 'GTK'>('PROGRAMS');
  const [programs, setPrograms] = useState<StudyProgramItem[]>([]);
  const [staff, setStaff] = useState<StaffProfileItem[]>([]);
  const [positions, setPositions] = useState<StaffPositionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Study Program form
  const [progCode, setProgCode] = useState('');
  const [progNameId, setProgNameId] = useState('');
  const [progSummaryId, setProgSummaryId] = useState('');
  const [progDescId, setProgDescId] = useState('');
  const [progNameEn, setProgNameEn] = useState('');
  const [progSummaryEn, setProgSummaryEn] = useState('');

  // Staff form
  const [staffType, setStaffType] = useState<'TEACHER' | 'STAFF'>('TEACHER');
  const [fullName, setFullName] = useState('');
  const [positionId, setPositionId] = useState('');
  const [department, setDepartment] = useState('');
  const [bioId, setBioId] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [progRes, staffRes, posRes] = await Promise.all([
        apiRequest<{ items: StudyProgramItem[] }>('/api/v1/admin/school/study-programs'),
        apiRequest<{ items: StaffProfileItem[] }>('/api/v1/admin/school/staff'),
        apiRequest<{ items: StaffPositionItem[] }>('/api/v1/admin/school/staff-positions'),
      ]);
      setPrograms(progRes.items);
      setStaff(staffRes.items);
      setPositions(posRes.items);
      if (!positionId && posRes.items[0]) setPositionId(posRes.items[0].id);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat data akademik.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/admin/school/study-programs', {
        method: 'POST',
        body: {
          code: progCode.trim(),
          nameId: progNameId.trim(),
          summaryId: progSummaryId.trim(),
          descriptionId: progDescId.trim() || progSummaryId.trim(),
          nameEn: progNameEn.trim(),
          summaryEn: progSummaryEn.trim(),
          descriptionEn: progSummaryEn.trim(),
          isActive: true,
        },
      });
      setProgCode('');
      setProgNameId('');
      setProgSummaryId('');
      setProgDescId('');
      setProgNameEn('');
      setProgSummaryEn('');
      setToast({ type: 'success', message: 'Program keahlian berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menambah program keahlian.' });
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/v1/admin/school/staff', {
        method: 'POST',
        body: {
          staffType,
          fullName: fullName.trim(),
          positionId: positionId || null,
          department: department.trim() || null,
          bioId: bioId.trim() || null,
          isVisible: true,
        },
      });
      setFullName('');
      setDepartment('');
      setBioId('');
      setToast({ type: 'success', message: 'Data GTK berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menambah data GTK.' });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl font-bold text-slate-900">Program Keahlian & GTK</h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola kompetensi keahlian vokasi serta direktori resmi Guru dan Tenaga Kependidikan yang terintegrasi otomatis ke Visual Website Builder.
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('PROGRAMS')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === 'PROGRAMS'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Program Keahlian ({programs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('GTK')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === 'GTK'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Guru & Tenaga Kependidikan ({staff.length})
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Memuat data akademik...
        </div>
      ) : tab === 'PROGRAMS' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {canManage && (
            <form
              onSubmit={(e) => void handleCreateProgram(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-display text-sm font-bold text-slate-900">Tambah Program Keahlian</h2>
              <div>
                <label htmlFor="prog-code" className="block text-xs font-semibold text-slate-700">
                  Kode Program *
                </label>
                <input
                  id="prog-code"
                  type="text"
                  required
                  value={progCode}
                  onChange={(e) => setProgCode(e.target.value)}
                  placeholder="Contoh: TJKT / RPL / AKL"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                />
              </div>
              <div>
                <label htmlFor="prog-name-id" className="block text-xs font-semibold text-slate-700">
                  Nama Program (ID) *
                </label>
                <input
                  id="prog-name-id"
                  type="text"
                  required
                  value={progNameId}
                  onChange={(e) => setProgNameId(e.target.value)}
                  placeholder="Teknik Jaringan Komputer dan Telekomunikasi"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="prog-summary-id" className="block text-xs font-semibold text-slate-700">
                  Ringkasan Kompetensi (ID) *
                </label>
                <textarea
                  id="prog-summary-id"
                  rows={2}
                  required
                  value={progSummaryId}
                  onChange={(e) => setProgSummaryId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="prog-name-en" className="block text-xs font-semibold text-slate-700">
                  Program Name (EN)
                </label>
                <input
                  id="prog-name-en"
                  type="text"
                  value={progNameEn}
                  onChange={(e) => setProgNameEn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="prog-summary-en" className="block text-xs font-semibold text-slate-700">
                  Summary (EN)
                </label>
                <textarea
                  id="prog-summary-en"
                  rows={2}
                  value={progSummaryEn}
                  onChange={(e) => setProgSummaryEn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Simpan Program Keahlian</span>
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Daftar Program Keahlian</h2>
            {programs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Belum ada program keahlian ditambahkan. Tambahkan jurusan resmi sekolah melalui formulir di samping.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {programs.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="mr-2 font-mono text-xs text-[#1D4ED8]">{p.code}</span>
                        {p.nameId}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{p.summaryId}</p>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        Status: {p.isActive ? 'AKTIF' : 'NONAKTIF'}
                      </p>
                    </div>
                    {canManage && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/school/study-programs/${p.id}`, {
                              method: 'PATCH',
                              body: { isActive: !p.isActive },
                            });
                            await loadAll();
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600"
                        >
                          {p.isActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/school/study-programs/${p.id}`, { method: 'DELETE' });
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
              onSubmit={(e) => void handleCreateStaff(e)}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-display text-sm font-bold text-slate-900">Tambah Data GTK Resmi</h2>
              <p className="text-[11px] text-slate-500">
                Masukkan hanya nama pendidik/staf terverifikasi sekolah.
              </p>
              <select
                value={staffType}
                onChange={(e) => setStaffType(e.target.value as 'TEACHER' | 'STAFF')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="TEACHER">Guru (TEACHER)</option>
                <option value="STAFF">Tenaga Kependidikan (STAFF)</option>
              </select>
              <input
                type="text"
                required
                placeholder="Nama Lengkap & Gelar *"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <select
                value={positionId}
                onChange={(e) => setPositionId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">— Pilih Jabatan —</option>
                {positions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {pos.nameId}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Bidang / Mata Pelajaran"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                placeholder="Biografi singkat (opsional)"
                value={bioId}
                onChange={(e) => setBioId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Simpan Data GTK</span>
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Direktori Guru & Tenaga Kependidikan</h2>
            {staff.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Belum ada data GTK dipublikasikan. Sistem tidak menampilkan data personel fiktif.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {staff.map((s) => (
                  <li key={s.id} className="flex items-start justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{s.fullName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {s.staffType} · {s.positionNameId || 'Tanpa Jabatan'}
                        {s.department ? ` · ${s.department}` : ''}
                      </p>
                    </div>
                    {canManage && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/school/staff/${s.id}`, {
                              method: 'PATCH',
                              body: { isVisible: !s.isVisible },
                            });
                            await loadAll();
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600"
                        >
                          {s.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/v1/admin/school/staff/${s.id}`, { method: 'DELETE' });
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
      )}
    </div>
  );
}
