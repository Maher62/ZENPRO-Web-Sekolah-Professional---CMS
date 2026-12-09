import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { SchoolStatus } from '../../shared/phase101Types';
import type { AuthUser, BootstrapStatusResponse } from '../../shared/types';
import { SchoolLogoMark } from '../components/ExternalAppIcon';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { ApiClientError, apiRequest } from '../lib/api';

interface AuthSubmitResponse {
  user: AuthUser;
  csrfToken: string;
  session: { id: string; expiresAt: string };
}

export function AdminLoginPage() {
  const { user, loading: authLoading, applyAuthResponse } = useAuth();
  const { reload: reloadPublicIdentity } = usePublicIdentity();
  const navigate = useNavigate();

  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // First-run bootstrap state
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Optional initial school customization wizard during first-run setup
  const [customizeSchool, setCustomizeSchool] = useState(false);
  const [schoolName, setSchoolName] = useState('');
  const [npsn, setNpsn] = useState('');
  const [educationLevel, setEducationLevel] = useState('SMK');
  const [schoolStatus, setSchoolStatus] = useState<SchoolStatus>('SWASTA');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [principalName, setPrincipalName] = useState('');
  const [schoolPhone, setSchoolPhone] = useState('');
  const [schoolEmail, setSchoolEmail] = useState('');
  const [taglineId, setTaglineId] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#0B1F3A');
  const [accentColor, setAccentColor] = useState('#1D4ED8');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Administrator Login — ZENPRO School CMS';
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      navigate('/admin', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    let active = true;
    apiRequest<BootstrapStatusResponse>('/api/v1/auth/bootstrap-status')
      .then((res) => {
        if (active) {
          setBootstrapStatus(res);
          setSchoolName(res.schoolName || '');
          setNpsn(res.npsn || '');
        }
      })
      .catch((err) => {
        if (active) {
          setStatusError(err instanceof Error ? err.message : 'Unable to reach authentication server.');
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const passwordChecks = [
    { label: 'Minimal 10 karakter', ok: password.length >= 10 },
    { label: 'Huruf kapital (A–Z)', ok: /[A-Z]/.test(password) },
    { label: 'Huruf kecil (a–z)', ok: /[a-z]/.test(password) },
    { label: 'Angka (0–9)', ok: /[0-9]/.test(password) },
    { label: 'Simbol khusus (!@#$...)', ok: /[^A-Za-z0-9]/.test(password) },
  ];

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = { fullName, email, password };
      if (customizeSchool) {
        payload.initialSchool = {
          schoolName: schoolName.trim() || undefined,
          npsn: npsn.trim() || undefined,
          educationLevel: educationLevel.trim() || undefined,
          schoolStatus,
          city: city.trim() || undefined,
          province: province.trim() || undefined,
          principalName: principalName.trim() || undefined,
          phone: schoolPhone.trim() || undefined,
          email: schoolEmail.trim() || undefined,
          taglineId: taglineId.trim() || undefined,
          primaryColor,
          accentColor,
        };
      }

      const res = await apiRequest<AuthSubmitResponse>('/api/v1/auth/bootstrap', {
        method: 'POST',
        body: payload,
      });
      applyAuthResponse(res);
      await reloadPublicIdentity();
      navigate('/admin', { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : 'Gagal membuat akun Super Administrator.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await apiRequest<AuthSubmitResponse>('/api/v1/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      applyAuthResponse(res);
      navigate('/admin', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429 && typeof err.details?.retryAfterSeconds === 'number') {
          const mins = Math.ceil((err.details.retryAfterSeconds as number) / 60);
          setErrorMessage(`${err.message} (${mins} menit)`);
        } else {
          setErrorMessage(err.message);
        }
      } else {
        setErrorMessage('Terjadi kesalahan saat menghubungi server autentikasi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isBootstrapMode = Boolean(bootstrapStatus && !bootstrapStatus.initialized && bootstrapStatus.allowFirstRunSetup);
  const displaySchoolName = bootstrapStatus?.schoolName || 'Portal Resmi Sekolah';

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12">
      {/* Left Institutional Panel */}
      <div className="bg-school-gradient flex flex-col justify-between px-6 py-10 text-white lg:col-span-5 lg:px-12 lg:py-14">
        <div>
          <Link
            to="/id/"
            className="inline-flex items-center gap-2 text-xs font-medium text-sky-200 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Website Sekolah</span>
          </Link>

          <div className="mt-10">
            <div className="mb-5 inline-flex rounded-2xl bg-white/10 p-2 backdrop-blur-sm">
              <SchoolLogoMark
                logoUrl={bootstrapStatus?.logoUrl}
                schoolName={displaySchoolName}
                size="lg"
              />
            </div>
            <p className="text-xs font-semibold text-sky-200">Administration CMS</p>
            <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {displaySchoolName}
            </h1>
            {bootstrapStatus?.npsn && (
              <p className="mt-2 font-mono text-xs text-blue-100/90 tabular-nums">
                NPSN {bootstrapStatus.npsn}
              </p>
            )}
            <p className="mt-5 max-w-md text-sm leading-relaxed text-slate-200">
              Lingkungan pengelolaan terintegrasi untuk identitas sekolah, logo & branding, manajemen konten,
              PPDB/SPMB, kontrol akses berbasis peran (RBAC), dan jejak audit keamanan.
            </p>
          </div>
        </div>

        <div className="mt-10 border-t border-white/15 pt-6 text-xs text-slate-300">
          <p className="font-semibold text-white">ZENPRO WEBSITE SEKOLAH PROFESSIONAL</p>
          <p className="mt-1">ZENPRO for Education · © 2026 Maher Zen. All Rights Reserved.</p>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center px-6 py-12 lg:col-span-7 lg:px-16">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200/80 bg-white p-8 shadow-sm">
          {statusLoading ? (
            <div className="space-y-4">
              <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
              <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
            </div>
          ) : statusError ? (
            <div className="text-sm text-red-700">
              <p className="font-semibold">Koneksi Server Bermasalah</p>
              <p className="mt-1">{statusError}</p>
            </div>
          ) : isBootstrapMode ? (
            <>
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-xl font-bold">Inisialisasi Instalasi & Super Admin</h2>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Belum ada akun administrator pada database. Buat akun <span className="font-semibold">SUPER_ADMIN</span> pertama dan sesuaikan identitas sekolah Anda bila diperlukan. Formulir ini otomatis terkunci permanen setelah selesai.
              </p>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleBootstrapSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="bootstrap-name" className="block text-xs font-semibold text-slate-700">
                    Nama Lengkap Administrator *
                  </label>
                  <input
                    id="bootstrap-name"
                    type="text"
                    required
                    minLength={3}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Kepala Pengelola IT Sekolah"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="bootstrap-email" className="block text-xs font-semibold text-slate-700">
                    Email Administrator *
                  </label>
                  <input
                    id="bootstrap-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@sekolah.sch.id"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="bootstrap-password" className="block text-xs font-semibold text-slate-700">
                    Kata Sandi Kuat *
                  </label>
                  <input
                    id="bootstrap-password"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <ul className="mt-2.5 grid grid-cols-2 gap-1">
                    {passwordChecks.map((check) => (
                      <li
                        key={check.label}
                        className={`flex items-center gap-1.5 text-xs ${
                          check.ok ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{check.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <label htmlFor="bootstrap-confirm" className="block text-xs font-semibold text-slate-700">
                    Konfirmasi Kata Sandi *
                  </label>
                  <input
                    id="bootstrap-confirm"
                    type="password"
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                {/* Initial School Customization Wizard Toggle */}
                <div className="rounded-xl border border-slate-200 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setCustomizeSchool((v) => !v)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#0B1F3A]"
                  >
                    <span className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                      <span>Konfigurasi Identitas Sekolah Awal (Opsional)</span>
                    </span>
                    {customizeSchool ? (
                      <ChevronUp className="h-4 w-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-500" />
                    )}
                  </button>

                  {customizeSchool && (
                    <div className="grid gap-3 border-t border-slate-200 p-4 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label htmlFor="wizard-school-name" className="block text-[11px] font-semibold text-slate-700">
                          Nama Sekolah
                        </label>
                        <input
                          id="wizard-school-name"
                          type="text"
                          value={schoolName}
                          onChange={(e) => setSchoolName(e.target.value)}
                          placeholder="Contoh: SMK Negeri 1 Nusantara"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="wizard-npsn" className="block text-[11px] font-semibold text-slate-700">
                          NPSN
                        </label>
                        <input
                          id="wizard-npsn"
                          type="text"
                          value={npsn}
                          onChange={(e) => setNpsn(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="wizard-level" className="block text-[11px] font-semibold text-slate-700">
                            Jenjang
                          </label>
                          <input
                            id="wizard-level"
                            type="text"
                            value={educationLevel}
                            onChange={(e) => setEducationLevel(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                          />
                        </div>
                        <div>
                          <label htmlFor="wizard-status" className="block text-[11px] font-semibold text-slate-700">
                            Status
                          </label>
                          <select
                            id="wizard-status"
                            value={schoolStatus}
                            onChange={(e) => setSchoolStatus(e.target.value as SchoolStatus)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                          >
                            <option value="SWASTA">SWASTA</option>
                            <option value="NEGERI">NEGERI</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="wizard-city" className="block text-[11px] font-semibold text-slate-700">
                          Kota / Kabupaten
                        </label>
                        <input
                          id="wizard-city"
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Contoh: Surabaya"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="wizard-province" className="block text-[11px] font-semibold text-slate-700">
                          Provinsi
                        </label>
                        <input
                          id="wizard-province"
                          type="text"
                          value={province}
                          onChange={(e) => setProvince(e.target.value)}
                          placeholder="Contoh: Jawa Timur"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="wizard-principal" className="block text-[11px] font-semibold text-slate-700">
                          Kepala Sekolah
                        </label>
                        <input
                          id="wizard-principal"
                          type="text"
                          value={principalName}
                          onChange={(e) => setPrincipalName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="wizard-phone" className="block text-[11px] font-semibold text-slate-700">
                          Telepon Resmi
                        </label>
                        <input
                          id="wizard-phone"
                          type="text"
                          value={schoolPhone}
                          onChange={(e) => setSchoolPhone(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="wizard-school-email" className="block text-[11px] font-semibold text-slate-700">
                          Email Resmi Sekolah
                        </label>
                        <input
                          id="wizard-school-email"
                          type="email"
                          value={schoolEmail}
                          onChange={(e) => setSchoolEmail(e.target.value)}
                          placeholder="info@sekolah.sch.id"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label htmlFor="wizard-tagline" className="block text-[11px] font-semibold text-slate-700">
                          Tagline Sekolah
                        </label>
                        <input
                          id="wizard-tagline"
                          type="text"
                          value={taglineId}
                          onChange={(e) => setTaglineId(e.target.value)}
                          placeholder="Mencetak generasi unggul, berkarakter, dan siap kerja"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="wizard-primary" className="block text-[11px] font-semibold text-slate-700">
                          Warna Primer
                        </label>
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            id="wizard-primary"
                            type="color"
                            value={primaryColor}
                            onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                            className="h-8 w-10 rounded border border-slate-300 bg-white p-0.5"
                          />
                          <span className="font-mono text-xs text-slate-700">{primaryColor}</span>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="wizard-accent" className="block text-[11px] font-semibold text-slate-700">
                          Warna Aksen
                        </label>
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            id="wizard-accent"
                            type="color"
                            value={accentColor}
                            onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                            className="h-8 w-10 rounded border border-slate-300 bg-white p-0.5"
                          />
                          <span className="font-mono text-xs text-slate-700">{accentColor}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 w-full rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-950 disabled:opacity-60"
                >
                  {submitting ? 'Memproses Inisialisasi...' : 'Buat Akun Super Admin & Masuk'}
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 text-[#0B1F3A]">
                <Lock className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                <h2 className="font-display text-xl font-bold">Masuk Administrator CMS</h2>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Masukkan kredensial akun resmi sekolah. Sesi dilindungi cookie HTTP-only, CSRF,
                dan pembatasan percobaan login.
              </p>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                    Email Administrator
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@sekolah.sch.id"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                    Kata Sandi
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Memverifikasi Sesi...' : 'Masuk ke Dashboard'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
