import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BookHeart,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  Database,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderHeart,
  FolderOpen,
  GraduationCap,
  Grid2x2,
  Image as ImageIcon,
  Images,
  Info,
  KeyRound,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquareQuote,
  Navigation,
  Settings,
  Share2,
  Shield,
  Tags,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { SchoolLogoMark } from './ExternalAppIcon';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';

interface SidebarItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  anyPermissions?: string[];
  phaseTag?: string;
}

interface SidebarGroup {
  heading: string;
  items: SidebarItem[];
}

const SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    heading: 'Dashboard',
    items: [{ label: 'Dashboard', to: '/admin', icon: LayoutDashboard, permission: 'dashboard.view' }],
  },
  {
    heading: 'Website Management',
    items: [
      { label: 'Identitas & Branding', to: '/admin/identity', icon: Building2, permission: 'settings.read' },
      { label: 'Hero Carousel', to: '/admin/hero-slides', icon: Images, permission: 'website.builder.edit' },
      { label: 'Visual Website Builder', to: '/admin/builder', icon: Layers, permission: 'website.builder.edit' },
      { label: 'Kelola Halaman', to: '/admin/pages', icon: FileText, permission: 'pages.read' },
      { label: 'Menu Navigasi', to: '/admin/menus', icon: Navigation, permission: 'menus.manage' },
      { label: 'Aplikasi Eksternal', to: '/admin/external-apps', icon: Grid2x2, permission: 'settings.read' },
    ],
  },
  {
    heading: 'Content Management',
    items: [
      { label: 'Berita & Artikel', to: '/admin/posts', icon: BookOpen, permission: 'posts.read' },
      { label: 'Agenda & Kalender', to: '/admin/events', icon: Calendar, permission: 'events.manage' },
      { label: 'Galeri Foto & Video', to: '/admin/gallery', icon: ImageIcon, permission: 'gallery.manage' },
      { label: 'Pusat Download', to: '/admin/downloads', icon: Download, permission: 'downloads.manage' },
    ],
  },
  {
    heading: 'Multimedia',
    items: [
      { label: 'Video YouTube', to: '/admin/multimedia/videos', icon: Film, permission: 'multimedia.view' },
      { label: 'Social Media', to: '/admin/multimedia/social', icon: Share2, permission: 'social_media.view' },
      {
        label: 'Konten Saya',
        to: '/admin/multimedia/mine',
        icon: FolderHeart,
        anyPermissions: ['multimedia.create', 'social_media.create', 'multimedia.view', 'social_media.view'],
      },
      {
        label: 'Menunggu Persetujuan',
        to: '/admin/multimedia/pending',
        icon: ClipboardCheck,
        anyPermissions: ['multimedia.review', 'multimedia.publish', 'social_media.review', 'social_media.publish'],
      },
    ],
  },
  {
    heading: 'School Profile',
    items: [
      {
        label: 'Sambutan Kepala Sekolah',
        to: '/admin/principal-welcome',
        icon: MessageSquareQuote,
        anyPermissions: [
          'principal_welcome.view',
          'principal_welcome.edit',
          'principal_welcome.publish',
          'school_profile.manage',
        ],
      },
      { label: 'Profil & Fasilitas', to: '/admin/school-profile', icon: Award, permission: 'dashboard.view' },
      { label: 'Program Keahlian', to: '/admin/gtk-programs', icon: GraduationCap, permission: 'dashboard.view' },
    ],
  },
  {
    heading: 'GTK',
    items: [
      {
        label: 'Data Guru & Tendik',
        to: '/admin/gtk',
        icon: Users,
        anyPermissions: [
          'gtk.view',
          'gtk.create',
          'gtk.edit_own',
          'gtk.edit_all',
          'gtk.review',
          'gtk.publish',
          'school_profile.manage',
        ],
      },
      {
        label: 'Kategori GTK',
        to: '/admin/gtk/categories',
        icon: Tags,
        anyPermissions: ['gtk.manage_categories', 'school_profile.manage'],
      },
      {
        label: 'Pengajuan Perubahan Profil',
        to: '/admin/gtk/pending',
        icon: UserCheck,
        anyPermissions: ['gtk.review', 'gtk.publish', 'school_profile.manage'],
      },
    ],
  },
  {
    heading: 'Alumni',
    items: [
      {
        label: 'Chapters & Memories',
        to: '/admin/alumni',
        icon: BookHeart,
        anyPermissions: ['alumni.view', 'alumni.review', 'alumni.publish', 'alumni.delete'],
      },
      {
        label: 'Kiriman Menunggu Moderasi',
        to: '/admin/alumni/pending',
        icon: ClipboardCheck,
        anyPermissions: ['alumni.review', 'alumni.publish'],
      },
      {
        label: 'Konten Alumni Terbit',
        to: '/admin/alumni/published',
        icon: Award,
        anyPermissions: ['alumni.view', 'alumni.publish'],
      },
    ],
  },
  {
    heading: 'School Services',
    items: [
      { label: 'Manajemen PPDB/SPMB', to: '/admin/ppdb', icon: Users, permission: 'ppdb.read' },
      {
        label: 'Pengaduan & Aspirasi',
        to: '/admin/complaints',
        icon: MessageSquare,
        anyPermissions: ['complaints.manage_all', 'complaints.read_assigned'],
      },
    ],
  },
  {
    heading: 'System Management',
    items: [
      { label: 'Manajemen Pengguna', to: '/admin/users', icon: Users, permission: 'users.read' },
      { label: 'Role & Permissions', to: '/admin/roles', icon: Shield, permission: 'roles.read' },
      { label: 'Audit Log', to: '/admin/audit-logs', icon: Activity, permission: 'audit.read' },
      { label: 'Sesi Aktif', to: '/admin/sessions', icon: KeyRound, permission: 'sessions.read' },
      { label: 'Media Library', to: '/admin/media', icon: FolderOpen, permission: 'media.read' },
      { label: 'Operasional, SEO & Backup', to: '/admin/backup', icon: Database, permission: 'dashboard.view' },
      { label: 'Keamanan Akun', to: '/admin/account', icon: Lock },
      { label: 'Tentang ZENPRO', to: '/admin/about', icon: Info },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/identity': 'Identitas Website, Logo & Branding',
  '/admin/hero-slides': 'Hero Carousel & Banner Beranda',
  '/admin/builder': 'Visual Website Builder',
  '/admin/pages': 'Kelola Halaman Website',
  '/admin/menus': 'Menu Navigasi',
  '/admin/external-apps': 'Tautan Aplikasi Eksternal Sekolah',
  '/admin/posts': 'Berita, Artikel & Pengumuman',
  '/admin/events': 'Agenda & Kalender Akademik',
  '/admin/gallery': 'Galeri Foto & Video',
  '/admin/downloads': 'Pusat Download Dokumen',
  '/admin/multimedia/videos': 'Multimedia · Video YouTube',
  '/admin/multimedia/social': 'Multimedia · Social Media',
  '/admin/multimedia/mine': 'Multimedia · Konten Saya',
  '/admin/multimedia/pending': 'Multimedia · Menunggu Persetujuan',
  '/admin/principal-welcome': 'Profil Sekolah · Sambutan Kepala Sekolah',
  '/admin/school-profile': 'Profil Sekolah, Fasilitas & Prestasi',
  '/admin/gtk-programs': 'GTK & Program Keahlian',
  '/admin/gtk': 'GTK · Data Guru & Tenaga Kependidikan',
  '/admin/gtk/categories': 'GTK · Kategori Guru & Tendik',
  '/admin/gtk/pending': 'GTK · Pengajuan Perubahan Profil',
  '/admin/alumni': 'Alumni · Chapters & Memories',
  '/admin/alumni/pending': 'Alumni · Kiriman Menunggu Moderasi',
  '/admin/alumni/published': 'Alumni · Konten Alumni Terbit',
  '/admin/ppdb': 'Manajemen PPDB / SPMB',
  '/admin/complaints': 'Pengaduan & Aspirasi Privat',
  '/admin/media': 'Media Library',
  '/admin/users': 'Manajemen Pengguna',
  '/admin/roles': 'Role & Permissions',
  '/admin/audit-logs': 'Audit Log Keamanan',
  '/admin/sessions': 'Sesi Aktif',
  '/admin/backup': 'Operasional, Keamanan & Backup Sistem',
  '/admin/account': 'Keamanan Akun & Sesi Pribadi',
  '/admin/about': 'Tentang ZENPRO',
};

export function AdminLayout() {
  const { user, logout, hasPermission } = useAuth();
  const { identity } = usePublicIdentity();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const currentTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/admin/builder/')
      ? 'Visual Website Builder'
      : 'Administration CMS');

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const renderNav = (onSelect?: () => void) => (
    <div className="flex h-full flex-col bg-[#0B1F3A] text-slate-200">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <SchoolLogoMark
            logoUrl={identity?.school.logoUrl}
            schoolName={identity?.school.schoolName || 'Portal Sekolah'}
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold text-white">
              {identity?.school.schoolName || 'Portal Sekolah'}
            </p>
            <p className="font-mono text-[11px] text-blue-200/80 tabular-nums">
              CMS{identity?.school.npsn ? ` · NPSN ${identity.school.npsn}` : ''}
            </p>
          </div>
        </div>
        {onSelect && (
          <button
            type="button"
            onClick={onSelect}
            aria-label="Close sidebar"
            className="rounded p-1.5 text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav aria-label="CMS Sidebar Navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {SIDEBAR_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.anyPermissions && item.anyPermissions.length > 0) {
              return item.anyPermissions.some((p) => hasPermission(p));
            }
            return !item.permission || hasPermission(item.permission);
          });
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.heading}>
              <p className="px-3 text-[11px] font-semibold text-slate-400">{group.heading}</p>
              <ul className="mt-1.5 space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/admin'}
                        onClick={onSelect}
                        className={({ isActive }) =>
                          `flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-[#1D4ED8] text-white'
                              : 'text-slate-300 hover:bg-white/10 hover:text-white'
                          }`
                        }
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.phaseTag && (
                          <span className="shrink-0 font-mono text-[10px] text-slate-400">
                            {item.phaseTag}
                          </span>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">{user?.fullName}</p>
            <p className="truncate font-mono text-[11px] text-slate-400">
              {user?.roles.join(', ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{renderNav()}</aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw]">{renderNav(() => setSidebarOpen(false))}</aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500">
                Admin CMS <span aria-hidden="true">/</span>{' '}
                <span className="font-medium text-slate-900">{currentTitle}</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <Link
              to="/id/"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
            >
              <span>Website Publik</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:inline-flex"
            >
              <Settings className="hidden h-3.5 w-3.5" aria-hidden="true" />
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
