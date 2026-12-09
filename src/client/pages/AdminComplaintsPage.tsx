import React, { useEffect, useState } from 'react';
import { Download, Lock, MessageSquare, Send, UserCheck } from 'lucide-react';
import type {
  AdminComplaintDetail,
  AdminComplaintListItem,
  ComplaintStatus,
} from '../../shared/phase6Types';
import { Toast } from '../components/Toast';
import { ApiClientError, apiRequest } from '../lib/api';

interface AdminComplaintsListResponse {
  items: AdminComplaintListItem[];
  handlers: Array<{ id: string; fullName: string; email: string }>;
  canManageAll: boolean;
}

const STATUS_OPTIONS: ComplaintStatus[] = [
  'SUBMITTED',
  'IN_REVIEW',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

export function AdminComplaintsPage() {
  const [items, setItems] = useState<AdminComplaintListItem[]>([]);
  const [handlers, setHandlers] = useState<Array<{ id: string; fullName: string; email: string }>>([]);
  const [canManageAll, setCanManageAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminComplaintDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [assignToId, setAssignToId] = useState('');
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('IN_REVIEW');
  const [statusNote, setStatusNote] = useState('');
  const [staffReply, setStaffReply] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadList = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminComplaintsListResponse>('/api/v1/admin/complaints');
      setItems(res.items || []);
      setHandlers(res.handlers || []);
      setCanManageAll(Boolean(res.canManageAll));
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memuat daftar pengaduan.',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    setSelectedId(id);
    setLoadingDetail(true);
    try {
      const res = await apiRequest<AdminComplaintDetail>(`/api/v1/admin/complaints/${id}`);
      setDetail(res);
      setAssignToId(res.assignedTo?.id || '');
      setNextStatus(res.status);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memuat detail pengaduan.',
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

  const handleAssign = async () => {
    if (!detail) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/admin/complaints/${detail.id}/assign`, {
        method: 'PATCH',
        body: { assignedToId: assignToId || null },
      });
      setToast({ tone: 'success', text: 'Penugasan petugas pengaduan diperbarui.' });
      await Promise.all([loadList(), loadDetail(detail.id)]);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal menugaskan petugas.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/admin/complaints/${detail.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, note: statusNote.trim() },
      });
      setStatusNote('');
      setToast({ tone: 'success', text: `Status tiket diperbarui menjadi ${nextStatus}.` });
      await Promise.all([loadList(), loadDetail(detail.id)]);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memperbarui status tiket.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !staffReply.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/v1/admin/complaints/${detail.id}/reply`, {
        method: 'POST',
        body: { message: staffReply.trim() },
      });
      setStaffReply('');
      setToast({ tone: 'success', text: 'Tanggapan resmi terkirim ke pelapor.' });
      await Promise.all([loadList(), loadDetail(detail.id)]);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengirim tanggapan.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B1F3A]">Pengaduan & Aspirasi Privat</h1>
        <p className="mt-1 text-sm text-slate-600">
          {canManageAll
            ? 'Menampilkan seluruh tiket pengaduan masuk dengan kontrol penugasan petugas dan audit status.'
            : 'Menampilkan hanya tiket pengaduan yang ditugaskan kepada akun Anda (RBAC scoped).'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
            <Lock className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <span>Kotak Masuk Tiket ({items.length})</span>
          </h2>
          {loading ? (
            <p className="mt-4 text-xs text-slate-500">Memuat daftar tiket...</p>
          ) : items.length === 0 ? (
            <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Belum ada tiket pengaduan privat pada ruang lingkup akses Anda.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-200">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void loadDetail(item.id)}
                  className={`block w-full py-3.5 text-left transition-colors ${
                    item.id === selectedId
                      ? 'bg-blue-50/70 -mx-3 px-3 rounded-lg'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                      {item.ticketCode}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-slate-600">
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900">{item.subject}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.categoryName} · {item.assignedToName ? `Petugas: ${item.assignedToName}` : 'Belum ditugaskan'}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          {!selectedId ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-slate-500">
              <MessageSquare className="h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium">Pilih tiket pengaduan di sebelah kiri untuk menindaklanjuti.</p>
            </div>
          ) : loadingDetail || !detail ? (
            <p className="text-xs text-slate-500">Memuat detail tiket...</p>
          ) : (
            <div className="space-y-5">
              <div className="border-b border-slate-200 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#1D4ED8]">
                    {detail.ticketCode} · {detail.category.nameId}
                  </span>
                  <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
                    {detail.status}
                  </span>
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-[#0B1F3A]">{detail.subject}</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                  {detail.description}
                </p>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
                  <span>Pelapor: {detail.reporterName || 'Anonim'}</span>
                  <span>Kontak: {detail.reporterContact || '—'}</span>
                </div>
              </div>

              {detail.attachments.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[#0B1F3A]">Lampiran Bukti Privat</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {detail.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={`/api/v1/admin/complaints/${detail.id}/attachments/${att.id}/download`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-800 hover:bg-slate-100"
                      >
                        <Download className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        <span>{att.originalFilename}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {canManageAll && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A]">
                    <UserCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    <span>Penugasan Petugas Penanganan</span>
                  </p>
                  <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                    <select
                      value={assignToId}
                      onChange={(e) => setAssignToId(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="">— Belum ditugaskan —</option>
                      {handlers.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.fullName} ({h.email})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleAssign()}
                      className="rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Simpan Penugasan
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleUpdateStatus} className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                <p className="text-xs font-bold text-[#0B1F3A]">Perbarui Status Tindak Lanjut</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <select
                    aria-label="Status Tiket"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Catatan singkat perubahan status..."
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  Simpan Status Tiket
                </button>
              </form>

              <div className="border-t border-slate-200 pt-4">
                <h3 className="font-display text-sm font-bold text-[#0B1F3A]">Riwayat Komunikasi</h3>
                <div className="mt-3 space-y-2.5">
                  {detail.messages.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada tanggapan resmi.</p>
                  ) : (
                    detail.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg border p-3 text-xs ${
                          m.senderType === 'STAFF'
                            ? 'border-blue-200 bg-blue-50/70'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <p className="font-semibold text-slate-800">
                          {m.senderType === 'STAFF' ? `Petugas (${m.senderName || 'Staf'})` : 'Pelapor'}
                        </p>
                        <p className="mt-1 whitespace-pre-line text-slate-700">{m.message}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendStaffReply} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={staffReply}
                    onChange={(e) => setStaffReply(e.target.value)}
                    placeholder="Tulis tanggapan resmi untuk pelapor..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Kirim Tanggapan</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
