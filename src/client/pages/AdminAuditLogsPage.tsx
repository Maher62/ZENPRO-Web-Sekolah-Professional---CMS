import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { AuditLogEntry } from '../../shared/types';
import { apiRequest } from '../lib/api';

interface AuditListResponse {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
}

export function AdminAuditLogsPage() {
  const [data, setData] = useState<AuditListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      const res = await apiRequest<AuditListResponse>(`/api/v1/admin/audit-logs?${qs.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    document.title = 'Audit Log — ZENPRO School CMS';
    void loadLogs();
  }, [loadLogs]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
          Audit Log Keamanan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Riwayat autentikasi, perubahan peran, penolakan izin RBAC, dan pembaruan identitas. Seluruh kata sandi dan token rahasia disaring otomatis sebelum penyimpanan.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cari aksi, email aktor, atau entitas"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Cari aksi, email aktor, atau tipe entitas..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter status audit"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-[#1D4ED8] focus:outline-none"
        >
          <option value="">Semua Status</option>
          <option value="SUCCESS">SUCCESS</option>
          <option value="FAILED">FAILED</option>
          <option value="DENIED">DENIED</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat catatan audit...</div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada entri audit log yang sesuai filter.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Timestamp</th>
                    <th className="px-5 py-3 font-semibold">Aktor</th>
                    <th className="px-5 py-3 font-semibold">Aksi</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">IP</th>
                    <th className="px-5 py-3 font-semibold">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((log) => (
                    <tr key={log.id} className="align-top hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-600 tabular-nums">
                        {new Date(log.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {log.actorEmail || 'system'}
                      </td>
                      <td className="px-5 py-3 font-mono text-slate-800">{log.action}</td>
                      <td className="px-5 py-3 font-semibold">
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
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-slate-500 tabular-nums">
                        {log.ipAddress || '—'}
                      </td>
                      <td className="max-w-xs px-5 py-3 font-mono text-[11px] text-slate-600">
                        {Object.keys(log.metadata).length > 0 ? JSON.stringify(log.metadata) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                Total {data.total} entri · Halaman {data.page} / {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Sebelumnya</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
