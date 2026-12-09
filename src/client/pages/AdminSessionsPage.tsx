import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { SessionListItem } from '../../shared/types';
import { ToastBanner, type ToastMessage } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest } from '../lib/api';

export function AdminSessionsPage() {
  const { refreshSession } = useAuth();
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: SessionListItem[] }>('/api/v1/admin/sessions');
      setSessions(res.items);
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat daftar sesi aktif.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'Sesi Aktif — ZENPRO School CMS';
    void loadSessions();
  }, [loadSessions]);

  const handleRevoke = async (session: SessionListItem) => {
    try {
      await apiRequest(`/api/v1/admin/sessions/${session.id}`, { method: 'DELETE' });
      if (session.isCurrent) {
        await refreshSession();
        return;
      }
      setToast({
        id: String(Date.now()),
        tone: 'success',
        text: `Sesi milik ${session.userEmail} berhasil dicabut.`,
      });
      await loadSessions();
    } catch (err) {
      setToast({
        id: String(Date.now()),
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mencabut sesi.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
          Sesi Login Aktif
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Daftar sesi HTTP-only yang masih berlaku. Token sesi hanya disimpan sebagai hash SHA-256 pada tabel <code className="font-mono text-xs">sessions</code>.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Memuat sesi aktif...</div>
        ) : sessions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">Tidak ada sesi aktif.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-5 py-3 font-semibold">Pengguna</th>
                  <th className="px-5 py-3 font-semibold">Alamat IP</th>
                  <th className="px-5 py-3 font-semibold">Aktif Terakhir</th>
                  <th className="px-5 py-3 font-semibold">Kedaluwarsa</th>
                  <th className="px-5 py-3 text-right font-semibold">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {s.userFullName}
                        {s.isCurrent && (
                          <span className="ml-2 font-mono text-[11px] font-medium text-[#1D4ED8]">
                            (Sesi ini)
                          </span>
                        )}
                      </p>
                      <p className="font-mono text-slate-500">{s.userEmail}</p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-slate-600 tabular-nums">
                      {s.ipAddress || '—'}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-slate-600 tabular-nums">
                      {new Date(s.lastActiveAt).toLocaleString('id-ID')}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-slate-600 tabular-nums">
                      {new Date(s.expiresAt).toLocaleString('id-ID')}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRevoke(s)}
                        aria-label={`Cabut sesi ${s.userEmail}`}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cabut</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
