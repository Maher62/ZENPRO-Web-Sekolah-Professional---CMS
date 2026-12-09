import React, { useEffect, useState } from 'react';
import { ExternalLink, FileText, Layers, Plus, Trash2, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PAGE_TEMPLATES } from '../../shared/builderSchema';
import type { SitePageDetail, SitePageItem } from '../../shared/cmsTypes';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

export function AdminPagesPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('pages.write');
  const canPublish = hasPermission('pages.publish');
  const navigate = useNavigate();

  const [pages, setPages] = useState<SitePageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [titleId, setTitleId] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [slug, setSlug] = useState('');
  const [templateCode, setTemplateCode] = useState('SCHOOL_PROFILE');
  const [isHomepage, setIsHomepage] = useState(false);
  const [creating, setCreating] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadPages = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: SitePageItem[] }>('/api/v1/admin/pages');
      setPages(res.items);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat daftar halaman.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPages();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await apiRequest<{ item: SitePageDetail }>('/api/v1/admin/pages', {
        method: 'POST',
        body: {
          titleId: titleId.trim(),
          titleEn: titleEn.trim(),
          slug: slug.trim() || undefined,
          templateCode,
          isHomepage,
        },
      });
      setModalOpen(false);
      navigate(`/admin/builder/${res.item.id}`);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal membuat halaman.' });
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePublish = async (page: SitePageItem) => {
    try {
      const endpoint = page.status === 'PUBLISHED' ? 'unpublish' : 'publish';
      await apiRequest(`/api/v1/admin/pages/${page.id}/${endpoint}`, {
        method: 'POST',
        body: { publishEnTranslation: Boolean(page.titleEn.trim()) },
      });
      setToast({
        type: 'success',
        message: page.status === 'PUBLISHED' ? 'Halaman dikembalikan ke Draft.' : 'Halaman berhasil diterbitkan.',
      });
      void loadPages();
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal mengubah status halaman.' });
    }
  };

  const handleDelete = async (page: SitePageItem) => {
    try {
      await apiRequest(`/api/v1/admin/pages/${page.id}`, { method: 'DELETE' });
      setPages((prev) => prev.filter((p) => p.id !== page.id));
      setToast({ type: 'success', message: `Halaman "${page.titleId}" telah dihapus.` });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menghapus halaman.' });
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Kelola Halaman Website</h1>
          <p className="mt-1 text-sm text-slate-600">
            Buat halaman statis maupun halaman beranda khusus sekolah, lalu susun tata letaknya secara visual melalui Visual Website Builder.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setTitleId('');
              setTitleEn('');
              setSlug('');
              setTemplateCode('SCHOOL_PROFILE');
              setIsHomepage(false);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            <span>Buat Halaman Baru</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Memuat daftar halaman...
        </div>
      ) : pages.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FileText className="h-10 w-10 text-slate-400" />
          <p className="mt-3 font-display text-base font-bold text-slate-900">Belum ada halaman custom</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Buat halaman dari template resmi (Beranda Sekolah, Profil & Fasilitas, PPDB/SPMB, atau Halaman Kosong) dan edit langsung di Visual Website Builder.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Halaman & URL</th>
                <th className="px-4 py-3 font-semibold">Template & Blok</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pages.map((page) => (
                <tr key={page.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">
                      {page.titleId}
                      {page.isHomepage && (
                        <span className="ml-2 font-mono text-[11px] font-semibold text-[#1D4ED8]">
                          [BERANDA]
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">/id/p/{page.slug}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600 tabular-nums">
                    {page.templateCode} · {page.sectionsCount} blok
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        page.status === 'PUBLISHED' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {page.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-2">
                      <Link
                        to={`/admin/builder/${page.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0B1F3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#132F55]"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>Visual Builder</span>
                      </Link>
                      {canPublish && (
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(page)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {page.status === 'PUBLISHED' ? 'Tarik ke Draft' : 'Terbitkan'}
                        </button>
                      )}
                      {page.status === 'PUBLISHED' && (
                        <Link
                          to={page.isHomepage ? '/id/' : `/id/p/${page.slug}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50"
                        >
                          <span>Lihat</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(page)}
                          aria-label={`Hapus halaman ${page.titleId}`}
                          className="rounded-lg border border-slate-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Buat Halaman Baru"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-base font-bold text-slate-900">Buat Halaman Baru</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="page-title-id" className="block text-xs font-semibold text-slate-700">
                  Judul Halaman (Bahasa Indonesia) *
                </label>
                <input
                  id="page-title-id"
                  type="text"
                  required
                  value={titleId}
                  onChange={(e) => setTitleId(e.target.value)}
                  placeholder="Contoh: Profil & Program Unggulan"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="page-title-en" className="block text-xs font-semibold text-slate-700">
                    Page Title (English)
                  </label>
                  <input
                    id="page-title-en"
                    type="text"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    placeholder="Profile & Programs"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="page-slug" className="block text-xs font-semibold text-slate-700">
                    URL Slug
                  </label>
                  <input
                    id="page-slug"
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="profil-unggulan"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="page-template" className="block text-xs font-semibold text-slate-700">
                  Pilih Template Awal
                </label>
                <select
                  id="page-template"
                  value={templateCode}
                  onChange={(e) => setTemplateCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {PAGE_TEMPLATES.map((tpl) => (
                    <option key={tpl.code} value={tpl.code}>
                      {tpl.nameId} — {tpl.description}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 pt-1 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isHomepage}
                  onChange={(e) => setIsHomepage(e.target.checked)}
                />
                <span>Jadikan sebagai halaman Beranda utama (/id/ & /en/) saat diterbitkan</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                {creating ? 'Membuat...' : 'Buat & Buka Visual Builder'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
