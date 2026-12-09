import type { NextFunction, Request, Response } from 'express';
import type { DbClient } from '../db/client';
import { hasPermission } from '../security/rbac';
import { timingSafeStringEqual } from '../security/token';
import { writeAuditLog } from '../services/auditService';
import {
  authenticateSessionToken,
  type RequestMeta,
  type SessionContext,
} from '../services/authService';

export const SESSION_COOKIE_NAME = 'zenpro_sid';

export interface AuthenticatedRequest extends Request {
  auth?: SessionContext;
}

export function extractRequestMeta(req: Request): RequestMeta {
  // Use req.ip resolved by Express according to app.set('trust proxy', config.trustProxy)
  // so untrusted clients cannot spoof X-Forwarded-For to bypass IP rate limits or forge audit logs.
  const rawIp = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const userAgent =
    typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
  return { ipAddress: rawIp, userAgent };
}

function isSecureRequest(req: Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  ttlHours: number
): void {
  const maxAgeSec = Math.max(60, ttlHours * 3600);
  const secure = isSecureRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];

  if (secure) {
    // Required for HTTPS iframe previews and modern cross-site cookie partitioning
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function requireAuth(db: DbClient) {
  return async function authMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const cookieToken =
        typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
          ? req.cookies[SESSION_COOKIE_NAME]
          : '';
      const authHeader = req.headers.authorization;
      const bearerToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : '';

      const rawToken = cookieToken || bearerToken;
      const authMode: 'cookie' | 'bearer' = cookieToken ? 'cookie' : 'bearer';

      if (!rawToken) {
        res.status(401).json({
          error: {
            code: 'UNAUTHENTICATED',
            message: 'Authentication required.',
          },
        });
        return;
      }

      const session = await authenticateSessionToken(db, rawToken, authMode);
      if (!session) {
        res.status(401).json({
          error: {
            code: 'SESSION_INVALID',
            message: 'Session is invalid or has expired.',
          },
        });
        return;
      }

      req.auth = session;
      next();
    } catch (error) {
      console.error('[ZENPRO AUTH] Session check error:', error);
      res.status(500).json({
        error: {
          code: 'AUTH_ERROR',
          message: 'Unable to verify authentication session.',
        },
      });
    }
  };
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireCsrf(db: DbClient) {
  return async function csrfMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!MUTATION_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    if (!req.auth) {
      res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' },
      });
      return;
    }

    // Verify Origin matches Host / X-Forwarded-Host when browser sends Origin
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      try {
        const originHost = new URL(originHeader).host;
        const expectedHost =
          (typeof req.headers['x-forwarded-host'] === 'string'
            ? req.headers['x-forwarded-host'].split(',')[0].trim()
            : null) || req.headers.host;

        if (expectedHost && originHost !== expectedHost) {
          await writeAuditLog(db, {
            actorUserId: req.auth.user.id,
            actorEmail: req.auth.user.email,
            action: 'security.csrf.origin_mismatch',
            entityType: 'request',
            entityId: req.path,
            status: 'DENIED',
            ...extractRequestMeta(req),
            metadata: { originHost, expectedHost },
          });
          res.status(403).json({
            error: { code: 'CSRF_ORIGIN_MISMATCH', message: 'Request origin is not permitted.' },
          });
          return;
        }
      } catch {
        res.status(403).json({
          error: { code: 'CSRF_INVALID_ORIGIN', message: 'Invalid Origin header.' },
        });
        return;
      }
    }

    // Enforce synchronizer CSRF token for cookie-authenticated mutations
    if (req.auth.authMode === 'cookie') {
      const provided =
        typeof req.headers['x-csrf-token'] === 'string'
          ? req.headers['x-csrf-token'].trim()
          : '';
      if (!provided || !timingSafeStringEqual(provided, req.auth.csrfToken)) {
        await writeAuditLog(db, {
          actorUserId: req.auth.user.id,
          actorEmail: req.auth.user.email,
          action: 'security.csrf.token_invalid',
          entityType: 'request',
          entityId: req.path,
          status: 'DENIED',
          ...extractRequestMeta(req),
        });
        res.status(403).json({
          error: {
            code: 'CSRF_TOKEN_INVALID',
            message: 'Missing or invalid CSRF protection token.',
          },
        });
        return;
      }
    }

    next();
  };
}

export function requirePermission(db: DbClient, permissionCode: string) {
  return async function permissionMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!req.auth) {
      res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' },
      });
      return;
    }

    if (!hasPermission(req.auth.user.permissions, permissionCode)) {
      await writeAuditLog(db, {
        actorUserId: req.auth.user.id,
        actorEmail: req.auth.user.email,
        action: 'authz.permission_denied',
        entityType: 'permission',
        entityId: permissionCode,
        status: 'DENIED',
        ...extractRequestMeta(req),
        metadata: {
          method: req.method,
          path: req.originalUrl,
          actorRoles: req.auth.user.roles,
        },
      });
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `You do not have permission (${permissionCode}) to perform this action.`,
        },
      });
      return;
    }

    next();
  };
}
