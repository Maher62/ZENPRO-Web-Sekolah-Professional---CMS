import React from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  ClipboardCheck,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Laptop,
  Library,
  Mail,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ExternalAppIconKey } from '../../shared/phase101Types';

const ICON_MAP: Record<ExternalAppIconKey, React.ComponentType<{ className?: string }>> = {
  globe: Globe,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  'clipboard-check': ClipboardCheck,
  'file-spreadsheet': FileSpreadsheet,
  laptop: Laptop,
  library: Library,
  'shield-check': ShieldCheck,
  calendar: Calendar,
  mail: Mail,
  users: Users,
  award: Award,
};

export const EXTERNAL_APP_ICON_OPTIONS: Array<{ key: ExternalAppIconKey; label: string }> = [
  { key: 'globe', label: 'Portal Web (Globe)' },
  { key: 'graduation-cap', label: 'Akademik / SIAKAD' },
  { key: 'book-open', label: 'E-Learning / LMS' },
  { key: 'clipboard-check', label: 'CBT / Ujian Online' },
  { key: 'file-spreadsheet', label: 'E-Rapor / Nilai' },
  { key: 'laptop', label: 'Portal Siswa / Guru' },
  { key: 'library', label: 'Perpustakaan Digital' },
  { key: 'shield-check', label: 'Presensi / Keamanan' },
  { key: 'calendar', label: 'Jadwal & Kalender' },
  { key: 'mail', label: 'Email Sekolah' },
  { key: 'users', label: 'Alumni / Orang Tua' },
  { key: 'award', label: 'Bursa Kerja / Prestasi' },
];

export function ExternalAppIcon({
  iconKey,
  className = 'h-4 w-4',
}: {
  iconKey: ExternalAppIconKey | string;
  className?: string;
}) {
  const Icon = ICON_MAP[iconKey as ExternalAppIconKey] || Globe;
  return <Icon className={className} aria-hidden="true" />;
}

export function SchoolLogoMark({
  logoUrl,
  schoolName,
  size = 'md',
  variant = 'light',
}: {
  logoUrl?: string | null;
  schoolName: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'light' | 'dark';
}) {
  const sizeClass =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';

  if (logoUrl) {
    return (
      <span
        className={`inline-flex ${sizeClass} shrink-0 items-center justify-center overflow-hidden rounded-lg ${
          variant === 'dark'
            ? 'bg-white/95 p-1 shadow-xs'
            : 'border border-slate-200/80 bg-white p-1 shadow-xs'
        }`}
      >
        <img
          src={logoUrl}
          alt={`Logo ${schoolName}`}
          className="h-full w-full object-contain"
          loading="eager"
        />
      </span>
    );
  }

  const initials = schoolName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <span
      aria-hidden="true"
      className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-lg font-display text-xs font-extrabold tracking-tight ${
        variant === 'dark'
          ? 'bg-white/15 text-white ring-1 ring-white/25'
          : 'bg-school-gradient text-white shadow-xs'
      }`}
    >
      {initials || 'SC'}
    </span>
  );
}
