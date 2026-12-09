import React, { useEffect } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { usePublicIdentity } from '../context/PublicIdentityContext';

const RELEASE_PHASES = [
  { phase: 'Phase 1', title: 'Fondasi Arsitektur, Skema PostgreSQL & Keamanan Auth/RBAC', status: 'SELESAI' },
  { phase: 'Phase 2', title: 'Core CMS, Media Library & Alur Editorial Persetujuan', status: 'SELESAI' },
  { phase: 'Phase 3', title: 'Visual Website Builder Bilingual (17 Blok Aman & Revisi)', status: 'SELESAI' },
  { phase: 'Phase 4', title: 'Portal Publik Sekolah, Pencarian Global & Saluran WhatsApp', status: 'SELESAI' },
  { phase: 'Phase 5', title: 'Sistem PPDB / SPMB Online Terenkripsi & Panel Verifikasi', status: 'SELESAI' },
  { phase: 'Phase 6', title: 'Agenda, Kalender Akademik, Galeri, Unduhan & Pengaduan Privat', status: 'SELESAI' },
  { phase: 'Phase 7', title: 'SEO Dinamis (robots.txt, sitemap.xml, JSON-LD) & Audit Keamanan', status: 'SELESAI' },
  { phase: 'Phase 8', title: 'Abstraksi Storage S3, Analitik Tanpa PII, Maintenance & Restore Transaksional', status: 'SELESAI' },
  { phase: 'Phase 9', title: 'Paket Deployment Self-Hosted Ubuntu/Proxmox, Caddy & Cloudflare Tunnel', status: 'SELESAI' },
  { phase: 'Phase 10', title: 'Keamanan Akun Mandiri, Audit Terjemahan ID/EN, 404 & Serah Terima Produksi v1.0', status: 'SELESAI' },
];

export function AdminAboutPage() {
  const { identity } = usePublicIdentity();

  useEffect(() => {
    document.title = 'Tentang ZENPRO — ZENPRO School CMS';
  }, []);

  return (
    <div data-testid="admin-about-page" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B1F3A]">
            ZENPRO WEBSITE SEKOLAH PROFESSIONAL
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Official School Website &amp; Integrated Content Management System
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-800">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>v1.0.0 · PHASE 10 PRODUCTION</span>
        </span>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <dl className="divide-y divide-slate-200 text-sm">
          <div className="grid gap-2 py-3 sm:grid-cols-12">
            <dt className="font-semibold text-slate-500 sm:col-span-4">Product Identity</dt>
            <dd className="font-semibold text-[#0B1F3A] sm:col-span-8">ZENPRO for Education</dd>
          </div>
          <div className="grid gap-2 py-3 sm:grid-cols-12">
            <dt className="font-semibold text-slate-500 sm:col-span-4">Copyright</dt>
            <dd className="text-slate-800 sm:col-span-8">
              © 2026 Maher Zen. All Rights Reserved.
            </dd>
          </div>
          <div className="grid gap-2 py-3 sm:grid-cols-12">
            <dt className="font-semibold text-slate-500 sm:col-span-4">Institusi Terkonfigurasi</dt>
            <dd className="font-medium text-slate-900 sm:col-span-8">
              {identity?.school.schoolName || 'Belum Dikonfigurasi'}{' '}
              {identity?.school.npsn ? (
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  · NPSN {identity.school.npsn}
                </span>
              ) : null}
            </dd>
          </div>
          <div className="grid gap-2 py-3 sm:grid-cols-12">
            <dt className="font-semibold text-slate-500 sm:col-span-4">Arsitektur</dt>
            <dd className="text-slate-800 sm:col-span-8">
              Modular Monolith (React 19 + TypeScript + Tailwind CSS v4 + Express API + PostgreSQL 67 Tabel / Prisma Schema)
            </dd>
          </div>
          <div className="grid gap-2 py-3 sm:grid-cols-12">
            <dt className="font-semibold text-slate-500 sm:col-span-4">Target Deployment</dt>
            <dd className="text-slate-800 sm:col-span-8">
              Ubuntu Server 24.04 LTS (Proxmox VM), PostgreSQL 16+, Caddy Reverse Proxy, Cloudflare Tunnel — portabel penuh tanpa ketergantungan cloud berbayar.
            </dd>
          </div>
          <div className="grid gap-2 py-3 sm:grid-cols-12">
            <dt className="font-semibold text-slate-500 sm:col-span-4">Status Rilis</dt>
            <dd className="font-mono text-xs text-emerald-800 sm:col-span-8">
              PHASE 10 — Production v1.0 Final Verified Release &amp; Handover (10/10 Fase Selesai)
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-bold text-[#0B1F3A]">
          Matriks Kelengkapan 10 Fase Produksi
        </h2>
        <div className="mt-4 divide-y divide-slate-200">
          {RELEASE_PHASES.map((item) => (
            <div key={item.phase} className="flex items-center justify-between gap-4 py-3 text-xs">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <div>
                  <span className="font-mono font-bold text-[#0B1F3A]">{item.phase}</span>
                  <span className="mx-2 text-slate-300">|</span>
                  <span className="text-slate-800">{item.title}</span>
                </div>
              </div>
              <span className="shrink-0 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                {item.status}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
