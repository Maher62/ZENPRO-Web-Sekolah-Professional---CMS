import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env';
import type { DbClient } from '../db/client';
import {
  clearSessionCookie,
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  AuthServiceError,
  bootstrapSuperAdmin,
  changeOwnPassword,
  getBootstrapStatus,
  loginWithPassword,
  revokeOtherUserSessions,
  revokeSessionById,
} from '../services/authService';

const initialSchoolSchema = z
  .object({
    schoolName: z.string().trim().min(3).max(200).optional(),
    npsn: z.string().trim().regex(/^[0-9A-Za-z-]{6,20}$/).optional(),
    educationLevel: z.string().trim().min(2).max(32).optional(),
    schoolStatus: z.enum(['NEGERI', 'SWASTA']).optional(),
    city: z.string().trim().min(2).max(120).optional(),
    province: z.string().trim().min(2).max(120).optional(),
    principalName: z.string().trim().max(180).optional(),
    email: z.union([z.string().trim().email().max(255), z.literal('')]).optional(),
    phone: z.string().trim().max(64).optional(),
    taglineId: z.string().trim().max(255).optional(),
    primaryColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    accentColor: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  })
  .optional();

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(3, 'Full name must be at least 3 characters.').max(180),
  email: z.string().trim().email('Please provide a valid email address.').max(255),
  password: z.string().min(10, 'Password must be at least 10 characters.').max(128),
  initialSchool: initialSchoolSchema,
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(255),
  password: z.string().min(1, 'Password is required.').max(128),
});

export function createAuthRouter(db: DbClient, config: AppConfig): Router {
  const router = Router();
  const authRateLimit = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: config.nodeEnv === 'test' ? 100 : 25,
    keyPrefix: 'auth',
  });

  router.get('/bootstrap-status', async (_req, res) => {
    try {
      const status = await getBootstrapStatus(db, config);
      res.json(status);
    } catch (error) {
      console.error('[ZENPRO AUTH] Bootstrap status error:', error);
      res.status(500).json({
        error: { code: 'BOOTSTRAP_STATUS_ERROR', message: 'Unable to check initialization status.' },
      });
    }
  });

  router.post('/bootstrap', authRateLimit, async (req, res) => {
    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid input.',
          issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
      return;
    }

    try {
      const result = await bootstrapSuperAdmin(db, config, parsed.data, extractRequestMeta(req));
      setSessionCookie(req, res, result.rawSessionToken, config.sessionTtlHours);
      res.status(201).json({
        user: result.user,
        csrfToken: result.csrfToken,
        session: {
          id: result.sessionId,
          expiresAt: result.expiresAt,
        },
      });
    } catch (error) {
      if (error instanceof AuthServiceError) {
        res.status(error.statusCode).json({
          error: { code: error.code, message: error.message, ...(error.details || {}) },
        });
        return;
      }
      console.error('[ZENPRO AUTH] Bootstrap failed:', error);
      res.status(500).json({
        error: { code: 'BOOTSTRAP_ERROR', message: 'Unable to complete administrator initialization.' },
      });
    }
  });

  router.post('/login', authRateLimit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid email or password format.',
        },
      });
      return;
    }

    try {
      const result = await loginWithPassword(db, config, parsed.data, extractRequestMeta(req));
      setSessionCookie(req, res, result.rawSessionToken, config.sessionTtlHours);
      res.json({
        user: result.user,
        csrfToken: result.csrfToken,
        session: {
          id: result.sessionId,
          expiresAt: result.expiresAt,
        },
      });
    } catch (error) {
      if (error instanceof AuthServiceError) {
        if (error.statusCode === 429 && typeof error.details?.retryAfterSeconds === 'number') {
          res.setHeader('Retry-After', String(error.details.retryAfterSeconds));
        }
        res.status(error.statusCode).json({
          error: { code: error.code, message: error.message, ...(error.details || {}) },
        });
        return;
      }
      console.error('[ZENPRO AUTH] Login failed:', error);
      res.status(500).json({
        error: { code: 'LOGIN_ERROR', message: 'Authentication request failed.' },
      });
    }
  });

  router.get('/session', async (req, res) => {
    try {
      const cookieToken =
        typeof req.cookies?.zenpro_sid === 'string' ? req.cookies.zenpro_sid : '';
      if (!cookieToken) {
        res.json({ authenticated: false, user: null });
        return;
      }
      const { authenticateSessionToken } = await import('../services/authService');
      const session = await authenticateSessionToken(db, cookieToken, 'cookie');
      if (!session) {
        res.json({ authenticated: false, user: null });
        return;
      }
      res.json({
        authenticated: true,
        user: session.user,
        csrfToken: session.csrfToken,
        session: {
          id: session.sessionId,
          expiresAt: session.expiresAt,
          lastActiveAt: session.lastActiveAt,
        },
      });
    } catch {
      res.json({ authenticated: false, user: null });
    }
  });

  router.get('/me', requireAuth(db), (req: AuthenticatedRequest, res) => {
    const auth = req.auth!;
    res.json({
      user: auth.user,
      csrfToken: auth.csrfToken,
      session: {
        id: auth.sessionId,
        expiresAt: auth.expiresAt,
        lastActiveAt: auth.lastActiveAt,
      },
    });
  });

  router.post(
    '/logout',
    requireAuth(db),
    requireCsrf(db),
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.auth!;
        await revokeSessionById(
          db,
          auth.sessionId,
          { id: auth.user.id, email: auth.user.email },
          'auth.logout',
          extractRequestMeta(req)
        );
        clearSessionCookie(req, res);
        res.json({ ok: true });
      } catch (error) {
        console.error('[ZENPRO AUTH] Logout failed:', error);
        res.status(500).json({
          error: { code: 'LOGOUT_ERROR', message: 'Unable to terminate session.' },
        });
      }
    }
  );

  const changePasswordSchema = z.object({
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi.').max(128),
    newPassword: z.string().min(10, 'Kata sandi baru minimal 10 karakter.').max(128),
    revokeOtherSessions: z.boolean().optional(),
  });

  router.post(
    '/change-password',
    requireAuth(db),
    requireCsrf(db),
    async (req: AuthenticatedRequest, res) => {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: parsed.error.issues[0]?.message || 'Input perubahan kata sandi tidak valid.',
          },
        });
        return;
      }

      try {
        const auth = req.auth!;
        const result = await changeOwnPassword(
          db,
          config,
          { id: auth.user.id, email: auth.user.email, currentSessionId: auth.sessionId },
          parsed.data,
          extractRequestMeta(req)
        );
        res.json({ ok: true, revokedOtherSessions: result.revokedOtherSessions });
      } catch (error) {
        if (error instanceof AuthServiceError) {
          res.status(error.statusCode).json({
            error: { code: error.code, message: error.message, ...(error.details || {}) },
          });
          return;
        }
        console.error('[ZENPRO AUTH] Password change failed:', error);
        res.status(500).json({
          error: { code: 'PASSWORD_CHANGE_ERROR', message: 'Gagal memperbarui kata sandi.' },
        });
      }
    }
  );

  router.post(
    '/logout-other-sessions',
    requireAuth(db),
    requireCsrf(db),
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.auth!;
        const result = await revokeOtherUserSessions(
          db,
          { id: auth.user.id, email: auth.user.email, currentSessionId: auth.sessionId },
          extractRequestMeta(req)
        );
        res.json({ ok: true, revokedCount: result.revokedCount });
      } catch (error) {
        console.error('[ZENPRO AUTH] Revoke other sessions failed:', error);
        res.status(500).json({
          error: { code: 'REVOKE_OTHER_SESSIONS_ERROR', message: 'Gagal mengakhiri sesi perangkat lain.' },
        });
      }
    }
  );

  return router;
}
