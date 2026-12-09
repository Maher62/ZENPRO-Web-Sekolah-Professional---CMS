import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { Toast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest } from '../lib/api';

export function AdminAccountSecurityPage() {
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    document.title = 'Keamanan Akun — ZENPRO School CMS';
  }, []);

  const checks = [
    { label: 'Minimal 10 karakter', ok: newPassword.length >= 10 },
    { label: 'Huruf besar (A–Z)', ok: /[A-Z]/.test(newPassword) },
    { label: 'Huruf kecil (a–z)', ok: /[a-z]/.test(newPassword) },
    { label: 'Angka (0–9)', ok: /[0-9]/.test(newPassword) },
    { label: 'Simbol (!@#$%^&*)', ok: /[^A-Za-z0-9]/.test(newPassword) },
  ];

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    if (newPassword !== confirmPassword) {
      setToast({ tone: 'error', text: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ ok: boolean; revokedOtherSessions: number }>(
        '/api/v1/auth/change-password',
        {
          method: 'POST',
          body: {
            currentPassword,
            newPassword,
            revokeOtherSessions: revokeOthers,
          },
        }
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      const msg =
        res.revokedOtherSessions > 0
          ? `Kata sandi berhasil diperbarui dan ${res.revokedOtherSessions} sesi perangkat lain telah diakhiri.`
          : 'Kata sandi akun berhasil diperbarui dengan aman.';
      setStatusMessage(msg);
      setToast({ tone: 'success', text: msg });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal memperbarui kata sandi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevoking(true);
    try {
      const res = await apiRequest<{ ok: boolean; revokedCount: number }>(
        '/api/v1/auth/logout-other-sessions',
        { method: 'POST' }
      );
      const msg =
        res.revokedCount > 0
          ? `${res.revokedCount} sesi login pada perangkat lain telah diakhiri.`
          : 'Tidak ada sesi aktif lain selain perangkat Anda saat ini.';
      setToast({ tone: 'success', text: msg });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiClientError ? err.message : 'Gagal mengakhiri sesi perangkat lain.',
      });
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast type={toast.tone} message={toast.text} onClose={() => setToast(null)} />}

      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
          Keamanan Akun & Sesi Pribadi
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Perbarui kata sandi akun administrator Anda secara berkala dan kelola sesi aktif pada perangkat lain.
        </p>
      </div>

      {/* Account Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#0B1F3A] text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-base font-bold text-[#0B1F3A]">{user?.fullName}</p>
              <p className="font-mono text-xs text-slate-600">{user?.email}</p>
              <p className="mt-1 font-mono text-[11px] text-slate-500">
                Peran aktif: {user?.roles.join(', ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={revoking}
            data-testid="btn-logout-other-sessions"
            onClick={() => void handleRevokeOtherSessions()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>{revoking ? 'Memproses...' : 'Akhiri Sesi Perangkat Lain'}</span>
          </button>
        </div>
      </section>

      {/* Self-Service Password Update */}
      <section className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handlePasswordSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7"
        >
          <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1F3A]">
            <KeyRound className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
            <span>Ubah Kata Sandi Akun</span>
          </h2>

          {statusMessage && (
            <div
              data-testid="password-change-success"
              className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900"
            >
              {statusMessage}
            </div>
          )}

          <div>
            <label htmlFor="current-password" className="block text-xs font-semibold text-slate-700">
              Kata Sandi Saat Ini
            </label>
            <input
              id="current-password"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label htmlFor="new-password" className="block text-xs font-semibold text-slate-700">
              Kata Sandi Baru
            </label>
            <input
              id="new-password"
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label htmlFor="confirm-new-password" className="block text-xs font-semibold text-slate-700">
              Konfirmasi Kata Sandi Baru
            </label>
            <input
              id="confirm-new-password"
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <label className="flex items-start gap-2.5 pt-1 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={revokeOthers}
              onChange={(e) => setRevokeOthers(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#1D4ED8]"
            />
            <span>Akhiri otomatis semua sesi login saya pada perangkat/browser lain setelah kata sandi berubah.</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            data-testid="btn-submit-password-change"
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F3A] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Memperbarui Kata Sandi...' : 'Simpan Kata Sandi Baru'}</span>
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h3 className="font-display text-sm font-bold text-[#0B1F3A]">
            Standar Kebijakan Kata Sandi Sekolah
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            Untuk melindungi akses CMS, data PPDB, dan laporan pengaduan sekolah, kata sandi baru wajib memenuhi seluruh kriteria berikut:
          </p>

          <ul className="mt-4 space-y-2.5 text-xs">
            {checks.map((item) => (
              <li
                key={item.label}
                className={`flex items-center gap-2 ${item.ok ? 'font-semibold text-emerald-800' : 'text-slate-600'}`}
              >
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${item.ok ? 'text-emerald-600' : 'text-slate-300'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            Setiap perubahan kata sandi dicatat secara otomatis pada <span className="font-semibold text-slate-800">Audit Log Keamanan</span> tanpa menyimpan teks kata sandi Anda.
          </div>
        </div>
      </section>
    </div>
  );
}
