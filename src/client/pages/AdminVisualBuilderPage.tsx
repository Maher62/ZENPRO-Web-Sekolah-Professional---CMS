import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Monitor,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  addBlockToList,
  createHistoryState,
  deleteBlockFromList,
  duplicateBlockInList,
  pushHistoryState,
  redoHistoryState,
  reorderBlockInList,
  toggleBlockVisibilityInList,
  undoHistoryState,
  updateBlockPropsInList,
  type HistoryState,
} from '../../shared/builderHistory';
import {
  BLOCK_CATALOG,
  createDefaultProps,
  instantiateTemplateBlocks,
  PAGE_TEMPLATES,
  type BlockType,
  type BuilderBlock,
} from '../../shared/builderSchema';
import type {
  PageRevisionItem,
  PublicCmsBundle,
  SitePageDetail,
  SitePageItem,
} from '../../shared/cmsTypes';
import type { Locale } from '../../shared/types';
import { BlockInspector } from '../components/builder/BlockInspector';
import { BlockRenderer } from '../components/builder/BlockRenderer';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';

function makeBlockId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `blk-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function AdminVisualBuilderPage() {
  const { pageId } = useParams<{ pageId?: string }>();
  const navigate = useNavigate();
  const { identity } = usePublicIdentity();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('website.builder.edit');
  const canPublish = hasPermission('pages.publish');

  const [pages, setPages] = useState<SitePageItem[]>([]);
  const [pageDetail, setPageDetail] = useState<SitePageDetail | null>(null);
  const [cmsPreview, setCmsPreview] = useState<PublicCmsBundle | null>(null);
  const [loading, setLoading] = useState(true);

  const [history, setHistory] = useState<HistoryState<BuilderBlock[]>>(createHistoryState([]));
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewLocale, setPreviewLocale] = useState<Locale>('id');

  // Editable page metadata
  const [titleId, setTitleId] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [slug, setSlug] = useState('');
  const [isHomepage, setIsHomepage] = useState(false);
  const [saveNote, setSaveNote] = useState('');

  // Revisions drawer
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [revisions, setRevisions] = useState<PageRevisionItem[]>([]);
  const [loadingRevisions, setLoadingRevisions] = useState(false);

  // Drag state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const blocks = history.present;
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) || null;

  const loadPageDetail = async (id: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ item: SitePageDetail }>(`/api/v1/admin/pages/${id}`);
      const d = res.item;
      setPageDetail(d);
      setTitleId(d.titleId);
      setTitleEn(d.titleEn);
      setSlug(d.slug);
      setIsHomepage(d.isHomepage);
      setHistory(createHistoryState(d.sections));
      setSelectedBlockId(d.sections[0]?.id || null);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat halaman.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [pagesRes, cmsRes] = await Promise.all([
          apiRequest<{ items: SitePageItem[] }>('/api/v1/admin/pages'),
          apiRequest<PublicCmsBundle>(`/api/v1/public/cms?locale=${previewLocale}`),
        ]);
        if (!active) return;
        setPages(pagesRes.items);
        setCmsPreview(cmsRes);

        const targetId = pageId || pagesRes.items[0]?.id;
        if (targetId) {
          await loadPageDetail(targetId);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (!active) return;
        setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat Visual Builder.' });
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [pageId]);

  useEffect(() => {
    apiRequest<PublicCmsBundle>(`/api/v1/public/cms?locale=${previewLocale}`)
      .then(setCmsPreview)
      .catch(() => {});
  }, [previewLocale]);

  const commitBlocks = (next: BuilderBlock[]) => {
    setHistory((prev) => pushHistoryState(prev, next));
  };

  const handleAddBlock = (blockType: BlockType, insertAt?: number) => {
    const newId = makeBlockId();
    const next = addBlockToList(blocks, blockType, newId, insertAt);
    commitBlocks(next);
    setSelectedBlockId(newId);
  };

  const handleUpdateProps = (blockId: string, nextProps: Record<string, unknown>) => {
    commitBlocks(updateBlockPropsInList(blocks, blockId, nextProps));
  };

  const handleDuplicate = (blockId: string) => {
    const newId = makeBlockId();
    const next = duplicateBlockInList(blocks, blockId, newId);
    commitBlocks(next);
    setSelectedBlockId(newId);
  };

  const handleDeleteBlock = (blockId: string) => {
    const next = deleteBlockFromList(blocks, blockId);
    commitBlocks(next);
    if (selectedBlockId === blockId) {
      setSelectedBlockId(next[0]?.id || null);
    }
  };

  const handleToggleVisible = (blockId: string) => {
    commitBlocks(toggleBlockVisibilityInList(blocks, blockId));
  };

  const handleMoveBlock = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= blocks.length) return;
    commitBlocks(reorderBlockInList(blocks, fromIdx, toIdx));
  };

  const handleUndo = () => setHistory((prev) => undoHistoryState(prev));
  const handleRedo = () => setHistory((prev) => redoHistoryState(prev));

  const handleApplyTemplate = (templateCode: string) => {
    const fresh = instantiateTemplateBlocks(templateCode, makeBlockId);
    commitBlocks(fresh);
    setSelectedBlockId(fresh[0]?.id || null);
    setToast({
      type: 'success',
      message: `Template ${templateCode} diterapkan ke kanvas (Anda bisa Undo atau Simpan Draft).`,
    });
  };

  const handleQuickCreatePage = async (templateCode: string) => {
    setSaving(true);
    try {
      const tpl = PAGE_TEMPLATES.find((t) => t.code === templateCode) || PAGE_TEMPLATES[0];
      const suffix = Math.floor(Date.now() / 1000) % 10000;
      const res = await apiRequest<{ item: SitePageDetail }>('/api/v1/admin/pages', {
        method: 'POST',
        body: {
          titleId: tpl.nameId,
          titleEn: tpl.nameEn,
          slug: `${tpl.code.toLowerCase().replace(/_/g, '-')}-${suffix}`,
          templateCode: tpl.code,
          isHomepage: templateCode === 'SCHOOL_HOMEPAGE' && pages.length === 0,
        },
      });
      setPages((prev) => [res.item, ...prev]);
      navigate(`/admin/builder/${res.item.id}`, { replace: true });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal membuat halaman.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async (): Promise<boolean> => {
    if (!pageDetail) return false;
    setSaving(true);
    try {
      const res = await apiRequest<{ item: SitePageDetail; versionNumber: number }>(
        `/api/v1/admin/pages/${pageDetail.id}/builder`,
        {
          method: 'PUT',
          body: {
            titleId: titleId.trim() || pageDetail.titleId,
            titleEn: titleEn.trim(),
            slug: slug.trim() || pageDetail.slug,
            isHomepage,
            translationStatusEn: titleEn.trim() ? 'PUBLISHED' : 'DRAFT',
            note: saveNote.trim() || undefined,
            sections: blocks,
          },
        }
      );
      setPageDetail(res.item);
      setSaveNote('');
      setPages((prev) => prev.map((p) => (p.id === res.item.id ? { ...p, ...res.item } : p)));
      setToast({
        type: 'success',
        message: `Draft disimpan ke database (Revisi v${res.versionNumber}).`,
      });
      return true;
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menyimpan layout.' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!pageDetail) return;
    const saved = await handleSaveDraft();
    if (!saved) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ item: SitePageDetail }>(
        `/api/v1/admin/pages/${pageDetail.id}/publish`,
        {
          method: 'POST',
          body: { publishEnTranslation: Boolean(titleEn.trim()) },
        }
      );
      setPageDetail(res.item);
      setPages((prev) => prev.map((p) => (p.id === res.item.id ? { ...p, ...res.item } : p)));
      setToast({ type: 'success', message: 'Halaman berhasil diterbitkan ke website publik!' });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal menerbitkan halaman.' });
    } finally {
      setSaving(false);
    }
  };

  const openRevisions = async () => {
    if (!pageDetail) return;
    setRevisionsOpen(true);
    setLoadingRevisions(true);
    try {
      const res = await apiRequest<{ items: PageRevisionItem[] }>(
        `/api/v1/admin/pages/${pageDetail.id}/revisions`
      );
      setRevisions(res.items);
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memuat revisi.' });
    } finally {
      setLoadingRevisions(false);
    }
  };

  const handleRestoreRevision = async (rev: PageRevisionItem) => {
    if (!pageDetail) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ item: SitePageDetail; versionNumber: number }>(
        `/api/v1/admin/pages/${pageDetail.id}/revisions/${rev.id}/restore`,
        { method: 'POST' }
      );
      setPageDetail(res.item);
      setTitleId(res.item.titleId);
      setTitleEn(res.item.titleEn);
      setHistory(createHistoryState(res.item.sections));
      setSelectedBlockId(res.item.sections[0]?.id || null);
      setRevisionsOpen(false);
      setToast({
        type: 'success',
        message: `Revisi v${rev.versionNumber} berhasil dipulihkan menjadi v${res.versionNumber}.`,
      });
    } catch (err) {
      setToast({ type: 'error', message: err instanceof Error ? err.message : 'Gagal memulihkan revisi.' });
    } finally {
      setSaving(false);
    }
  };

  const viewportWidthClass =
    viewport === 'mobile'
      ? 'max-w-[390px]'
      : viewport === 'tablet'
        ? 'max-w-[768px]'
        : 'max-w-full';

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-600">
        Memuat Visual Website Builder...
      </div>
    );
  }

  if (!pageDetail) {
    return (
      <div className="space-y-6">
        {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="font-display text-2xl font-bold text-slate-900">Visual Website Builder</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
            Pilih salah satu template halaman sekolah di bawah ini untuk langsung memulai penyusunan tata letak visual dengan 17 komponen aman tervalidasi.
          </p>
          <div className="mt-6 grid gap-4 text-left sm:grid-cols-2">
            {PAGE_TEMPLATES.map((tpl) => (
              <div key={tpl.code} className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                <p className="font-mono text-[11px] font-semibold text-[#1D4ED8]">{tpl.code}</p>
                <h2 className="mt-1 font-display text-base font-bold text-slate-900">{tpl.nameId}</h2>
                <p className="mt-1 text-xs text-slate-600">{tpl.description}</p>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleQuickCreatePage(tpl.code)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Gunakan Template Ini</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const categories: Array<'Layout & Media' | 'School Dynamic' | 'Utilities'> = [
    'Layout & Media',
    'School Dynamic',
    'Utilities',
  ];

  return (
    <div className="space-y-4">
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}

      {/* Top Builder Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Pilih halaman"
            value={pageDetail.id}
            onChange={(e) => navigate(`/admin/builder/${e.target.value}`)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
          >
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.titleId} ({p.status})
              </option>
            ))}
          </select>

          <select
            aria-label="Terapkan template halaman"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                handleApplyTemplate(e.target.value);
                e.target.value = '';
              }
            }}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="">Terapkan Template...</option>
            {PAGE_TEMPLATES.map((t) => (
              <option key={t.code} value={t.code}>
                {t.nameId}
              </option>
            ))}
          </select>

          <span
            className={`font-mono text-[11px] font-semibold ${
              pageDetail.status === 'PUBLISHED' ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {pageDetail.status}
          </span>
        </div>

        {/* Viewport + Locale + Undo/Redo */}
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Viewport preview" className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                ['desktop', Monitor, 'Desktop'],
                ['tablet', Tablet, 'Tablet'],
                ['mobile', Smartphone, 'Mobile'],
              ] as const
            ).map(([key, Icon, label]) => (
              <button
                key={key}
                type="button"
                aria-label={`Preview ${label}`}
                aria-pressed={viewport === key}
                onClick={() => setViewport(key)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold ${
                  viewport === key ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <div role="group" aria-label="Preview language" className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(['id', 'en'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setPreviewLocale(loc)}
                className={`rounded px-2 py-1 font-mono text-[11px] font-semibold uppercase ${
                  previewLocale === loc ? 'bg-[#1D4ED8] text-white' : 'text-slate-600'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.past.length === 0}
              aria-label="Undo"
              title="Undo"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={history.future.length === 0}
              aria-label="Redo"
              title="Redo"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void openRevisions()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" />
              <span>Revisi</span>
            </button>
          </div>
        </div>

        {/* Save / Publish Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {pageDetail.status === 'PUBLISHED' && (
            <Link
              to={pageDetail.isHomepage ? `/${previewLocale}/` : `/${previewLocale}/p/${pageDetail.slug}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>Buka Publik</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}
          {canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDraft()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#132F55]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Draft'}</span>
            </button>
          )}
          {canPublish && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Terbitkan</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Page Metadata Bar */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-4">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Judul Halaman (ID)</label>
          <input
            type="text"
            value={titleId}
            onChange={(e) => setTitleId(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Page Title (EN)</label>
          <input
            type="text"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">URL Slug</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          />
        </div>
        <div className="flex flex-col justify-between">
          <label className="block text-[11px] font-semibold text-slate-600">Catatan Revisi</label>
          <div className="mt-1 flex items-center gap-2">
            <input
              type="text"
              value={saveNote}
              onChange={(e) => setSaveNote(e.target.value)}
              placeholder="Opsional..."
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <label className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isHomepage}
                onChange={(e) => setIsHomepage(e.target.checked)}
              />
              <span>Beranda</span>
            </label>
          </div>
        </div>
      </div>

      {/* 3-Column Visual Builder Workspace */}
      <div className="grid gap-4 xl:grid-cols-12">
        {/* Left: 17-Component Palette */}
        <aside className="rounded-xl border border-slate-200 bg-white p-3.5 xl:col-span-3">
          <p className="font-display text-xs font-bold text-slate-900">
            Palet Komponen ({BLOCK_CATALOG.length})
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Klik komponen untuk menambahkan ke kanvas halaman.
          </p>

          <div className="mt-3 max-h-[68vh] space-y-4 overflow-y-auto pr-1">
            {categories.map((cat) => (
              <div key={cat}>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {cat}
                </p>
                <div className="mt-1.5 space-y-1.5">
                  {BLOCK_CATALOG.filter((b) => b.category === cat).map((entry) => (
                    <button
                      key={entry.type}
                      type="button"
                      onClick={() => handleAddBlock(entry.type)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition-colors hover:border-[#1D4ED8] hover:bg-blue-50/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{entry.labelId}</p>
                        <p className="truncate text-[10px] text-slate-500">{entry.description}</p>
                      </div>
                      <Plus className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Center: Live Responsive Canvas */}
        <section className="rounded-xl border border-slate-200 bg-slate-100/80 p-3 sm:p-4 xl:col-span-6">
          <div className="mb-3 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono text-[11px] tabular-nums">
              Kanvas ({blocks.length} blok) · Preview: {viewport.toUpperCase()} ({previewLocale.toUpperCase()})
            </span>
          </div>

          <div
            className={`mx-auto min-h-[540px] w-full overflow-hidden rounded-xl border border-slate-300 bg-slate-50 shadow-sm transition-all ${viewportWidthClass}`}
          >
            {blocks.length === 0 ? (
              <div className="flex h-96 flex-col items-center justify-center p-8 text-center">
                <p className="font-display text-base font-bold text-slate-800">Kanvas Kosong</p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Klik komponen dari Palet Komponen di sebelah kiri untuk mulai menyusun halaman.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {blocks.map((block, index) => {
                  const isSelected = block.id === selectedBlockId;
                  return (
                    <div
                      key={block.id}
                      draggable
                      onDragStart={() => setDragIndex(index)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null && dragIndex !== index) {
                          handleMoveBlock(dragIndex, index);
                        }
                        setDragIndex(null);
                      }}
                      onClick={() => setSelectedBlockId(block.id)}
                      className={`group relative cursor-pointer transition-all ${
                        isSelected
                          ? 'ring-2 ring-inset ring-[#1D4ED8]'
                          : 'hover:ring-1 hover:ring-inset hover:ring-blue-400'
                      } ${!block.isVisible ? 'opacity-45' : ''}`}
                    >
                      {/* Floating Block Action Strip */}
                      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-[11px]">
                        <div className="flex items-center gap-1.5 font-mono text-slate-600">
                          <GripVertical className="h-3.5 w-3.5 text-slate-400" />
                          <span className="font-semibold text-[#0B1F3A]">{block.blockType}</span>
                          {!block.isVisible && <span className="text-amber-700">(Tersembunyi)</span>}
                        </div>
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveBlock(index, index - 1)}
                            aria-label="Pindah ke atas"
                            className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === blocks.length - 1}
                            onClick={() => handleMoveBlock(index, index + 1)}
                            aria-label="Pindah ke bawah"
                            className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(block.id)}
                            aria-label="Duplikat blok"
                            className="rounded p-1 text-slate-600 hover:bg-slate-100"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleVisible(block.id)}
                            aria-label="Toggle visibilitas blok"
                            className="rounded p-1 text-slate-600 hover:bg-slate-100"
                          >
                            {block.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBlock(block.id)}
                            aria-label="Hapus blok"
                            className="rounded p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Safe Live Block Preview */}
                      <BlockRenderer
                        block={block}
                        locale={previewLocale}
                        identity={identity}
                        cms={cmsPreview}
                        previewMode
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Block Properties Inspector */}
        <aside className="max-h-[76vh] overflow-y-auto rounded-xl border border-slate-200 bg-white xl:col-span-3">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <p className="font-display text-xs font-bold text-slate-900">Properti Blok Terpilih</p>
          </div>
          <BlockInspector block={selectedBlock} onChangeProps={handleUpdateProps} />
        </aside>
      </div>

      {/* Revisions Modal */}
      {revisionsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Riwayat Revisi Halaman"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Riwayat Revisi · {pageDetail.titleId}
              </h2>
              <button
                type="button"
                onClick={() => setRevisionsOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {loadingRevisions ? (
                <p className="py-8 text-center text-xs text-slate-500">Memuat riwayat revisi...</p>
              ) : revisions.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">Belum ada revisi tersimpan.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {revisions.map((rev) => (
                    <li key={rev.id} className="flex items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          v{rev.versionNumber} · {rev.blocksCount} blok
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{rev.note || 'Perubahan tersimpan'}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                          {rev.createdByEmail || 'Admin'} · {new Date(rev.createdAt).toLocaleString('id-ID')}
                        </p>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleRestoreRevision(rev)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Pulihkan</span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
