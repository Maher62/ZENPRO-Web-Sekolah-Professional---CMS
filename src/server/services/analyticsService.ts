import type { VisitorAnalyticsSummary } from '../../shared/phase6Types';
import type { DbClient } from '../db/client';

const ALLOWED_PUBLIC_PATH_REGEX = /^\/(id|en)(\/[a-z0-9/_-]*)?$/i;

export function normalizePublicAnalyticsPath(rawPath: string): { locale: 'id' | 'en'; path: string } | null {
  const cleaned = String(rawPath || '').split('?')[0].split('#')[0].trim();
  if (!cleaned || cleaned.length > 180 || !ALLOWED_PUBLIC_PATH_REGEX.test(cleaned)) {
    return null;
  }
  const lower = cleaned.toLowerCase();
  if (lower.startsWith('/admin') || lower.startsWith('/api')) {
    return null;
  }
  const locale: 'id' | 'en' = lower.startsWith('/en') ? 'en' : 'id';
  const stripped = lower.replace(/^\/(id|en)/, '') || '/';
  const canonical = stripped === '/' ? '/' : stripped.replace(/\/+$/, '');
  return { locale, path: canonical };
}

export async function recordPublicPageView(
  db: DbClient,
  rawPath: string
): Promise<{ recorded: boolean; path?: string; locale?: 'id' | 'en' }> {
  const normalized = normalizePublicAnalyticsPath(rawPath);
  if (!normalized) {
    return { recorded: false };
  }

  const today = new Date().toISOString().slice(0, 10);
  await db.query(
    `INSERT INTO daily_page_views (view_date, locale, path, views, updated_at)
     VALUES ($1::date, $2, $3, 1, NOW())
     ON CONFLICT (view_date, locale, path)
     DO UPDATE SET views = daily_page_views.views + 1, updated_at = NOW()`,
    [today, normalized.locale, normalized.path]
  );

  return { recorded: true, path: normalized.path, locale: normalized.locale };
}

export async function getVisitorAnalyticsSummary(db: DbClient): Promise<VisitorAnalyticsSummary> {
  const today = new Date().toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [totalsRes, topPathsRes, dailyRes] = await Promise.all([
    db.query<{
      total_views: string | null;
      today_views: string | null;
      last7_views: string | null;
      id_views: string | null;
      en_views: string | null;
    }>(
      `SELECT
         COALESCE(SUM(views), 0)::text AS total_views,
         COALESCE(SUM(CASE WHEN view_date = $1::date THEN views ELSE 0 END), 0)::text AS today_views,
         COALESCE(SUM(CASE WHEN view_date >= $2::date THEN views ELSE 0 END), 0)::text AS last7_views,
         COALESCE(SUM(CASE WHEN locale = 'id' THEN views ELSE 0 END), 0)::text AS id_views,
         COALESCE(SUM(CASE WHEN locale = 'en' THEN views ELSE 0 END), 0)::text AS en_views
       FROM daily_page_views`,
      [today, sevenDaysAgo]
    ),
    db.query<{ path: string; views: string }>(
      `SELECT path, SUM(views)::text AS views
       FROM daily_page_views
       GROUP BY path
       ORDER BY SUM(views) DESC, path ASC
       LIMIT 6`
    ),
    db.query<{ view_date: Date | string; views: string }>(
      `SELECT view_date, SUM(views)::text AS views
       FROM daily_page_views
       WHERE view_date >= $1::date
       GROUP BY view_date
       ORDER BY view_date ASC`,
      [sevenDaysAgo]
    ),
  ]);

  const row = totalsRes.rows[0];
  return {
    todayViews: Number.parseInt(row?.today_views || '0', 10),
    last7DaysViews: Number.parseInt(row?.last7_views || '0', 10),
    totalViews: Number.parseInt(row?.total_views || '0', 10),
    idViews: Number.parseInt(row?.id_views || '0', 10),
    enViews: Number.parseInt(row?.en_views || '0', 10),
    topPaths: topPathsRes.rows.map((r) => ({
      path: r.path,
      views: Number.parseInt(r.views || '0', 10),
    })),
    dailySeries: dailyRes.rows.map((r) => ({
      date:
        r.view_date instanceof Date
          ? r.view_date.toISOString().slice(0, 10)
          : String(r.view_date).slice(0, 10),
      views: Number.parseInt(r.views || '0', 10),
    })),
  };
}
