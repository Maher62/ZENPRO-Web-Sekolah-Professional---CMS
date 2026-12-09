-- ============================================================================
-- PHASE 10.2A — Multimedia (YouTube Video Manager & Social Media Showcase)
-- Strictly additive & backward-compatible on Phase 1–10.1A databases.
-- ============================================================================

CREATE TABLE IF NOT EXISTS multimedia_videos (
  id UUID PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  youtube_url VARCHAR(512) NOT NULL,
  video_id VARCHAR(32) NOT NULL,
  embed_url VARCHAR(512) NOT NULL,
  thumbnail_url VARCHAR(512),
  category VARCHAR(96) NOT NULL DEFAULT 'Kegiatan Sekolah',
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  rejection_reason TEXT,
  published_at TIMESTAMPTZ,
  display_order INT NOT NULL DEFAULT 0,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  embed_available BOOLEAN NOT NULL DEFAULT TRUE,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_multimedia_videos_public
  ON multimedia_videos (status, is_visible, is_featured, display_order, published_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_multimedia_videos_author
  ON multimedia_videos (author_id, status)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS social_media_posts (
  id UUID PRIMARY KEY,
  platform VARCHAR(32) NOT NULL,
  content_type VARCHAR(32) NOT NULL DEFAULT 'POST',
  original_url VARCHAR(512) NOT NULL,
  embed_url VARCHAR(512),
  title VARCHAR(200) NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  thumbnail_url VARCHAR(512),
  category VARCHAR(96) NOT NULL DEFAULT 'Aktivitas Sekolah',
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  rejection_reason TEXT,
  published_at TIMESTAMPTZ,
  display_order INT NOT NULL DEFAULT 0,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  embed_available BOOLEAN NOT NULL DEFAULT TRUE,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_social_media_posts_public
  ON social_media_posts (status, is_visible, is_featured, display_order, published_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_social_media_posts_author
  ON social_media_posts (author_id, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_social_media_posts_platform
  ON social_media_posts (platform, status)
  WHERE deleted_at IS NULL;
