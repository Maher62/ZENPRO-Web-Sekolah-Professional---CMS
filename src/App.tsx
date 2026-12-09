import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './client/components/AdminLayout';
import { AuthProvider, useAuth } from './client/context/AuthContext';
import { PublicIdentityProvider } from './client/context/PublicIdentityContext';
import { AdminAboutPage } from './client/pages/AdminAboutPage';
import { AdminAccountSecurityPage } from './client/pages/AdminAccountSecurityPage';
import { AdminAlumniPage } from './client/pages/AdminAlumniPage';
import { AdminAuditLogsPage } from './client/pages/AdminAuditLogsPage';
import { AdminComplaintsPage } from './client/pages/AdminComplaintsPage';
import { AdminDashboardPage } from './client/pages/AdminDashboardPage';
import { AdminDownloadsPage } from './client/pages/AdminDownloadsPage';
import { AdminEventsPage } from './client/pages/AdminEventsPage';
import { AdminExternalAppsPage } from './client/pages/AdminExternalAppsPage';
import { AdminGalleryPage } from './client/pages/AdminGalleryPage';
import { AdminGtkPage } from './client/pages/AdminGtkPage';
import { AdminGtkProgramsPage } from './client/pages/AdminGtkProgramsPage';
import { AdminHeroSlidesPage } from './client/pages/AdminHeroSlidesPage';
import { AdminIdentityPage } from './client/pages/AdminIdentityPage';
import { AdminLoginPage } from './client/pages/AdminLoginPage';
import { AdminMediaPage } from './client/pages/AdminMediaPage';
import { AdminMenusPage } from './client/pages/AdminMenusPage';
import { AdminMultimediaPage } from './client/pages/AdminMultimediaPage';
import { AdminPagesPage } from './client/pages/AdminPagesPage';
import { AdminPostsPage } from './client/pages/AdminPostsPage';
import { AdminPpdbPage } from './client/pages/AdminPpdbPage';
import { AdminPrincipalWelcomePage } from './client/pages/AdminPrincipalWelcomePage';
import { AdminRolesPage } from './client/pages/AdminRolesPage';
import { AdminSchoolProfilePage } from './client/pages/AdminSchoolProfilePage';
import { AdminSessionsPage } from './client/pages/AdminSessionsPage';
import { AdminSystemBackupPage } from './client/pages/AdminSystemBackupPage';
import { AdminUsersPage } from './client/pages/AdminUsersPage';
import { AdminVisualBuilderPage } from './client/pages/AdminVisualBuilderPage';
import { PublicAcademicPage } from './client/pages/PublicAcademicPage';
import { PublicComplaintsPage } from './client/pages/PublicComplaintsPage';
import { PublicContactPage } from './client/pages/PublicContactPage';
import { PublicDownloadsPage } from './client/pages/PublicDownloadsPage';
import { PublicDynamicPage } from './client/pages/PublicDynamicPage';
import { PublicEventsPage } from './client/pages/PublicEventsPage';
import { PublicGalleryPage } from './client/pages/PublicGalleryPage';
import { PublicHomePage } from './client/pages/PublicHomePage';
import { PublicNewsListPage } from './client/pages/PublicNewsListPage';
import { PublicNotFoundPage } from './client/pages/PublicNotFoundPage';
import { PublicPostDetailPage } from './client/pages/PublicPostDetailPage';
import { PublicPpdbPage } from './client/pages/PublicPpdbPage';
import { PublicProfilePage } from './client/pages/PublicProfilePage';
import { PublicSearchPage } from './client/pages/PublicSearchPage';

function RequireAdminAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Memverifikasi sesi administrator...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <PublicIdentityProvider>
        <AuthProvider>
          <Routes>
            {/* Default locale redirect: Bahasa Indonesia (/id/) */}
            <Route path="/" element={<Navigate to="/id/" replace />} />

            {/* Public Bilingual School Portal — Bahasa Indonesia (/id/) */}
            <Route path="/id" element={<PublicHomePage locale="id" />} />
            <Route path="/id/" element={<PublicHomePage locale="id" />} />
            <Route path="/id/profil" element={<PublicProfilePage locale="id" />} />
            <Route path="/id/akademik" element={<PublicAcademicPage locale="id" />} />
            <Route path="/id/berita" element={<PublicNewsListPage locale="id" />} />
            <Route path="/id/berita/:slug" element={<PublicPostDetailPage locale="id" />} />
            <Route path="/id/agenda" element={<PublicEventsPage locale="id" />} />
            <Route path="/id/galeri" element={<PublicGalleryPage locale="id" />} />
            <Route path="/id/unduhan" element={<PublicDownloadsPage locale="id" />} />
            <Route path="/id/pengaduan" element={<PublicComplaintsPage locale="id" />} />
            <Route path="/id/ppdb" element={<PublicPpdbPage locale="id" />} />
            <Route path="/id/kontak" element={<PublicContactPage locale="id" />} />
            <Route path="/id/pencarian" element={<PublicSearchPage locale="id" />} />
            <Route path="/id/p/:slug" element={<PublicDynamicPage locale="id" />} />
            <Route path="/id/*" element={<PublicNotFoundPage locale="id" />} />

            {/* Public Bilingual School Portal — English (/en/) */}
            <Route path="/en" element={<PublicHomePage locale="en" />} />
            <Route path="/en/" element={<PublicHomePage locale="en" />} />
            <Route path="/en/profil" element={<PublicProfilePage locale="en" />} />
            <Route path="/en/akademik" element={<PublicAcademicPage locale="en" />} />
            <Route path="/en/berita" element={<PublicNewsListPage locale="en" />} />
            <Route path="/en/berita/:slug" element={<PublicPostDetailPage locale="en" />} />
            <Route path="/en/agenda" element={<PublicEventsPage locale="en" />} />
            <Route path="/en/galeri" element={<PublicGalleryPage locale="en" />} />
            <Route path="/en/unduhan" element={<PublicDownloadsPage locale="en" />} />
            <Route path="/en/pengaduan" element={<PublicComplaintsPage locale="en" />} />
            <Route path="/en/ppdb" element={<PublicPpdbPage locale="en" />} />
            <Route path="/en/kontak" element={<PublicContactPage locale="en" />} />
            <Route path="/en/pencarian" element={<PublicSearchPage locale="en" />} />
            <Route path="/en/p/:slug" element={<PublicDynamicPage locale="en" />} />
            <Route path="/en/*" element={<PublicNotFoundPage locale="en" />} />

            {/* Administration CMS Login & First-Run Setup */}
            <Route path="/admin/login" element={<AdminLoginPage />} />

            {/* Protected Administration CMS */}
            <Route
              path="/admin"
              element={
                <RequireAdminAuth>
                  <AdminLayout />
                </RequireAdminAuth>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="identity" element={<AdminIdentityPage />} />
              <Route path="hero-slides" element={<AdminHeroSlidesPage />} />
              <Route path="builder" element={<AdminVisualBuilderPage />} />
              <Route path="builder/:pageId" element={<AdminVisualBuilderPage />} />
              <Route path="pages" element={<AdminPagesPage />} />
              <Route path="menus" element={<AdminMenusPage />} />
              <Route path="external-apps" element={<AdminExternalAppsPage />} />
              <Route path="posts" element={<AdminPostsPage />} />
              <Route path="events" element={<AdminEventsPage />} />
              <Route path="gallery" element={<AdminGalleryPage />} />
              <Route path="downloads" element={<AdminDownloadsPage />} />
              <Route path="multimedia/videos" element={<AdminMultimediaPage mode="videos" />} />
              <Route path="multimedia/social" element={<AdminMultimediaPage mode="social" />} />
              <Route path="multimedia/mine" element={<AdminMultimediaPage mode="mine" />} />
              <Route path="multimedia/pending" element={<AdminMultimediaPage mode="pending" />} />
              <Route path="principal-welcome" element={<AdminPrincipalWelcomePage />} />
              <Route path="school-profile" element={<AdminSchoolProfilePage />} />
              <Route path="gtk-programs" element={<AdminGtkProgramsPage />} />
              <Route path="gtk" element={<AdminGtkPage mode="profiles" />} />
              <Route path="gtk/categories" element={<AdminGtkPage mode="categories" />} />
              <Route path="gtk/pending" element={<AdminGtkPage mode="pending" />} />
              <Route path="alumni" element={<AdminAlumniPage mode="all" />} />
              <Route path="alumni/pending" element={<AdminAlumniPage mode="pending" />} />
              <Route path="alumni/published" element={<AdminAlumniPage mode="published" />} />
              <Route path="ppdb" element={<AdminPpdbPage />} />
              <Route path="complaints" element={<AdminComplaintsPage />} />
              <Route path="media" element={<AdminMediaPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="roles" element={<AdminRolesPage />} />
              <Route path="audit-logs" element={<AdminAuditLogsPage />} />
              <Route path="sessions" element={<AdminSessionsPage />} />
              <Route path="backup" element={<AdminSystemBackupPage />} />
              <Route path="account" element={<AdminAccountSecurityPage />} />
              <Route path="about" element={<AdminAboutPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/id/" replace />} />
          </Routes>
        </AuthProvider>
      </PublicIdentityProvider>
    </BrowserRouter>
  );
}
