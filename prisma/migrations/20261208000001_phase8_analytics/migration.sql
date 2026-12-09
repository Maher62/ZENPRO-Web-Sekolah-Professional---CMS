-- Phase 8: Privacy-Respecting Daily Public Pageview Analytics (Zero PII / Zero IP Tracking)

CREATE TABLE IF NOT EXISTS daily_page_views (
  view_date DATE NOT NULL,
  locale VARCHAR(8) NOT NULL,
  path VARCHAR(200) NOT NULL,
  views INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (view_date, locale, path)
);

CREATE INDEX IF NOT EXISTS idx_daily_page_views_date ON daily_page_views (view_date DESC);
