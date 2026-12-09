import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { AppConfig } from './config/env';
import type { DbClient } from './db/client';
import { createSecurityHeadersMiddleware } from './middleware/securityHeaders';
import { createAdminRouter } from './routes/admin';
import { createAdminBrandingRouter } from './routes/adminBranding';
import { createAdminChannelsRouter } from './routes/adminChannels';
import { createAuthRouter } from './routes/auth';
import { createAdminPagesRouter } from './routes/cmsBuilder';
import { createAdminMenusRouter } from './routes/cmsMenus';
import { createAdminPostsRouter } from './routes/cmsPosts';
import { createAdminSchoolRouter } from './routes/cmsSchool';
import { createAdminComplaintsRouter, createPublicComplaintsRouter } from './routes/complaints';
import { createHealthRouter } from './routes/health';
import { createAdminExternalAppsRouter, createAdminHeroSlidesRouter } from './routes/heroAndApps';
import { createAdminMediaRouter, createPublicMediaRouter } from './routes/media';
import { createAdminMultimediaRouter, createPublicMultimediaRouter } from './routes/multimedia';
import {
  createAdminAlumniRouter,
  createAdminGtkRouter,
  createAdminPrincipalWelcomeRouter,
  createPublicAlumniRouter,
} from './routes/phase102b';
import {
  createAdminDownloadsRouter,
  createAdminEventsRouter,
  createAdminGalleryRouter,
  createPublicPhase6Router,
} from './routes/phase6Modules';
import { createAdminPpdbRouter, createPublicPpdbRouter } from './routes/ppdb';
import { createPublicRouter } from './routes/public';
import { createAdminSystemRouter, createSeoRouter } from './routes/seoAndSystem';

export function createApiApp(db: DbClient, config: AppConfig): Express {
  const app = express();

  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(createSecurityHeadersMiddleware(config));
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  // Phase 7 Dynamic SEO endpoints (/robots.txt & /sitemap.xml)
  app.use('/', createSeoRouter(db, config));

  app.use('/api/v1/health', createHealthRouter(db));
  app.use('/api/v1/public/ppdb', createPublicPpdbRouter(db, config));
  app.use('/api/v1/public/complaints', createPublicComplaintsRouter(db, config));
  app.use('/api/v1/public/multimedia', createPublicMultimediaRouter(db));
  app.use('/api/v1/public/alumni', createPublicAlumniRouter(db, config));
  app.use('/api/v1/public', createPublicPhase6Router(db, config));
  app.use('/api/v1/public', createPublicRouter(db));
  app.use('/api/v1/media', createPublicMediaRouter(db, config));
  app.use('/api/v1/auth', createAuthRouter(db, config));

  // Admin CMS Routers (Phases 1–10.2B)
  app.use('/api/v1/admin/branding', createAdminBrandingRouter(db, config));
  app.use('/api/v1/admin/hero-slides', createAdminHeroSlidesRouter(db));
  app.use('/api/v1/admin/external-apps', createAdminExternalAppsRouter(db));
  app.use('/api/v1/admin/multimedia', createAdminMultimediaRouter(db));
  app.use('/api/v1/admin/principal-welcome', createAdminPrincipalWelcomeRouter(db));
  app.use('/api/v1/admin/gtk', createAdminGtkRouter(db));
  app.use('/api/v1/admin/alumni', createAdminAlumniRouter(db));
  app.use('/api/v1/admin/media', createAdminMediaRouter(db, config));
  app.use('/api/v1/admin/posts', createAdminPostsRouter(db));
  app.use('/api/v1/admin/school', createAdminSchoolRouter(db));
  app.use('/api/v1/admin/menus', createAdminMenusRouter(db));
  app.use('/api/v1/admin/pages', createAdminPagesRouter(db));
  app.use('/api/v1/admin/channels', createAdminChannelsRouter(db));
  app.use('/api/v1/admin/ppdb', createAdminPpdbRouter(db, config));
  app.use('/api/v1/admin/events', createAdminEventsRouter(db));
  app.use('/api/v1/admin/gallery', createAdminGalleryRouter(db));
  app.use('/api/v1/admin/downloads', createAdminDownloadsRouter(db, config));
  app.use('/api/v1/admin/complaints', createAdminComplaintsRouter(db, config));
  app.use('/api/v1/admin/system', createAdminSystemRouter(db, config));
  app.use('/api/v1/admin', createAdminRouter(db, config));

  // Unmatched API routes return structured JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    });
  });

  return app;
}
