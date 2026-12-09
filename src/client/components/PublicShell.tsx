import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ExternalLink,
  Globe,
  Grid2x2,
  Menu,
  MessageCircle,
  Search,
  UserRound,
  Wrench,
  X,
} from 'lucide-react';
import type { PublicCmsBundle } from '../../shared/cmsTypes';
import type { PublicExternalApp, PublicNavNode } from '../../shared/phase101Types';
import type { PublicChannelsPayload } from '../../shared/ppdbTypes';
import type { Locale } from '../../shared/types';
import { useAuth } from '../context/AuthContext';
import { usePublicIdentity } from '../context/PublicIdentityContext';
import { apiRequest } from '../lib/api';
import { PUBLIC_COPY } from '../lib/i18n';
import { ExternalAppIcon, SchoolLogoMark } from './ExternalAppIcon';

interface PublicShellProps {
  locale: Locale;
  children: React.ReactNode;
}

function resolveNavHref(locale: Locale, slugPath: string): { isExternal: boolean; href: string; end: boolean } {
  if (/^https:\/\//i.test(slugPath)) {
    return { isExternal: true, href: slugPath, end: false };
  }
  const clean = slugPath.trim();
  if (clean === '/' || clean === '' || clean === `/${locale}` || clean === `/${locale}/`) {
    return { isExternal: false, href: `/${locale}/`, end: true };
  }
  if (clean.startsWith('/id/') || clean.startsWith('/en/')) {
    const stripped = clean.replace(/^\/(id|en)/, '');
    return { isExternal: false, href: `/${locale}${stripped}`, end: false };
  }
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`;
  return { isExternal: false, href: `/${locale}${withSlash}`, end: false };
}

export function PublicShell({ locale, children }: PublicShellProps) {
  const { identity, loading, error, reload } = usePublicIdentity();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openMobileParentId, setOpenMobileParentId] = useState<string | null>(null);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [appsDropdownOpen, setAppsDropdownOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [channels, setChannels] = useState<PublicChannelsPayload | null>(null);
  const [cmsNav, setCmsNav] = useState<PublicCmsBundle['navigation'] | null>(null);
  const [externalApps, setExternalApps] = useState<PublicExternalApp[]>([]);
  const lastTrackedRef = useRef<string>('');
  const navContainerRef = useRef<HTMLDivElement | null>(null);

  const t = PUBLIC_COPY[locale];

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<PublicChannelsPayload>(`/api/v1/public/channels?locale=${locale}`).catch(() => null),
      apiRequest<PublicCmsBundle>(`/api/v1/public/cms?locale=${locale}`).catch(() => null),
    ]).then(([chRes, cmsRes]) => {
      if (!active) return;
      if (chRes) setChannels(chRes);
      if (cmsRes) {
        setCmsNav(cmsRes.navigation);
        setExternalApps(cmsRes.externalApps || []);
      }
    });
    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    setOpenDropdownId(null);
    setAppsDropdownOpen(false);
    setMobileNavOpen(false);
  }, [location.pathname, locale]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target as Node)) {
        setOpenDropdownId(null);
        setAppsDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdownId(null);
        setAppsDropdownOpen(false);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!identity || identity.website.maintenanceMode) return;
    const key = `${locale}:${location.pathname}`;
    if (lastTrackedRef.current === key) return;
    lastTrackedRef.current = key;
    void apiRequest('/api/v1/public/pageview', {
      method: 'POST',
      body: { path: location.pathname, locale },
    }).catch(() => {});
  }, [identity, locale, location.pathname]);

  const switchLocale = (target: Locale) => {
    if (target === locale) return;
    const stripped = location.pathname.replace(/^\/(id|en)(?=\/|$)/, '');
    const nextPath = `/${target}${stripped || '/'}${location.search}`;
    navigate(nextPath);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-slate-900">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
          <div className="mt-6 h-12 w-2/3 animate-pulse rounded bg-slate-200" />
          <div className="mt-10 h-64 w-full animate-pulse rounded-lg bg-slate-100" />
        </div>
      </div>
    );
  }

  if (error || !identity) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">
            {locale === 'id'
              ? 'Konfigurasi Sekolah Tidak Tersedia'
              : 'School Configuration Unavailable'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="bg-school-primary mt-6 rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            {locale === 'id' ? 'Muat Ulang' : 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  const { school, website, developerCredit } = identity;
  const regionDisplay = [school.village, school.district, school.city, school.province, school.country]
    .filter(Boolean)
    .join(', ');

  if (website.maintenanceMode && !user) {
    return (
      <div
        data-testid="public-maintenance-screen"
        className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-16 text-slate-900"
      >
        <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-center gap-3">
              <SchoolLogoMark logoUrl={school.logoUrl} schoolName={school.schoolName} size="md" />
              <div>
                <p className="text-school-primary font-display text-base font-extrabold">
                  {school.schoolName}
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                  NPSN {school.npsn} · {regionDisplay}
                </p>
              </div>
            </div>
            <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => switchLocale('id')}
                className={`rounded px-2 py-1 ${locale === 'id' ? 'bg-school-primary text-white' : 'text-slate-600'}`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => switchLocale('en')}
                className={`rounded px-2 py-1 ${locale === 'en' ? 'bg-school-primary text-white' : 'text-slate-600'}`}
              >
                EN
              </button>
            </div>
          </div>

          <div className="mt-6 flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700">
              <Wrench className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-school-primary font-display text-xl font-bold">
                {locale === 'en'
                  ? 'Scheduled Website Maintenance'
                  : 'Pemeliharaan Terjadwal Website Sekolah'}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {locale === 'en'
                  ? 'The official school portal is currently undergoing scheduled system maintenance to improve service quality. Please check back shortly.'
                  : 'Portal resmi sekolah sedang dalam pemeliharaan sistem terjadwal untuk peningkatan layanan informasi dan keamanan. Silakan kunjungi kembali beberapa saat lagi.'}
              </p>
            </div>
          </div>

          {(school.phone || school.email) && (
            <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                {locale === 'en' ? 'Official School Contact' : 'Kontak Resmi Sekolah'}
              </p>
              <div className="mt-1.5 space-y-1 font-mono tabular-nums">
                {school.phone && <p>Telp: {school.phone}</p>}
                {school.email && <p>Email: {school.email}</p>}
              </div>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs">
            <span className="text-slate-500">{developerCredit.copyright}</span>
            <Link to="/admin/login" className="text-school-accent font-semibold hover:underline">
              {locale === 'en' ? 'Administrator Sign In' : 'Masuk Administrator CMS'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Fallback standard routes used ONLY when the database navigation menu is empty
  const fallbackHeaderNodes: PublicNavNode[] = [
    { id: 'fb-home', parentId: null, label: t.navHome, slugPath: '/', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-profile', parentId: null, label: t.navProfile, slugPath: '/profil', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-academic', parentId: null, label: t.navAcademic, slugPath: '/akademik', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-news', parentId: null, label: t.navNews, slugPath: '/berita', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-gallery', parentId: null, label: t.navGallery, slugPath: '/galeri', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-ppdb', parentId: null, label: t.navAdmissions, slugPath: '/ppdb', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-contact', parentId: null, label: t.navContact, slugPath: '/kontak', targetBlank: false, isExternal: false, children: [] },
  ];

  const fallbackFooterNodes: PublicNavNode[] = [
    { id: 'fb-agenda', parentId: null, label: t.navAgenda, slugPath: '/agenda', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-downloads', parentId: null, label: t.navDownloads, slugPath: '/unduhan', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-complaints', parentId: null, label: t.navComplaints, slugPath: '/pengaduan', targetBlank: false, isExternal: false, children: [] },
    { id: 'fb-search', parentId: null, label: t.navSearch, slugPath: '/pencarian', targetBlank: false, isExternal: false, children: [] },
  ];

  const headerNodes =
    cmsNav && cmsNav.header.length > 0 ? cmsNav.header : fallbackHeaderNodes;
  const footerNodes =
    cmsNav && cmsNav.footer.length > 0 ? cmsNav.footer : fallbackFooterNodes;
  const mobileNodes =
    cmsNav && cmsNav.mobile.length > 0 ? cmsNav.mobile : headerNodes;

  const headerApps = externalApps.filter((a) => a.placement === 'HEADER');
  const dropdownApps = externalApps.filter((a) => a.placement === 'DROPDOWN');
  const footerApps = externalApps.filter((a) => a.placement === 'FOOTER');

  const activeWhatsApp = channels?.whatsapp || [];
  const visibleSocial = channels?.socialLinks || [];
  const footerNote = locale === 'en' ? website.footerNoteEn || website.footerNoteId : website.footerNoteId;

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      {website.maintenanceMode && user && (
        <div
          data-testid="admin-maintenance-preview-banner"
          className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Mode Pemeliharaan aktif untuk pengunjung publik. Anda melihat pratinjau langsung sebagai administrator ({user.email}).
              </span>
            </span>
            <Link to="/admin/backup" className="text-school-primary font-semibold underline">
              Kelola Mode Pemeliharaan
            </Link>
          </div>
        </div>
      )}

      <header
        ref={navContainerRef}
        className="glass-header sticky top-0 z-40 border-b border-slate-200/80 shadow-[0_1px_12px_-4px_rgba(11,31,58,0.08)]"
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to={`/${locale}/`}
            className="flex min-w-0 shrink-0 items-center gap-2.5"
          >
            <SchoolLogoMark
              logoUrl={school.logoUrl}
              schoolName={school.schoolName}
              size="sm"
            />
            <span className="text-school-primary max-w-[180px] truncate font-display text-sm font-extrabold tracking-tight sm:max-w-[240px] sm:text-base">
              {school.shortName || school.schoolName}
            </span>
          </Link>

          <nav
            aria-label={locale === 'id' ? 'Navigasi Utama' : 'Primary Navigation'}
            className="hidden items-center gap-4 text-sm font-medium text-slate-600 lg:flex"
          >
            {headerNodes.map((node) => {
              const target = resolveNavHref(locale, node.slugPath);
              const hasChildren = node.children && node.children.length > 0;

              if (hasChildren) {
                const isOpen = openDropdownId === node.id;
                return (
                  <div key={node.id} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenDropdownId(isOpen ? null : node.id);
                        setAppsDropdownOpen(false);
                      }}
                      aria-expanded={isOpen}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-slate-600 transition-colors hover:text-[#0B1F3A]"
                    >
                      <span>{node.label}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="absolute top-full left-0 mt-2 w-56 rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-lg">
                        {!target.isExternal ? (
                          <Link
                            to={target.href}
                            onClick={() => setOpenDropdownId(null)}
                            className="block rounded-lg px-3 py-2 text-xs font-semibold text-[#0B1F3A] transition-colors hover:bg-slate-50"
                          >
                            {node.label}
                          </Link>
                        ) : (
                          <a
                            href={target.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpenDropdownId(null)}
                            className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-[#0B1F3A] transition-colors hover:bg-slate-50"
                          >
                            <span>{node.label}</span>
                            <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          </a>
                        )}
                        <div className="my-1 border-t border-slate-100" />
                        {node.children.map((child) => {
                          const cTarget = resolveNavHref(locale, child.slugPath);
                          return cTarget.isExternal || child.targetBlank ? (
                            <a
                              key={child.id}
                              href={cTarget.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenDropdownId(null)}
                              className="flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-[#1D4ED8]"
                            >
                              <span>{child.label}</span>
                              <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            </a>
                          ) : (
                            <Link
                              key={child.id}
                              to={cTarget.href}
                              onClick={() => setOpenDropdownId(null)}
                              className="block rounded-lg px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-[#1D4ED8]"
                            >
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              if (target.isExternal || node.targetBlank) {
                return (
                  <a
                    key={node.id}
                    href={target.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-slate-600 transition-colors hover:text-[#0B1F3A]"
                  >
                    <span>{node.label}</span>
                    <ExternalLink className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  </a>
                );
              }

              return (
                <NavLink
                  key={node.id}
                  to={target.href}
                  end={target.end}
                  className={({ isActive }) =>
                    `shrink-0 whitespace-nowrap transition-colors ${
                      isActive ? 'text-school-accent font-semibold' : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`
                  }
                >
                  {node.label}
                </NavLink>
              );
            })}

            {/* Optional External Applications Dropdown in Header */}
            {dropdownApps.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setAppsDropdownOpen((p) => !p);
                    setOpenDropdownId(null);
                  }}
                  aria-expanded={appsDropdownOpen}
                  data-testid="header-apps-dropdown-trigger"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-slate-600 transition-colors hover:text-[#0B1F3A]"
                >
                  <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{locale === 'en' ? 'Apps' : 'Aplikasi'}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${appsDropdownOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {appsDropdownOpen && (
                  <div className="absolute top-full right-0 mt-2 w-64 rounded-xl border border-slate-200/90 bg-white p-2 shadow-lg">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                      {locale === 'en' ? 'School Applications' : 'Aplikasi Eksternal Sekolah'}
                    </p>
                    <div className="mt-1 space-y-1">
                      {dropdownApps.map((app) => (
                        <a
                          key={app.id}
                          href={app.appUrl}
                          target={app.openInNewTab ? '_blank' : undefined}
                          rel={app.openInNewTab ? 'noopener noreferrer' : undefined}
                          onClick={() => setAppsDropdownOpen(false)}
                          className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-slate-50"
                        >
                          <span
                            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white"
                            style={{ backgroundColor: app.buttonColor }}
                          >
                            <ExternalAppIcon iconKey={app.iconKey} className="h-3.5 w-3.5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1 text-xs font-semibold text-slate-900">
                              <span className="truncate">{app.name}</span>
                              {app.openInNewTab && <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />}
                            </span>
                            {app.description && (
                              <span className="mt-0.5 block line-clamp-1 text-[11px] text-slate-500">
                                {app.description}
                              </span>
                            )}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {/* Optional Single-Line External App CTA button in Header */}
            {headerApps.slice(0, 1).map((app) => (
              <a
                key={app.id}
                href={app.appUrl}
                target={app.openInNewTab ? '_blank' : undefined}
                rel={app.openInNewTab ? 'noopener noreferrer' : undefined}
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-300 hover:text-[#1D4ED8] xl:inline-flex"
              >
                <ExternalAppIcon iconKey={app.iconKey} className="h-3.5 w-3.5 text-[#1D4ED8]" />
                <span>{app.name}</span>
              </a>
            ))}

            <Link
              to={`/${locale}/pencarian`}
              aria-label={t.navSearch}
              title={t.navSearch}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white/80 text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0B1F3A]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </Link>

            <div
              role="group"
              aria-label={locale === 'id' ? 'Pilihan Bahasa' : 'Language Switcher'}
              className="flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold"
            >
              <button
                type="button"
                onClick={() => switchLocale('id')}
                aria-pressed={locale === 'id'}
                className={`shrink-0 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                  locale === 'id' ? 'bg-school-primary text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => switchLocale('en')}
                aria-pressed={locale === 'en'}
                className={`shrink-0 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                  locale === 'en' ? 'bg-school-primary text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            <Link
              to={user ? '/admin' : '/admin/login'}
              data-testid="public-admin-access-icon"
              title={
                user
                  ? locale === 'en'
                    ? 'Website Administrator Dashboard'
                    : 'Dashboard Pengelola Website'
                  : locale === 'en'
                    ? 'Website Administrator Login'
                    : 'Login pengelola website'
              }
              aria-label={
                user
                  ? locale === 'en'
                    ? 'Open website administrator dashboard'
                    : 'Buka dashboard pengelola website'
                  : locale === 'en'
                    ? 'Website administrator login'
                    : 'Login pengelola website'
              }
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0B1F3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
            >
              <UserRound className="h-[19px] w-[19px]" strokeWidth={1.85} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileNavOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 lg:hidden"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav
            aria-label="Mobile Navigation"
            className="max-h-[80vh] overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 shadow-lg lg:hidden"
          >
            <div className="flex flex-col gap-1 text-sm font-medium text-slate-700">
              {mobileNodes.map((node) => {
                const target = resolveNavHref(locale, node.slugPath);
                const hasChildren = node.children && node.children.length > 0;
                const expanded = openMobileParentId === node.id;

                if (hasChildren) {
                  return (
                    <div key={node.id} className="rounded-lg">
                      <button
                        type="button"
                        onClick={() => setOpenMobileParentId(expanded ? null : node.id)}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                      >
                        <span>{node.label}</span>
                        <ChevronDown
                          className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {expanded && (
                        <div className="mt-1 ml-3 space-y-1 border-l border-slate-200 pl-3">
                          {node.children.map((child) => {
                            const cTarget = resolveNavHref(locale, child.slugPath);
                            return cTarget.isExternal || child.targetBlank ? (
                              <a
                                key={child.id}
                                href={cTarget.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setMobileNavOpen(false)}
                                className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                <span>{child.label}</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <Link
                                key={child.id}
                                to={cTarget.href}
                                onClick={() => setMobileNavOpen(false)}
                                className="block rounded-md px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                              >
                                {child.label}
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                return target.isExternal || node.targetBlank ? (
                  <a
                    key={node.id}
                    href={target.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileNavOpen(false)}
                    className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-slate-50"
                  >
                    <span>{node.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </a>
                ) : (
                  <NavLink
                    key={node.id}
                    to={target.href}
                    end={target.end}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) =>
                      `rounded-lg px-3 py-2 ${
                        isActive ? 'bg-blue-50 font-semibold text-[#1D4ED8]' : 'hover:bg-slate-50'
                      }`
                    }
                  >
                    {node.label}
                  </NavLink>
                );
              })}

              <div className="my-2 border-t border-slate-100" />
              {footerNodes.map((node) => {
                const target = resolveNavHref(locale, node.slugPath);
                return target.isExternal ? (
                  <a
                    key={node.id}
                    href={target.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileNavOpen(false)}
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50"
                  >
                    <span>{node.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </a>
                ) : (
                  <Link
                    key={node.id}
                    to={target.href}
                    onClick={() => setMobileNavOpen(false)}
                    className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-50"
                  >
                    {node.label}
                  </Link>
                );
              })}

              {(headerApps.length > 0 || dropdownApps.length > 0) && (
                <>
                  <div className="my-2 border-t border-slate-100" />
                  <p className="px-3 text-[11px] font-semibold text-slate-400 uppercase">
                    {locale === 'en' ? 'School Applications' : 'Aplikasi Eksternal'}
                  </p>
                  {[...headerApps, ...dropdownApps].map((app) => (
                    <a
                      key={app.id}
                      href={app.appUrl}
                      target={app.openInNewTab ? '_blank' : undefined}
                      rel={app.openInNewTab ? 'noopener noreferrer' : undefined}
                      onClick={() => setMobileNavOpen(false)}
                      className="flex items-center justify-between rounded-lg px-3 py-2 text-slate-700 hover:bg-slate-50"
                    >
                      <span className="inline-flex items-center gap-2">
                        <ExternalAppIcon iconKey={app.iconKey} className="h-4 w-4 text-[#1D4ED8]" />
                        <span>{app.name}</span>
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    </a>
                  ))}
                </>
              )}

              <div className="my-2 border-t border-slate-100" />
              <Link
                to={user ? '/admin' : '/admin/login'}
                onClick={() => setMobileNavOpen(false)}
                className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <UserRound className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>
                  {user
                    ? locale === 'en'
                      ? 'Administrator Dashboard'
                      : 'Dashboard Pengelola'
                    : locale === 'en'
                      ? 'Administrator Login'
                      : 'Login Pengelola Website'}
                </span>
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-school-primary border-t border-slate-200/20 text-slate-300">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-8 md:grid-cols-4">
            <div className="md:col-span-2">
              <div className="flex items-center gap-3">
                <SchoolLogoMark
                  logoUrl={school.logoUrl}
                  schoolName={school.schoolName}
                  size="md"
                  variant="dark"
                />
                <div>
                  <p className="font-display text-base font-bold text-white">{school.schoolName}</p>
                  <p className="mt-0.5 font-mono text-xs text-sky-200/90 tabular-nums">
                    NPSN {school.npsn} · {school.educationLevel} · {school.schoolStatus}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-300">{regionDisplay}</p>
              {school.streetAddress && (
                <p className="mt-1.5 max-w-md text-xs text-slate-400">
                  {school.streetAddress}
                  {school.rtRw ? `, RT/RW ${school.rtRw}` : ''}
                </p>
              )}
              {footerNote && (
                <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-300/90">{footerNote}</p>
              )}
              {visibleSocial.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2.5">
                  {visibleSocial.map((soc) => (
                    <a
                      key={soc.id}
                      href={soc.url || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-sky-300/50 hover:text-white"
                    >
                      <span>{soc.label}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold text-white">{t.footerNavTitle}</p>
              <ul className="mt-3 space-y-2 text-xs text-slate-300">
                {headerNodes.map((node) => {
                  const target = resolveNavHref(locale, node.slugPath);
                  return (
                    <li key={node.id}>
                      {target.isExternal || node.targetBlank ? (
                        <a
                          href={target.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <span>{node.label}</span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      ) : (
                        <Link to={target.href} className="hover:text-white">
                          {node.label}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-white">{t.footerOfficialTitle}</p>
              <ul className="mt-3 space-y-2 text-xs text-slate-300">
                {footerNodes.map((node) => {
                  const target = resolveNavHref(locale, node.slugPath);
                  return (
                    <li key={node.id}>
                      {target.isExternal || node.targetBlank ? (
                        <a
                          href={target.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <span>{node.label}</span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      ) : (
                        <Link to={target.href} className="hover:text-white">
                          {node.label}
                        </Link>
                      )}
                    </li>
                  );
                })}
                {footerApps.map((app) => (
                  <li key={app.id}>
                    <a
                      href={app.appUrl}
                      target={app.openInNewTab ? '_blank' : undefined}
                      rel={app.openInNewTab ? 'noopener noreferrer' : undefined}
                      className="inline-flex items-center gap-1.5 text-sky-200 hover:text-white"
                    >
                      <ExternalAppIcon iconKey={app.iconKey} className="h-3 w-3" />
                      <span>{app.name}</span>
                      {app.openInNewTab && <ExternalLink className="h-3 w-3 opacity-70" />}
                    </a>
                  </li>
                ))}
                <li>
                  <Link
                    to={user ? '/admin' : '/admin/login'}
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white"
                  >
                    <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {user
                        ? locale === 'en'
                          ? 'Administrator Dashboard'
                          : 'Dashboard Pengelola'
                        : locale === 'en'
                          ? 'Administrator Login'
                          : 'Login Pengelola'}
                    </span>
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => switchLocale(locale === 'id' ? 'en' : 'id')}
                    className="inline-flex items-center gap-1.5 text-left font-medium text-sky-300 hover:text-white"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {locale === 'id' ? 'Switch to English (/en/)' : 'Ganti ke Bahasa Indonesia (/id/)'}
                    </span>
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-6 text-[11px] text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-slate-300">
              {website.schoolCopyright || `© ${new Date().getFullYear()} ${school.schoolName}.`}
            </p>
            <p>
              {t.footerManagedBy}{' '}
              <span className="font-semibold text-slate-200">{developerCredit.productIdentity}</span>{' '}
              · {developerCredit.copyright}
            </p>
          </div>
        </div>
      </footer>

      {activeWhatsApp.length > 0 && (
        <div className="fixed right-5 bottom-5 z-40 flex flex-col items-end gap-2">
          {waOpen && (
            <div
              role="dialog"
              aria-label={locale === 'en' ? 'Official WhatsApp Channels' : 'Saluran WhatsApp Resmi'}
              className="w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <p className="text-school-primary font-display text-xs font-bold">
                  {locale === 'en' ? 'Official WhatsApp Services' : 'Layanan WhatsApp Resmi'}
                </p>
                <button
                  type="button"
                  onClick={() => setWaOpen(false)}
                  aria-label="Close WhatsApp menu"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {activeWhatsApp.map((ch) => (
                  <a
                    key={ch.id}
                    href={ch.waUrl || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-600 hover:bg-emerald-50 hover:text-emerald-900"
                  >
                    <span className="truncate">{ch.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setWaOpen((prev) => !prev)}
            aria-expanded={waOpen}
            aria-label={locale === 'en' ? 'Chat via Official WhatsApp' : 'Hubungi WhatsApp Resmi'}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-md transition-colors hover:bg-emerald-800"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>WhatsApp</span>
          </button>
        </div>
      )}
    </div>
  );
}
