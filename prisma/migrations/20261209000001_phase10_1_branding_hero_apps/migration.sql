-- ============================================================================
-- ZENPRO WEBSITE SEKOLAH PROFESSIONAL
-- Migration: 20261209000001_phase10_1_branding_hero_apps
-- Purpose: Additive non-destructive upgrade for dynamic school branding,
--          auto-generated & custom favicons, hero carousel slides,
--          and external application links.
-- ============================================================================

-- 1. Extend school_settings with commercial school customization & branding columns
ALTER TABLE school_settings
  ADD COLUMN IF NOT EXISTS short_name VARCHAR(80),
  ADD COLUMN IF NOT EXISTS school_status VARCHAR(24) NOT NULL DEFAULT 'SWASTA',
  ADD COLUMN IF NOT EXISTS rt_rw VARCHAR(32),
  ADD COLUMN IF NOT EXISTS village VARCHAR(120),
  ADD COLUMN IF NOT EXISTS established_year INTEGER,
  ADD COLUMN IF NOT EXISTS principal_name VARCHAR(180),
  ADD COLUMN IF NOT EXISTS foundation_name VARCHAR(200),
  ADD COLUMN IF NOT EXISTS whatsapp_primary VARCHAR(32),
  ADD COLUMN IF NOT EXISTS auto_favicon_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_favicon_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS use_custom_favicon BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS setup_completed BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Extend website_settings with customizable footer note & school copyright
ALTER TABLE website_settings
  ADD COLUMN IF NOT EXISTS footer_note_id TEXT,
  ADD COLUMN IF NOT EXISTS footer_note_en TEXT,
  ADD COLUMN IF NOT EXISTS school_copyright VARCHAR(255);

-- 3. Hero Carousel / Sliding Banner Slides
CREATE TABLE IF NOT EXISTS hero_slides (
  id UUID PRIMARY KEY,
  media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  title_id VARCHAR(200) NOT NULL,
  title_en VARCHAR(200) NOT NULL DEFAULT '',
  description_id TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  cta_label_id VARCHAR(120),
  cta_label_en VARCHAR(120),
  cta_url VARCHAR(512),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hero_slides_active_order ON hero_slides (is_active, sort_order ASC);

-- 4. External Application Links (Portal Siswa, E-Learning, CBT, E-Rapor, LMS, dll.)
CREATE TABLE IF NOT EXISTS external_apps (
  id UUID PRIMARY KEY,
  name_id VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL DEFAULT '',
  description_id TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  app_url VARCHAR(512) NOT NULL,
  icon_key VARCHAR(48) NOT NULL DEFAULT 'globe',
  button_color VARCHAR(32) NOT NULL DEFAULT '#1D4ED8',
  placement VARCHAR(32) NOT NULL DEFAULT 'HOMEPAGE',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  open_in_new_tab BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_external_apps_active_placement_order
  ON external_apps (is_active, placement, sort_order ASC);
