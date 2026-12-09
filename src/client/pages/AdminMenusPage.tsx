import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CornerDownRight,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { NavItemNode, NavMenuDetail } from '../../shared/cmsTypes';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

export function AdminMenusPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('menus.manage');

  const [menus, setMenus] = useState<NavMenuDetail[]>([]);
  const [activeMenuId, setActiveMenuId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelId, setLabelId] = useState('');
  const [labelEn, setLabelEn] = useState('');
  const [slugPath, setSlugPath] = useState('/id/');
  const [parentId, setParentId] = useState<string>('');
  const [targetBlank, setTargetBlank] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadMenus = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: NavMenuDetail[] }>('/api/v1/admin/menus');
      setMenus(res.items);
      if (!activeMenuId && res.items[0]) {
        setActiveMenuId(res.items[0].id);
      }
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat menu navigasi.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMenus();
  }, []);

  const currentMenu = menus.find((m) => m.id === activeMenuId) || menus[0];

  const resetForm = () => {
    setEditingId(null);
    setLabelId('');
    setLabelEn('');
    setSlugPath('/id/');
    setParentId('');
    setTargetBlank(false);
    setIsVisible(true);
  };

  const handleSelectMenu = (menuId: string) => {
    setActiveMenuId(menuId);
    resetForm();
  };

  const startEdit = (item: NavItemNode) => {
    setEditingId(item.id);
    setLabelId(item.labelId);
    setLabelEn(item.labelEn);
    setSlugPath(item.slugPath);
    setParentId(item.parentId || '');
    setTargetBlank(item.targetBlank);
    setIsVisible(item.isVisible);
  };

  const handleSubmitItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMenu) return;
    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/v1/admin/menus/items/${editingId}`, {
          method: 'PATCH',
          body: {
            labelId: labelId.trim(),
            labelEn: labelEn.trim(),
            slugPath: slugPath.trim(),
            parentId: parentId || null,
            targetBlank,
            isVisible,
          },
        });
        setToast({ type: 'success', message: 'Item navigasi berhasil diperbarui.' });
      } else {
        await apiRequest(`/api/v1/admin/menus/${currentMenu.id}/items`, {
          method: 'POST',
          body: {
            labelId: labelId.trim(),
            labelEn: labelEn.trim(),
            slugPath: slugPath.trim(),
            parentId: parentId || null,
            targetBlank,
            isVisible,
          },
        });
        setToast({ type: 'success', message: 'Item navigasi berhasil ditambahkan.' });
      }
      resetForm();
      await loadMenus();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menyimpan item menu.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVisible = async (item: NavItemNode) => {
    try {
      await apiRequest(`/api/v1/admin/menus/items/${item.id}`, {
        method: 'PATCH',
        body: { isVisible: !item.isVisible },
      });
      await loadMenus();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal mengubah visibilitas.' });
    }
  };

  const handleDelete = async (item: NavItemNode) => {
    try {
      await apiRequest(`/api/v1/admin/menus/items/${item.id}`, { method: 'DELETE' });
      if (editingId === item.id) resetForm();
      setToast({ type: 'success', message: `Menu "${item.labelId}" dihapus.` });
      await loadMenus();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menghapus menu.' });
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    if (!currentMenu) return;
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= currentMenu.items.length) return;
    const next = [...currentMenu.items];
    const [moved] = next.splice(index, 1);
    next.splice(nextIdx, 0, moved);
    try {
      await apiRequest(`/api/v1/admin/menus/${currentMenu.id}/reorder`, {
        method: 'POST',
        body: { orderedIds: next.map((i) => i.id) },
      });
      await loadMenus();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal mengubah urutan.' });
    }
  };

  const topLevelCandidates = (currentMenu?.items || []).filter(
    (item) => !item.parentId && item.id !== editingId
  );

  const parentLookup = new Map<string, NavItemNode>();
  for (const item of currentMenu?.items || []) {
    parentLookup.set(item.id, item);
  }

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Menu Navigasi Website</h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola tautan navigasi bilingual pada Header (termasuk submenu dropdown 1 tingkat), Mobile Drawer, Footer, dan menu CTA secara dinamis dengan validasi URL HTTPS aman.
        </p>
      </div>

      {/* Menu selector tabs */}
      <div className="flex flex-wrap gap-2">
        {menus.map((menu) => (
          <button
            key={menu.id}
            type="button"
            onClick={() => handleSelectMenu(menu.id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              currentMenu?.id === menu.id
                ? 'bg-[#0B1F3A] text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {menu.code} ({menu.location}) · {menu.items.length} item
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Add / Edit item form */}
        {canManage && currentMenu && (
          <form
            onSubmit={(e) => void handleSubmitItem(e)}
            className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#0B1F3A]">
                {editingId ? 'Edit Item Navigasi' : `Tambah Item ke ${currentMenu.code}`}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Batal</span>
                </button>
              )}
            </div>

            <div>
              <label htmlFor="nav-label-id" className="block text-xs font-semibold text-slate-700">
                Label (Bahasa Indonesia) *
              </label>
              <input
                id="nav-label-id"
                type="text"
                required
                value={labelId}
                onChange={(e) => setLabelId(e.target.value)}
                placeholder="Contoh: Profil Sekolah"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nav-label-en" className="block text-xs font-semibold text-slate-700">
                Label (English)
              </label>
              <input
                id="nav-label-en"
                type="text"
                value={labelEn}
                onChange={(e) => setLabelEn(e.target.value)}
                placeholder="School Profile"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="nav-slug" className="block text-xs font-semibold text-slate-700">
                Target Path / URL *
              </label>
              <input
                id="nav-slug"
                type="text"
                required
                value={slugPath}
                onChange={(e) => setSlugPath(e.target.value)}
                placeholder="/id/profil atau https://elearning.sekolah.sch.id"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Gunakan path internal (<code>/...</code>), anchor (<code>#...</code>), atau URL eksternal wajib <code>https://</code>.
              </p>
            </div>

            <div>
              <label htmlFor="nav-parent" className="block text-xs font-semibold text-slate-700">
                Menu Induk (Dropdown Submenu)
              </label>
              <select
                id="nav-parent"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
              >
                <option value="">— Menu Tingkat Utama (Top Level) —</option>
                {topLevelCandidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    Submenu dari: {candidate.labelId}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={targetBlank}
                  onChange={(e) => setTargetBlank(e.target.checked)}
                />
                <span>Buka di tab baru (noopener noreferrer)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isVisible}
                  onChange={(e) => setIsVisible(e.target.checked)}
                />
                <span>Tampilkan pada portal publik</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {editingId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Tambah Tautan'}</span>
            </button>
          </form>
        )}

        {/* Item list */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <h2 className="font-display text-sm font-bold text-[#0B1F3A]">Daftar Tautan Aktif</h2>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500">Memuat menu...</p>
          ) : !currentMenu || currentMenu.items.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Belum ada item menu pada {currentMenu?.code}. Website publik menggunakan navigasi bawaan hingga Anda menambahkan item di sini.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {currentMenu.items.map((item, idx) => {
                const parentNode = item.parentId ? parentLookup.get(item.parentId) : null;
                const isExternal = item.slugPath.startsWith('https://');
                return (
                  <li
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3 ${
                      parentNode ? 'pl-6' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {parentNode && (
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        )}
                        <p className="text-sm font-semibold text-slate-900">
                          {item.labelId}
                          {item.labelEn && (
                            <span className="ml-1.5 font-normal text-slate-500">/ {item.labelEn}</span>
                          )}
                        </p>
                        {isExternal && (
                          <ExternalLink className="h-3 w-3 text-[#1D4ED8]" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {item.slugPath} · {item.isVisible ? 'Tampil' : 'Disembunyikan'}
                        {parentNode ? ` · Submenu dari "${parentNode.labelId}"` : ''}
                      </p>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          aria-label={`Edit ${item.labelId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleMove(idx, -1)}
                          aria-label={`Naikkan ${item.labelId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === currentMenu.items.length - 1}
                          onClick={() => void handleMove(idx, 1)}
                          aria-label={`Turunkan ${item.labelId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleVisible(item)}
                          aria-label={`Ubah visibilitas ${item.labelId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600"
                        >
                          {item.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          aria-label={`Hapus ${item.labelId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
