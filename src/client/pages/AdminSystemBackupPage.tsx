import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileCheck2,
  HardDrive,
  Languages,
  RotateCcw,
  Server,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type {
  BackupRestoreResult,
  BackupVerificationResult,
  SystemDiagnosticsPayload,
  SystemReadinessPayload,
  TranslationAuditPayload,
} from '../../shared/phase6Types';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { ApiClientError, apiRequest } from '../lib/api';

type OperationsTab = 'diagnostics' | 'backup' | 'translations' | 'deployment';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminSystemBackupPage() {
  const { hasPermission } = useAuth();
  const { reload: reloadIdentity } = usePublicIdentity();
  const [activeTab, setActiveTab] = useState<OperationsTab>('diagnostics');
  const [readiness, setReadiness] = useState<SystemReadinessPayload | null>(null);
  const [diagnostics, setDiagnostics] = useState<SystemDiagnosticsPayload | null>(null);
  const [translationAudit, setTranslationAudit] = useState<TranslationAuditPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingMaintenance, setTogglingMaintenance] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [restoringMode, setRestoringMode] = useState<'DRY_RUN' | 'APPLY' | null>(null);
  const [lastBackupJson, setLastBackupJson] = useState<string>('');
  const [verifyInput, setVerifyInput] = useState<string>('');
  const [verifyResult, setVerifyResult] = useState<BackupVerificationResult | null>(null);
  const [restoreResult, setRestoreResult] = useState<BackupRestoreResult | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const canBackup = hasPermission('backup.manage');
  const canUpdateSettings = hasPermission('settings.update');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [readinessRes, diagRes, transRes] = await Promise.all([
        apiRequest<SystemReadinessPayload>('/api/v1/admin/system/readiness'),
        apiRequest<SystemDiagnosticsPayload>('/api/v1/admin/system/diagnostics'),
        apiRequest<TranslationAuditPayload>('/api/v1/admin/system/translation-audit'),
      ]);
      setReadiness(readinessRes);
      setDiagnostics(diagRes);
      setTranslationAudit(transRes);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memuat status operasional sistem.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Operasional, Keamanan & Backup — ZENPRO School CMS';
    void loadAll();
  }, []);

  const handleToggleMaintenance = async () => {
    if (!diagnostics || !canUpdateSettings) return;
    setTogglingMaintenance(true);
    try {
      const nextState = !diagnostics.maintenanceMode;
      const res = await apiRequest<{ maintenanceMode: boolean }>('/api/v1/admin/system/maintenance', {
        method: 'PATCH',
        body: { maintenanceMode: nextState },
      });
      setDiagnostics((prev) => (prev ? { ...prev, maintenanceMode: res.maintenanceMode } : prev));
      await reloadIdentity();
      setToast({
        tone: 'success',
        text: res.maintenanceMode
          ? 'Mode Pemeliharaan diaktifkan. Pengunjung publik melihat halaman pemeliharaan terjadwal.'
          : 'Mode Pemeliharaan dinonaktifkan. Website publik kembali dapat diakses normal.',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengubah mode pemeliharaan.',
      });
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const snapshot = await apiRequest<Record<string, unknown>>('/api/v1/admin/system/backups/export', {
        method: 'POST',
      });
      const formatted = JSON.stringify(snapshot, null, 2);
      setLastBackupJson(formatted);
      setVerifyInput(formatted);
      setRestoreResult(null);

      const blob = new Blob([formatted], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `zenpro-school-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setToast({
        tone: 'success',
        text: 'Snapshot cadangan logis (SHA-256 terverifikasi) berhasil diekspor dan dimuat ke panel verifikasi.',
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengekspor cadangan.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleVerifySnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    setVerifyResult(null);
    try {
      const parsed = JSON.parse(verifyInput) as Record<string, unknown>;
      const res = await apiRequest<BackupVerificationResult>('/api/v1/admin/system/backups/verify', {
        method: 'POST',
        body: parsed,
      });
      setVerifyResult(res);
    } catch (err) {
      setVerifyResult({
        valid: false,
        reason:
          err instanceof SyntaxError
            ? 'Format JSON tidak valid.'
            : err instanceof ApiClientError
              ? err.message
              : 'Verifikasi gagal.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleRestoreSnapshot = async (mode: 'DRY_RUN' | 'APPLY') => {
    setRestoringMode(mode);
    setRestoreResult(null);
    try {
      const parsed = JSON.parse(verifyInput) as Record<string, unknown>;
      const res = await apiRequest<BackupRestoreResult>('/api/v1/admin/system/backups/restore', {
        method: 'POST',
        body: { snapshot: parsed, mode },
      });
      setRestoreResult(res);
      if (mode === 'APPLY') {
        await reloadIdentity();
        await loadAll();
        setToast({
          tone: 'success',
          text: 'Pemulihan transaksional selesai diterapkan dengan aman (akun, PPDB & pengaduan dipertahankan).',
        });
      }
    } catch (err) {
      setToast({
        tone: 'error',
        text:
          err instanceof SyntaxError
            ? 'Format JSON snapshot tidak valid.'
            : err instanceof ApiClientError
              ? err.message
              : 'Gagal memproses pemulihan snapshot.',
      });
    } finally {
      setRestoringMode(null);
    }
  };

  const handleFileLoad = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setVerifyInput(text);
    setVerifyResult(null);
    setRestoreResult(null);
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">
            Operasional, Keamanan, Backup & Produksi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kontrol mode pemeliharaan, diagnostik penyimpanan & analitik, backup/restore SHA-256 transaksional, serta kesiapan server Ubuntu/Proxmox.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <span>robots.txt</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <span>sitemap.xml</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* 3-Tab Operations Switcher */}
      <div
        role="tablist"
        aria-label="Tab Konsol Operasional"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'diagnostics'}
          data-testid="tab-ops-diagnostics"
          onClick={() => setActiveTab('diagnostics')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'diagnostics'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Keamanan, SEO & Diagnostik
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'backup'}
          data-testid="tab-ops-backup"
          onClick={() => setActiveTab('backup')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'backup'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Backup, Verifikasi & Restore
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'translations'}
          data-testid="tab-ops-translations"
          onClick={() => setActiveTab('translations')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'translations'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Audit Terjemahan (ID/EN)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'deployment'}
          data-testid="tab-ops-deployment"
          onClick={() => setActiveTab('deployment')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeTab === 'deployment'
              ? 'bg-[#0B1F3A] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Kesiapan Produksi & Deployment
        </button>
      </div>

      {loading || !readiness || !diagnostics ? (
        <div className="h-48 animate-pulse rounded-xl bg-slate-200/70" />
      ) : activeTab === 'diagnostics' ? (
        <div className="space-y-6">
          {/* Maintenance Mode Control */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                    diagnostics.maintenanceMode
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <Wrench className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-base font-bold text-[#0B1F3A]">
                      Mode Pemeliharaan Website (Maintenance Mode)
                    </h2>
                    <span
                      data-testid="maintenance-status-badge"
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        diagnostics.maintenanceMode
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {diagnostics.maintenanceMode ? 'AKTIF' : 'NONAKTIF (LIVE)'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Saat aktif, pengunjung publik akan melihat halaman pemeliharaan resmi sekolah, sementara administrator yang sudah login tetap dapat mengakses dan meninjau halaman publik.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={!canUpdateSettings || togglingMaintenance}
                data-testid="btn-toggle-maintenance"
                onClick={() => void handleToggleMaintenance()}
                className={`shrink-0 rounded-lg px-4 py-2.5 text-xs font-semibold text-white transition-colors disabled:opacity-50 ${
                  diagnostics.maintenanceMode
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                {togglingMaintenance
                  ? 'Menyimpan...'
                  : diagnostics.maintenanceMode
                    ? 'Nonaktifkan Pemeliharaan (Publikasikan)'
                    : 'Aktifkan Mode Pemeliharaan'}
              </button>
            </div>
          </section>

          {/* Runtime & Storage Metrics */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Mesin Database"
              value={readiness.databaseEngine.includes('External') ? 'PostgreSQL' : 'PGlite PG'}
              sub={`${diagnostics.runtime.nodeVersion} · RSS ${diagnostics.runtime.memoryRssMb} MB`}
            />
            <MetricCard
              label="Penyimpanan Media"
              value={diagnostics.storage.driver.toUpperCase()}
              sub={`${diagnostics.storage.publicFiles} publik · ${diagnostics.storage.privateFiles} privat (${formatBytes(diagnostics.storage.totalBytes)})`}
            />
            <MetricCard
              label="Estimasi URL Sitemap"
              value={String(readiness.seo.indexedPublicUrlsEstimate)}
              sub={`${readiness.seo.publishedPostsCount} berita · ${readiness.seo.publishedPagesCount} halaman`}
            />
            <MetricCard
              label="Kunjungan Publik (7 Hari)"
              value={String(diagnostics.analytics.last7DaysViews)}
              sub={`Hari ini: ${diagnostics.analytics.todayViews} · Total: ${diagnostics.analytics.totalViews}`}
            />
          </div>

          {/* Security & SEO Readiness Checklist */}
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Daftar Periksa Keamanan & SEO</span>
            </h2>
            <div className="mt-4 divide-y divide-slate-200">
              {readiness.securityChecks.map((chk) => (
                <div key={chk.key} className="flex items-start justify-between gap-4 py-3.5">
                  <div className="flex items-start gap-3">
                    {chk.status === 'PASS' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{chk.label}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{chk.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      chk.status === 'PASS'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {chk.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : activeTab === 'backup' ? (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <Database className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Ekspor Cadangan Logis (JSON)</span>
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Mengekspor konfigurasi identitas sekolah, pengaturan website, saluran WhatsApp, tautan media sosial, kalender akademik, berita, halaman, agenda, galeri, unduhan, dan periode PPDB dengan tanda tangan checksum SHA-256. Data rahasia (password hash, sesi aktif, NIK terenkripsi PPDB, kode rahasia pengaduan) dikecualikan secara otomatis.
            </p>

            <button
              type="button"
              disabled={!canBackup || exporting}
              onClick={() => void handleExportBackup()}
              data-testid="btn-export-backup"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exporting ? 'Menyiapkan Snapshot...' : 'Ekspor & Unduh Backup Terverifikasi'}</span>
            </button>

            {lastBackupJson && (
              <p className="mt-3 font-mono text-[11px] text-emerald-700">
                Snapshot terakhir dimuat ke panel verifikasi & pemulihan di sebelah kanan.
              </p>
            )}

            <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-semibold text-[#0B1F3A]">
                <HardDrive className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <span>Backup Database Penuh Server Sekolah</span>
              </p>
              <p className="mt-1.5 leading-relaxed text-slate-600">
                Untuk pencadangan seluruh tabel PostgreSQL termasuk media terenkripsi pada server Ubuntu/Proxmox, gunakan skrip otomatis <span className="font-mono">deploy/scripts/backup-postgres.sh</span> dan <span className="font-mono">restore-postgres.sh</span>.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleVerifySnapshot}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <FileCheck2 className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Verifikasi Integritas & Pemulihan Transaksional</span>
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Muat File JSON Backup atau Tempel Konten Snapshot
              </label>
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileLoad(e)}
                className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold"
              />
            </div>

            <textarea
              rows={6}
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              data-testid="backup-json-textarea"
              placeholder='{"schemaVersion":"zenpro-logical-backup/v1",...}'
              className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-800"
            />

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={!canBackup || verifying || !verifyInput.trim()}
                data-testid="btn-verify-backup"
                className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {verifying ? 'Memverifikasi...' : 'Verifikasi Checksum SHA-256'}
              </button>

              <button
                type="button"
                disabled={!canBackup || restoringMode !== null || !verifyInput.trim()}
                data-testid="btn-restore-dryrun"
                onClick={() => void handleRestoreSnapshot('DRY_RUN')}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {restoringMode === 'DRY_RUN' ? 'Simulasi...' : 'Simulasi Restore (Dry-Run)'}
              </button>

              <button
                type="button"
                disabled={!canBackup || restoringMode !== null || !verifyInput.trim()}
                data-testid="btn-restore-apply"
                onClick={() => void handleRestoreSnapshot('APPLY')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{restoringMode === 'APPLY' ? 'Memulihkan...' : 'Terapkan Restore Transaksional'}</span>
              </button>
            </div>

            {verifyResult && (
              <div
                data-testid="backup-verify-result"
                className={`rounded-lg border p-4 text-xs ${
                  verifyResult.valid
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <p className="font-bold">
                  {verifyResult.valid
                    ? `VALID — Snapshot utuh (${verifyResult.schoolName}, NPSN ${verifyResult.npsn})`
                    : `TIDAK VALID — ${verifyResult.reason}`}
                </p>
                {verifyResult.checksumSha256 && (
                  <p className="mt-1 break-all font-mono text-[11px]">
                    SHA-256: {verifyResult.checksumSha256}
                  </p>
                )}
              </div>
            )}

            {restoreResult && (
              <div
                data-testid="backup-restore-result"
                className={`rounded-lg border p-4 text-xs ${
                  restoreResult.applied
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-blue-200 bg-blue-50 text-blue-950'
                }`}
              >
                <p className="font-bold">
                  {restoreResult.applied
                    ? `RESTORE DITERAPKAN — Konfigurasi ${restoreResult.schoolName} (NPSN ${restoreResult.npsn}) berhasil dipulihkan secara transaksional.`
                    : `SIMULASI DRY-RUN VALID — Siap memulihkan konfigurasi ${restoreResult.schoolName} (NPSN ${restoreResult.npsn}).`}
                </p>
                <p className="mt-1.5 font-mono text-[11px]">
                  Ringkasan tabel: Identitas ({restoreResult.summary.school_settings}), Website ({restoreResult.summary.website_settings}), WhatsApp ({restoreResult.summary.whatsapp_settings}), Media Sosial ({restoreResult.summary.social_media_links}), Kalender ({restoreResult.summary.academic_calendars})
                </p>
                <p className="mt-1.5 text-[11px] opacity-90">{restoreResult.preservedNote}</p>
              </div>
            )}
          </form>
        </section>
      ) : activeTab === 'translations' && translationAudit ? (
        <div data-testid="translation-audit-panel" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Cakupan Terjemahan Inggris"
              value={`${translationAudit.overallCoveragePercent}%`}
              sub={`${translationAudit.overallEnglishReady} dari ${translationAudit.overallTotal} entri siap EN`}
            />
            <MetricCard
              label="Total Konten Bilingual"
              value={String(translationAudit.overallTotal)}
              sub="Tersebar di 7 modul utama sekolah"
            />
            <MetricCard
              label="Perlu Terjemahan / Draft EN"
              value={String(translationAudit.incompleteItems.length)}
              sub="Otomatis fallback ke Bahasa Indonesia saat publik"
            />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <Languages className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Status Kelengkapan Terjemahan per Modul</span>
            </h2>
            <div className="mt-4 divide-y divide-slate-200">
              {translationAudit.modules.map((mod) => (
                <div key={mod.key} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 sm:w-1/2">
                    <Link to={mod.adminPath} className="text-sm font-semibold text-[#0B1F3A] hover:text-[#1D4ED8] hover:underline">
                      {mod.label}
                    </Link>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {mod.englishReadyCount}/{mod.totalItems} selesai · {mod.missingOrDraftCount} belum/draft
                    </p>
                  </div>
                  <div className="flex items-center gap-3 sm:w-1/2">
                    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100">
                      <div
                        className="h-full bg-[#1D4ED8] transition-all"
                        style={{ width: `${mod.coveragePercent}%` }}
                      />
                    </div>
                    <span className="w-11 text-right font-mono text-xs font-bold text-[#0B1F3A] tabular-nums">
                      {mod.coveragePercent}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
              Daftar Konten Menunggu Terjemahan Inggris
            </h3>
            {translationAudit.incompleteItems.length === 0 ? (
              <p className="mt-3 text-xs text-emerald-700 font-medium">
                Seluruh konten yang ada saat ini telah lengkap atau belum terdapat konten yang membutuhkan terjemahan Bahasa Inggris.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Modul</th>
                      <th className="px-4 py-2.5 font-semibold">Judul (Bahasa Indonesia)</th>
                      <th className="px-4 py-2.5 font-semibold">Status EN</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {translationAudit.incompleteItems.map((item) => (
                      <tr key={`${item.moduleKey}-${item.id}`} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-700">{item.moduleLabel}</td>
                        <td className="px-4 py-2.5 text-slate-900">{item.titleId}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              item.englishStatus === 'DRAFT'
                                ? 'border-blue-200 bg-blue-50 text-blue-800'
                                : 'border-amber-200 bg-amber-50 text-amber-900'
                            }`}
                          >
                            {item.englishStatus === 'DRAFT' ? 'DRAFT EN' : 'BELUM ADA EN'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Link
                            to={item.adminPath}
                            className="font-semibold text-[#1D4ED8] hover:underline"
                          >
                            Lengkapi Terjemahan
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
              <Server className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Daftar Periksa Kesiapan Produksi (Ubuntu Server / Proxmox VM)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Evaluasi langsung terhadap konfigurasi runtime saat ini untuk memastikan aplikasi siap dijalankan secara mandiri di server lokal sekolah tanpa ketergantungan cloud berbayar.
            </p>
            <div className="mt-4 divide-y divide-slate-200">
              {diagnostics.deploymentChecks.map((item) => (
                <div key={item.key} className="flex items-start justify-between gap-4 py-3.5">
                  <div className="flex items-start gap-3">
                    {item.status === 'READY' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{item.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      item.status === 'READY'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {item.status === 'READY' ? 'SIAP' : 'PERLU AKSI'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Artefak Deployment Self-Hosted (/deploy/)
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-700">
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/Dockerfile</span> — Image produksi Node.js 22 multi-stage non-root.</li>
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/docker-compose.example.yml</span> — Orkestrasi aplikasi + PostgreSQL 16 + Caddy.</li>
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/Caddyfile</span> — Reverse proxy HTTPS otomatis + security headers.</li>
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/zenpro-school.service</span> — Unit systemd untuk Ubuntu Server native.</li>
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/cloudflared-config.example.yml</span> — Publikasi aman via Cloudflare Tunnel tanpa buka port router.</li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Skrip Backup & Dokumentasi Operasional
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-700">
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/scripts/backup-postgres.sh</span> — Dump PostgreSQL terkompresi + arsip folder storage + checksum SHA-256.</li>
                <li><span className="font-mono font-semibold text-[#0B1F3A]">deploy/scripts/restore-postgres.sh</span> — Pemulihan aman dengan verifikasi SHA-256 sebelum import.</li>
                <li><span className="font-mono font-semibold text-[#0B1F3A]">docs/PHASE8_9_OPERATIONS_AND_DEPLOYMENT.md</span> — Panduan lengkap instalasi Proxmox VM, hardening Ubuntu, dan SOP pemulihan bencana.</li>
              </ul>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className="mt-1.5 font-display text-2xl font-extrabold text-[#0B1F3A] tabular-nums">{value}</p>
      <p className="mt-1 truncate text-[11px] text-slate-500">{sub}</p>
    </div>
  );
}
