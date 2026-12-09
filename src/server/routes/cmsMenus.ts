import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { NavItemNode, NavMenuDetail } from '../../shared/cmsTypes';
import type { DbClient } from '../db/client';
import {
  extractRequestMeta,
  requireAuth,
  requireCsrf,
  requirePermission,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { writeAuditLog } from '../services/auditService';
import { isStrictHttpsUrl } from './heroAndApps';

function isSafeNavPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 255) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !/[<>"'\s]/.test(trimmed);
  }
  return isStrictHttpsUrl(trimmed);
}

const NAV_URL_MESSAGE =
  'URL menu harus berupa rute internal (/...) atau tautan eksternal HTTPS yang valid (https://...).';

const navItemSchema = z.object({
  parentId: z.string().uuid().nullable().optional(),
  slugPath: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine(isSafeNavPath, { message: NAV_URL_MESSAGE }),
  targetBlank: z.boolean().default(false),
  isVisible: z.boolean().default(true),
  labelId: z.string().trim().min(1).max(120),
  labelEn: z.string().trim().max(120).default(''),
});

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1).max(100),
});

export function createAdminMenusRouter(db: DbClient): Router {
  const router = Router();
  router.use(requireAuth(db));
  router.use(requireCsrf(db));

  router.get('/', requirePermission(db, 'dashboard.view'), async (_req, res) => {
    try {
      const menusRes = await db.query<{ id: string; code: string; location: string }>(
        'SELECT id, code, location FROM navigation_menus ORDER BY location ASC, code ASC'
      );
      const itemsRes = await db.query<{
        id: string;
        menu_id: string;
        parent_id: string | null;
        slug_path: string;
        target_blank: boolean;
        sort_order: number;
        is_visible: boolean;
        label_id: string | null;
        label_en: string | null;
      }>(
        `SELECT i.id, i.menu_id, i.parent_id, i.slug_path, i.target_blank, i.sort_order, i.is_visible,
                ti.label AS label_id, te.label AS label_en
         FROM navigation_items i
         LEFT JOIN navigation_item_translations ti ON ti.navigation_item_id = i.id AND ti.locale = 'id'
         LEFT JOIN navigation_item_translations te ON te.navigation_item_id = i.id AND te.locale = 'en'
         ORDER BY i.sort_order ASC, i.created_at ASC`
      );

      const byMenu = new Map<string, NavItemNode[]>();
      for (const row of itemsRes.rows) {
        const list = byMenu.get(row.menu_id) || [];
        list.push({
          id: row.id,
          menuId: row.menu_id,
          parentId: row.parent_id,
          slugPath: row.slug_path,
          targetBlank: row.target_blank,
          sortOrder: row.sort_order,
          isVisible: row.is_visible,
          labelId: row.label_id || row.slug_path,
          labelEn: row.label_en || '',
        });
        byMenu.set(row.menu_id, list);
      }

      const menus: NavMenuDetail[] = menusRes.rows.map((m) => ({
        id: m.id,
        code: m.code,
        location: m.location,
        items: byMenu.get(m.id) || [],
      }));

      res.json({ items: menus });
    } catch (error) {
      console.error('[ZENPRO MENUS] List error:', error);
      res.status(500).json({ error: { code: 'MENUS_LIST_ERROR', message: 'Failed to load navigation menus.' } });
    }
  });

  router.post('/:menuId/items', requirePermission(db, 'menus.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = navItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid navigation item.' },
      });
      return;
    }

    try {
      const menuId = String(req.params.menuId);
      const menuExists = await db.query<{ id: string }>('SELECT id FROM navigation_menus WHERE id = $1', [menuId]);
      if (menuExists.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Navigation menu not found.' } });
        return;
      }

      const parentId = parsed.data.parentId ?? null;
      if (parentId) {
        const parentRes = await db.query<{ id: string; menu_id: string; parent_id: string | null }>(
          'SELECT id, menu_id, parent_id FROM navigation_items WHERE id = $1',
          [parentId]
        );
        if (parentRes.rows.length === 0 || parentRes.rows[0].menu_id !== menuId) {
          res.status(400).json({
            error: { code: 'INVALID_PARENT', message: 'Menu induk tidak ditemukan pada lokasi menu ini.' },
          });
          return;
        }
        if (parentRes.rows[0].parent_id !== null) {
          res.status(400).json({
            error: { code: 'MAX_DEPTH_EXCEEDED', message: 'Submenu maksimal 1 tingkat (tidak boleh bertingkat di dalam submenu).' },
          });
          return;
        }
      }

      const id = crypto.randomUUID();
      await db.transaction(async (tx) => {
        const maxOrder = await tx.query<{ max_order: number | null }>(
          'SELECT MAX(sort_order) AS max_order FROM navigation_items WHERE menu_id = $1',
          [menuId]
        );
        const sortOrder = (maxOrder.rows[0]?.max_order ?? -1) + 1;

        await tx.query(
          `INSERT INTO navigation_items (id, menu_id, parent_id, slug_path, target_blank, sort_order, is_visible)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            id,
            menuId,
            parentId,
            parsed.data.slugPath,
            parsed.data.targetBlank,
            sortOrder,
            parsed.data.isVisible,
          ]
        );
        await tx.query(
          `INSERT INTO navigation_item_translations (id, navigation_item_id, locale, label)
           VALUES ($1, $2, 'id', $3)`,
          [crypto.randomUUID(), id, parsed.data.labelId]
        );
        await tx.query(
          `INSERT INTO navigation_item_translations (id, navigation_item_id, locale, label)
           VALUES ($1, $2, 'en', $3)`,
          [crypto.randomUUID(), id, parsed.data.labelEn]
        );
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'menus.item.create',
          entityType: 'navigation_item',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { slugPath: parsed.data.slugPath, labelId: parsed.data.labelId },
        });
      });

      res.status(201).json({ id });
    } catch (error) {
      console.error('[ZENPRO MENUS] Create item error:', error);
      res.status(500).json({ error: { code: 'MENU_ITEM_CREATE_ERROR', message: 'Failed to add menu item.' } });
    }
  });

  router.patch('/items/:id', requirePermission(db, 'menus.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = navItemSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid navigation update.' },
      });
      return;
    }

    try {
      const id = String(req.params.id);
      const existing = await db.query<{
        menu_id: string;
        parent_id: string | null;
        slug_path: string;
        target_blank: boolean;
        is_visible: boolean;
      }>('SELECT menu_id, parent_id, slug_path, target_blank, is_visible FROM navigation_items WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Navigation item not found.' } });
        return;
      }
      const cur = existing.rows[0];
      const nextParentId =
        parsed.data.parentId !== undefined ? parsed.data.parentId : cur.parent_id;

      if (nextParentId !== null) {
        if (nextParentId === id) {
          res.status(400).json({
            error: { code: 'CIRCULAR_PARENT', message: 'Menu tidak dapat menjadi induk bagi dirinya sendiri.' },
          });
          return;
        }
        const parentRes = await db.query<{ id: string; menu_id: string; parent_id: string | null }>(
          'SELECT id, menu_id, parent_id FROM navigation_items WHERE id = $1',
          [nextParentId]
        );
        if (parentRes.rows.length === 0 || parentRes.rows[0].menu_id !== cur.menu_id) {
          res.status(400).json({
            error: { code: 'INVALID_PARENT', message: 'Menu induk tidak valid untuk lokasi menu ini.' },
          });
          return;
        }
        if (parentRes.rows[0].parent_id !== null) {
          res.status(400).json({
            error: { code: 'MAX_DEPTH_EXCEEDED', message: 'Submenu maksimal 1 tingkat.' },
          });
          return;
        }
        const childCount = await db.query<{ count: string }>(
          'SELECT COUNT(*)::text AS count FROM navigation_items WHERE parent_id = $1',
          [id]
        );
        if (Number.parseInt(childCount.rows[0]?.count || '0', 10) > 0) {
          res.status(400).json({
            error: {
              code: 'HAS_CHILDREN',
              message: 'Menu yang masih memiliki submenu tidak dapat diubah menjadi submenu.',
            },
          });
          return;
        }
      }

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE navigation_items
           SET parent_id = $1, slug_path = $2, target_blank = $3, is_visible = $4, updated_at = NOW()
           WHERE id = $5`,
          [
            nextParentId,
            parsed.data.slugPath ?? cur.slug_path,
            parsed.data.targetBlank ?? cur.target_blank,
            parsed.data.isVisible ?? cur.is_visible,
            id,
          ]
        );
        if (parsed.data.labelId !== undefined) {
          await tx.query(
            `INSERT INTO navigation_item_translations (id, navigation_item_id, locale, label)
             VALUES ($1, $2, 'id', $3)
             ON CONFLICT (navigation_item_id, locale) DO UPDATE SET label = EXCLUDED.label`,
            [crypto.randomUUID(), id, parsed.data.labelId]
          );
        }
        if (parsed.data.labelEn !== undefined) {
          await tx.query(
            `INSERT INTO navigation_item_translations (id, navigation_item_id, locale, label)
             VALUES ($1, $2, 'en', $3)
             ON CONFLICT (navigation_item_id, locale) DO UPDATE SET label = EXCLUDED.label`,
            [crypto.randomUUID(), id, parsed.data.labelEn]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'menus.item.update',
          entityType: 'navigation_item',
          entityId: id,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
        });
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO MENUS] Update item error:', error);
      res.status(500).json({ error: { code: 'MENU_ITEM_UPDATE_ERROR', message: 'Failed to update menu item.' } });
    }
  });

  router.delete('/items/:id', requirePermission(db, 'menus.manage'), async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id);
      const del = await db.query('DELETE FROM navigation_items WHERE id = $1', [id]);
      if (del.rowCount === 0) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Navigation item not found.' } });
        return;
      }
      await writeAuditLog(db, {
        actorUserId: req.auth!.user.id,
        actorEmail: req.auth!.user.email,
        action: 'menus.item.delete',
        entityType: 'navigation_item',
        entityId: id,
        status: 'SUCCESS',
        ...extractRequestMeta(req),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO MENUS] Delete item error:', error);
      res.status(500).json({ error: { code: 'MENU_ITEM_DELETE_ERROR', message: 'Failed to delete menu item.' } });
    }
  });

  router.post('/:menuId/reorder', requirePermission(db, 'menus.manage'), async (req: AuthenticatedRequest, res) => {
    const parsed = reorderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid reorder list.' } });
      return;
    }

    try {
      const menuId = String(req.params.menuId);
      await db.transaction(async (tx) => {
        for (let i = 0; i < parsed.data.orderedIds.length; i++) {
          await tx.query(
            'UPDATE navigation_items SET sort_order = $1, updated_at = NOW() WHERE id = $2 AND menu_id = $3',
            [i, parsed.data.orderedIds[i], menuId]
          );
        }
        await writeAuditLog(tx, {
          actorUserId: req.auth!.user.id,
          actorEmail: req.auth!.user.email,
          action: 'menus.reorder',
          entityType: 'navigation_menu',
          entityId: menuId,
          status: 'SUCCESS',
          ...extractRequestMeta(req),
          metadata: { count: parsed.data.orderedIds.length },
        });
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('[ZENPRO MENUS] Reorder error:', error);
      res.status(500).json({ error: { code: 'MENU_REORDER_ERROR', message: 'Failed to reorder navigation items.' } });
    }
  });

  return router;
}
