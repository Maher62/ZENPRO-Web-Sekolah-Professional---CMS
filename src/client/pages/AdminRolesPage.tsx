import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Save, Shield, X } from 'lucide-react';
import type { RoleDetail } from '../../shared/types';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface CatalogPermission {
  id: string;
  code: string;
  module: string;
  name: string;
  description: string;
}

export function AdminRolesPage() {
  const { user, hasPermission } = useAuth();
  const [roles, setRoles] = useState<RoleDetail[]>([]);
  const [allPermissions, setAllPermissions] = useState<CatalogPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const canAssignRoles = hasPermission('roles.assign');
  const isSuperAdmin = Boolean(user?.roles.includes('SUPER_ADMIN'));

  const loadRoles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        items: RoleDetail[];
        allPermissions?: CatalogPermission[];
      }>('/api/v1/admin/roles');
      setRoles(res.items || []);
      setAllPermissions(res.allPermissions || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar peran.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Role & Permissions — ZENPRO School CMS';
    void loadRoles();
  }, [loadRoles]);

  const startEditing = (role: RoleDetail) => {
    setEditingRoleId(role.id);
    setSelectedCodes(new Set(role.permissions.map((p) => p.code)));
    setNotice(null);
    setError(null);
  };

  const togglePermission = (code: string) => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) {
        next.delete(code);
      } else {
        next.add(code);
      }
      return next;
    });
  };

  const savePermissions = async (role: RoleDetail) => {
    if (selectedCodes.size === 0) {
      setError('Setiap peran harus memiliki minimal satu izin.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/roles/${role.id}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissionCodes: Array.from(selectedCodes) }),
      });
      setNotice(`Hak akses untuk peran ${role.name} (${role.code}) berhasil diperbarui.`);
      setEditingRoleId(null);
      await loadRoles();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hak akses peran.');
    } finally {
      setSaving(false);
    }
  };

  // Group allPermissions by module for clean editing
  const groupedPerms = allPermissions.reduce<Record<string, CatalogPermission[]>>((acc, perm) => {
    if (!acc[perm.module]) acc[perm.module] = [];
    acc[perm.module].push(perm);
    return acc;
  }, {});

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
          Matriks Role &amp; Permissions (RBAC)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Seluruh hak akses granular — termasuk pengelolaan Video YouTube, Social Media, dan persetujuan konten — ditegakkan secara ketat di backend.
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="grid gap-5">
        {roles.map((role) => {
          const isEditing = editingRoleId === role.id;
          const canEditThisRole = canAssignRoles && role.code !== 'SUPER_ADMIN';

          return (
            <section key={role.id} className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="flex flex-wrap items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
                    <Shield className="h-4 w-4 text-[#1D4ED8]" />
                    <span>{role.name}</span>
                    <span className="font-mono text-xs font-medium text-slate-500">
                      {role.code}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{role.description}</p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <p className="font-mono text-xs text-slate-600 tabular-nums">
                    {role.userCount} pengguna · {role.permissions.length} izin
                  </p>
                  {canEditThisRole && !isEditing && (
                    <button
                      type="button"
                      onClick={() => startEditing(role)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Atur Izin</span>
                    </button>
                  )}
                </div>
              </div>

              {isEditing ? (
                <div className="mt-4 space-y-5">
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {Object.entries(groupedPerms).map(([moduleName, perms]) => (
                      <div
                        key={moduleName}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#0B1F3A]">
                          {moduleName}
                        </p>
                        <div className="mt-2.5 space-y-2">
                          {perms.map((perm) => {
                            const restricted =
                              !isSuperAdmin &&
                              ['system.config', 'backup.manage', 'roles.assign'].includes(perm.code);
                            const checked = selectedCodes.has(perm.code);
                            return (
                              <label
                                key={perm.code}
                                className={`flex items-start gap-2 text-xs ${
                                  restricted ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={restricted}
                                  checked={checked}
                                  onChange={() => togglePermission(perm.code)}
                                  className="mt-0.5"
                                />
                                <span>
                                  <span className="block font-mono text-[11px] font-semibold text-slate-800">
                                    {perm.code}
                                  </span>
                                  <span className="text-[11px] text-slate-500">{perm.name}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => setEditingRoleId(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Batal</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void savePermissions(role)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#132F55] disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{saving ? 'Menyimpan...' : 'Simpan Hak Akses'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                  {role.permissions.map((perm) => (
                    <div key={perm.id} className="text-xs">
                      <span className="font-mono font-medium text-slate-800">{perm.code}</span>
                      <span className="ml-2 text-slate-500">{perm.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
