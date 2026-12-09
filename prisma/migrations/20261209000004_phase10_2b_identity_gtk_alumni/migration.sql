-- ============================================================================
-- PHASE 10.2B — School Identity (Principal Welcome), GTK Collaborative Profiles
-- & Chapters and Memories Alumni
-- Strictly additive & backward-compatible on Phase 1–10.2A databases.
-- ============================================================================

-- 1. Extend school_profiles for Principal Welcome circular portrait & workflow
ALTER TABLE school_profiles
  ADD COLUMN IF NOT EXISTS person_title VARCHAR(160),
  ADD COLUMN IF NOT EXISTS photo_focal_point VARCHAR(24) NOT NULL DEFAULT 'top',
  ADD COLUMN IF NOT EXISTS closing_signature VARCHAR(200),
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS display_order INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- 2. Extend staff_positions to categorize Guru vs Tenaga Kependidikan cleanly
ALTER TABLE staff_positions
  ADD COLUMN IF NOT EXISTS staff_type VARCHAR(32) NOT NULL DEFAULT 'TEACHER',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE staff_positions
SET staff_type = 'STAFF'
WHERE code = 'ADMIN_STAFF' AND staff_type = 'TEACHER';

-- 3. Extend staff_profiles for circular focal point, messages, optional internal IDs,
--    self-profile linking, and safe moderation of profile edits.
--    Existing Phase 2–10.2A rows default to status = 'PUBLISHED', is_active = TRUE.
ALTER TABLE staff_profiles
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS photo_focal_point VARCHAR(24) NOT NULL DEFAULT 'top',
  ADD COLUMN IF NOT EXISTS nip VARCHAR(64),
  ADD COLUMN IF NOT EXISTS nuptk VARCHAR(64),
  ADD COLUMN IF NOT EXISTS subject_area VARCHAR(160),
  ADD COLUMN IF NOT EXISTS message_id TEXT,
  ADD COLUMN IF NOT EXISTS message_en TEXT,
  ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS pending_changes_json JSONB,
  ADD COLUMN IF NOT EXISTS change_status VARCHAR(32) NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS created_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_staff_profiles_public
  ON staff_profiles (status, is_active, is_visible, sort_order)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_staff_profiles_user
  ON staff_profiles (user_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_staff_profiles_change_status
  ON staff_profiles (change_status)
  WHERE deleted_at IS NULL;

-- 4. Chapters & Memories Alumni (Public submission -> Moderation -> Published)
CREATE TABLE IF NOT EXISTS alumni_memories (
  id UUID PRIMARY KEY,
  alumni_name VARCHAR(160) NOT NULL,
  photo_media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  photo_focal_point VARCHAR(24) NOT NULL DEFAULT 'top',
  batch_year INT NOT NULL,
  graduation_year INT,
  category VARCHAR(80) NOT NULL DEFAULT 'Pesan dan Kesan',
  message TEXT NOT NULL,
  source_channel VARCHAR(32) NOT NULL DEFAULT 'PUBLIC_FORM',
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
  moderation_note TEXT,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  display_order INT NOT NULL DEFAULT 0,
  submitter_ip_hash VARCHAR(128),
  reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_alumni_memories_public
  ON alumni_memories (status, is_visible, is_featured, display_order, published_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_alumni_memories_batch
  ON alumni_memories (batch_year)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_alumni_memories_created
  ON alumni_memories (created_at DESC)
  WHERE deleted_at IS NULL;
