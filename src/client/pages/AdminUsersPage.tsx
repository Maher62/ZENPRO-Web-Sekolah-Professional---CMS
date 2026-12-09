import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Shield, UserCheck, UserX, X } from 'lucide-react';
import type { RoleCode, UserListItem } from '../../shared/types';
import { ToastBanner, type ToastMessage } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest } from '../lib/api';

const ALL_ROLE_OPTIONS: Array<{ code: RoleCode; label: string }> = [
  { code: 'SUPER_ADMIN', label: 'SUPER_ADMIN' },
  { code: 'ADMIN', label: 'ADMIN' },
  { code: 'EDITOR', label: 'EDITOR' },
  { code: 'CONTRIBUTOR', label: 'CONTRIBUTOR' },
  { code: 'PPDB_OPERATOR', label: 'PPDB_OPERATOR' },
  { code: 'COMPLAINT_HANDLER', label: 'COMPLAINT_HANDLER' },
];

export function AdminUsersPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const canCreate = hasPermission('users.create');
  const canUpdate = hasPermission('users.update');
  const canAssignRoles = hasPermission('roles.assign');
  const isSuperAdmin = currentUser?.roles.includes('SUPER_ADMIN') ?? false;

  const [users, setUsers] = useState<UserListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Create user dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRoles, setNewRoles] = useState<RoleCode[]>(['EDITOR']);
  const [creating, setCreating] = useState(false);

  // Edit roles dialog
  const [editingUser, setEditingUser] = useState<UserListItem | null>(null);
  const [editRoles, setEditRoles] = useState<RoleCode[]>([]);
  const [savingRoles, setSavingRoles] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (roleFilter) qs.set('role', roleFilter);
      const res = await apiRequest<{ items: UserListItem[]; total: number }>(
        `/api/v1/admin/users?${qs.toString()}`
      );
      setUsers(res.items);
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.',
      });
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => {
    document.title = 'Manajemen Pengguna — ZENPRO School CMS';
    void loadUsers();
  }, [loadUsers]);

  const toggleRoleInList = (list: RoleCode[], code: RoleCode): RoleCode[] =>
    list.includes(code) ? list.filter((r) => r !== code) : [...list, code];

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newRoles.length === 0) {
      setToast({ id: String(Date.now()), tone: 'error', text: 'Pilih minimal satu peran.' });
      return;
    }
    setCreating(true);
    try {
      await apiRequest('/api/v1/admin/users', {
        method: 'POST',
        body: { fullName: newName, email: newEmail, password: newPassword, roles: newRoles },
      });
      setCreateOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRoles(['EDITOR']);
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: 'Pengguna baru berhasil ditambahkan dan dicatat pada Audit Log.',
      });
      await loadUsers();
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal membuat pengguna.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (target: UserListItem) => {
    try {
      await apiRequest(`/api/v1/admin/users/${target.id}/status`, {
        method: 'PATCH',
        body: { isActive: !target.isActive },
      });
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Akun ${target.email} berhasil ${target.isActive ? 'dinonaktifkan' : 'diaktifkan'}.`,
      });
      await loadUsers();
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memperbarui status pengguna.',
      });
    }
  };

  const openRoleEditor = (target: UserListItem) => {
    setEditingUser(target);
    setEditRoles(target.roles);
  };

  const handleSaveRoles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || editRoles.length === 0) return;
    setSavingRoles(true);
    try {
      await apiRequest(`/api/v1/admin/users/${editingUser.id}/roles`, {
        method: 'PATCH',
        body: { roles: editRoles },
      });
      setEditingUser(null);
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Peran untuk ${editingUser.email} berhasil diperbarui.`,
      });
      await loadUsers();
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menyimpan peran pengguna.',
      });
    } finally {
      setSavingRoles(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
            Manajemen Pengguna
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola akun administrator, editor konten, operator PPDB, dan petugas pengaduan dengan penegakan RBAC pada backend.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 self-start whitespace-nowrap rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 sm:self-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Pengguna</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cari nama atau email pengguna"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau email..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter berdasarkan peran"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="">Semua Peran</option>
          {ALL_ROLE_OPTIONS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {/* Users Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat data pengguna...</div>
        ) : users.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Tidak ada pengguna yang cocok dengan filter pencarian.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Nama & Email</th>
                  <th className="px-5 py-3 font-semibold">Peran</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Login Terakhir</th>
                  <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{u.fullName}</p>
                        <p className="font-mono text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-700">
                        {u.roles.join(' · ') || '—'}
                      </td>
                      <td className="px-5 py-3.5 font-semibold">
                        <span className={u.isActive ? 'text-emerald-700' : 'text-red-700'}>
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-slate-500 tabular-nums">
                        {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('id-ID') : 'Belum pernah'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canAssignRoles && (
                            <button
                              type="button"
                              onClick={() => openRoleEditor(u)}
                              aria-label={`Ubah peran ${u.email}`}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Peran</span>
                            </button>
                          )}
                          {canUpdate && !isSelf && (
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(u)}
                              aria-label={`${u.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${u.email}`}
                              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium ${
                                u.isActive
                                  ? 'border-red-200 text-red-700 hover:bg-red-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {u.isActive ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Nonaktifkan</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Aktifkan</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 id="create-user-title" className="font-display text-lg font-bold text-[#0B1F3A]">
                Tambah Pengguna CMS Baru
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Tutup dialog"
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="mt-5 space-y-4">
              <div>
                <label htmlFor="new-user-name" className="block text-xs font-semibold text-slate-700">
                  Nama Lengkap
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  required
                  minLength={3}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-user-email" className="block text-xs font-semibold text-slate-700">
                  Email
                </label>
                <input
                  id="new-user-email"
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-user-password" className="block text-xs font-semibold text-slate-700">
                  Kata Sandi Awal (min. 10 karakter, huruf besar, kecil, angka, simbol)
                </label>
                <input
                  id="new-user-password"
                  type="password"
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <fieldset>
                <legend className="text-xs font-semibold text-slate-700">Peran (RBAC)</legend>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {ALL_ROLE_OPTIONS.filter((r) => isSuperAdmin || r.code !== 'SUPER_ADMIN').map(
                    (role) => (
                      <label
                        key={role.code}
                        className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-700 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={newRoles.includes(role.code)}
                          onChange={() => setNewRoles((prev) => toggleRoleInList(prev, role.code))}
                          className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                        />
                        <span>{role.label}</span>
                      </label>
                    )
                  )}
                </div>
              </fieldset>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {creating ? 'Menyimpan...' : 'Simpan Pengguna'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Roles Modal */}
      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-roles-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 id="edit-roles-title" className="font-display text-lg font-bold text-[#0B1F3A]">
                Atur Peran Pengguna
              </h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Tutup dialog peran"
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-500">{editingUser.email}</p>

            <form onSubmit={handleSaveRoles} className="mt-5 space-y-3">
              <div className="grid grid-cols-1 gap-2">
                {ALL_ROLE_OPTIONS.filter((r) => isSuperAdmin || r.code !== 'SUPER_ADMIN').map(
                  (role) => (
                    <label
                      key={role.code}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono text-slate-800 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={editRoles.includes(role.code)}
                        onChange={() => setEditRoles((prev) => toggleRoleInList(prev, role.code))}
                        className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                      />
                      <span>{role.label}</span>
                    </label>
                  )
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingRoles || editRoles.length === 0}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {savingRoles ? 'Menyimpan...' : 'Perbarui Peran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
