import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BarChart3, RefreshCw } from 'lucide-react';
import type { AdminOverviewResponse } from '../../shared/types';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

export function AdminDashboardPage() {
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminOverviewResponse>('/api/v1/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Dashboard — ZENPRO School CMS';
    void fetchOverview();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        <p className="font-semibold">Gagal Memuat Data Dashboard</p>
        <p className="mt-1">{error}</p>
        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  const c = data.counts;
  const analytics = data.analytics ?? {
    todayViews: 0,
    last7DaysViews: 0,
    totalViews: 0,
    idViews: 0,
    enViews: 0,
    topPaths: [],
    dailySeries: [],
  };

  const primaryMetrics = [
    { label: 'Pengguna Aktif / Total', value: `${c.activeUsers} / ${c.users}`, sub: `${c.roles} role · ${c.permissions} permissions` },
    { label: 'Sesi Login Aktif', value: String(c.activeSessions), sub: 'Terverifikasi HTTP-only session' },
    { label: 'Kunjungan Hari Ini / 7 Hari', value: `${analytics.todayViews} / ${analytics.last7DaysViews}`, sub: `Total agregat: ${analytics.totalViews} tayangan (tanpa PII)` },
    { label: 'Catatan Audit Keamanan', value: String(c.auditLogs), sub: `${data.schemaTablesCount} tabel skema PostgreSQL` },
  ];

  const contentMetrics = [
    { label: 'Halaman Website', value: c.sitePages },
    { label: 'Berita & Artikel', value: c.posts },
    { label: 'Menunggu Persetujuan', value: c.pendingApprovalPosts },
    { label: 'Agenda Sekolah', value: c.events },
    { label: 'Pendaftar PPDB/SPMB', value: c.applications },
    { label: 'Pengaduan Privat', value: c.complaints },
  ];

  return (
    <div className="space-y-8">
      {data.maintenanceMode && (
        <div
          data-testid="dashboard-maintenance-alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs text-amber-950"
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Mode Pemeliharaan Website sedang AKTIF. Pengunjung publik melihat halaman pemeliharaan terjadwal.
            </span>
          </span>
          <Link
            to="/admin/backup"
            className="rounded-lg bg-[#0B1F3A] px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            Nonaktifkan di Operasional
          </Link>
        </div>
      )}

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
            Dashboard Administrasi
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Selamat datang, <span className="font-semibold text-slate-900">{user?.fullName}</span> ·
            Peran aktif: <span className="font-mono text-xs">{user?.roles.join(', ')}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="inline-flex shrink-0 items-center gap-2 self-start whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Segarkan Data</span>
        </button>
      </div>

      {/* Live System & Visitor Summary */}
      <section aria-label="Ringkasan Sistem">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {primaryMetrics.map((m) => (
            <div key={m.label} className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500">{m.label}</p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                {m.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{m.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Real Database Counts for Content & Services */}
      <section aria-label="Statistik Konten dan Layanan">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <h2 className="font-display text-base font-bold text-[#0B1F3A]">
              Statistik Konten & Layanan (Data Real Database)
            </h2>
            <p className="text-xs text-slate-500">
              Seluruh angka diambil langsung dari PostgreSQL tanpa data fiktif.
            </p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3 lg:grid-cols-6">
            {contentMetrics.map((item) => (
              <div key={item.label}>
                <p className="text-xs text-slate-500">{item.label}</p>
                <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Zero-PII Visitor Analytics Panel */}
      <section
        aria-label="Statistik Pengunjung Website"
        data-testid="dashboard-visitor-analytics"
        className="rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
            <BarChart3 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>Statistik Pengunjung Website (Agregat Tanpa PII)</span>
          </h2>
          <p className="font-mono text-xs text-slate-500 tabular-nums">
            ID: {analytics.idViews} · EN: {analytics.enViews} · Total: {analytics.totalViews}
          </p>
        </div>

        <div className="mt-5 grid gap-6 border-t border-slate-100 pt-5 lg:grid-cols-12">
          <div className="grid grid-cols-3 gap-4 lg:col-span-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-medium text-slate-500">Hari Ini</p>
              <p
                data-testid="analytics-today-views"
                className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums"
              >
                {analytics.todayViews}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-medium text-slate-500">7 Hari Terakhir</p>
              <p className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums">
                {analytics.last7DaysViews}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-medium text-slate-500">Total Tayangan</p>
              <p
                data-testid="analytics-total-views"
                className="mt-1 font-mono text-2xl font-bold text-[#0B1F3A] tabular-nums"
              >
                {analytics.totalViews}
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-slate-700">Halaman Publik Paling Sering Dikunjungi</p>
            {analytics.topPaths.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Belum ada kunjungan halaman publik tercatat pada basis data.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {analytics.topPaths.slice(0, 5).map((row) => (
                  <div key={row.path} className="flex items-center justify-between px-3.5 py-2 text-xs">
                    <span className="truncate font-mono text-slate-700">{row.path}</span>
                    <span className="shrink-0 font-mono font-semibold text-[#0B1F3A] tabular-nums">
                      {row.views} tayangan
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label="Tindakan Cepat" className="grid gap-4 md:grid-cols-3">
        {hasPermission('settings.read') && (
          <Link
            to="/admin/identity"
            className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300"
          >
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Identitas Resmi Sekolah
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Kelola nama sekolah, NPSN, alamat resmi, nomor telepon, email, dan metadata bilingual.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] group-hover:underline">
              <span>Buka Pengaturan Identitas</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        )}

        {hasPermission('website.builder.edit') && (
          <Link
            to="/admin/builder"
            className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300"
          >
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Visual Website Builder
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Susun blok halaman beranda dan profil bilingual (ID/EN) lengkap dengan pratinjau dan riwayat revisi.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] group-hover:underline">
              <span>Buka Visual Builder</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        )}

        {hasPermission('dashboard.view') && (
          <Link
            to="/admin/backup"
            className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300"
          >
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
                Operasional, Backup & Produksi
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Kelola mode pemeliharaan, diagnostik penyimpanan, restore transaksional SHA-256, dan kesiapan server sekolah.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] group-hover:underline">
              <span>Buka Konsol Operasional</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        )}
      </section>

      {/* Recent Audit Activity Table */}
      <section aria-label="Aktivitas Administrator Terbaru" className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-bold text-[#0B1F3A]">
            Aktivitas Administrator Terbaru
          </h2>
          {hasPermission('audit.read') && (
            <Link
              to="/admin/audit-logs"
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              Lihat semua log
            </Link>
          )}
        </div>

        {data.recentAuditLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada catatan aktivitas audit.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-6 py-3 font-semibold">Waktu</th>
                  <th className="px-6 py-3 font-semibold">Aktor</th>
                  <th className="px-6 py-3 font-semibold">Aksi</th>
                  <th className="px-6 py-3 font-semibold">Entitas</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentAuditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-6 py-3 font-mono text-slate-600 tabular-nums">
                      {new Date(log.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="px-6 py-3 font-medium text-slate-900">
                      {log.actorEmail || 'system'}
                    </td>
                    <td className="px-6 py-3 font-mono text-slate-800">{log.action}</td>
                    <td className="px-6 py-3 text-slate-600">{log.entityType}</td>
                    <td className="px-6 py-3 font-semibold">
                      <span
                        className={
                          log.status === 'SUCCESS'
                            ? 'text-emerald-700'
                            : log.status === 'DENIED'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
