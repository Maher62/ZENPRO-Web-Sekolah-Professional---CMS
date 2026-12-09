-- ============================================================================
-- ZENPRO WEBSITE SEKOLAH PROFESSIONAL
-- Migration: 20261208000000_phase1_foundation
-- Target: PostgreSQL 16+ (Ubuntu Server) & Embedded PGlite (Local/AI Studio)
-- ============================================================================

-- 1. IDENTITY, RBAC, SESSIONS & SECURITY AUDIT
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(180) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  locked_until TIMESTAMPTZ,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_users_active_deleted ON users (is_active, deleted_at);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY,
  code VARCHAR(96) NOT NULL UNIQUE,
  module VARCHAR(64) NOT NULL,
  name VARCHAR(140) NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_permissions_module ON permissions (module);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON user_roles (role_id);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, permission_id)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_perm_id ON role_permissions (permission_id);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  csrf_token VARCHAR(128) NOT NULL,
  ip_address VARCHAR(64),
  user_agent VARCHAR(512),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_revoked ON sessions (user_id, revoked_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_email VARCHAR(255),
  action VARCHAR(96) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(128),
  status VARCHAR(32) NOT NULL DEFAULT 'SUCCESS',
  ip_address VARCHAR(64),
  user_agent VARCHAR(512),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id UUID PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  succeeded BOOLEAN NOT NULL DEFAULT FALSE,
  failure_reason VARCHAR(96),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email_created ON login_attempts (email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_created ON login_attempts (ip_address, created_at DESC);

-- 2. WEBSITE CONFIGURATION, NAVIGATION, VISUAL BUILDER & MEDIA
CREATE TABLE IF NOT EXISTS school_settings (
  id UUID PRIMARY KEY,
  school_name VARCHAR(200) NOT NULL,
  npsn VARCHAR(32) NOT NULL UNIQUE,
  education_level VARCHAR(32) NOT NULL DEFAULT 'SMK',
  accreditation VARCHAR(64),
  street_address TEXT,
  district VARCHAR(120),
  city VARCHAR(120) NOT NULL,
  province VARCHAR(120) NOT NULL,
  country VARCHAR(120) NOT NULL DEFAULT 'Indonesia',
  postal_code VARCHAR(20),
  phone VARCHAR(64),
  email VARCHAR(255),
  website_url VARCHAR(255),
  map_latitude NUMERIC(10, 7),
  map_longitude NUMERIC(10, 7),
  logo_asset_id UUID,
  favicon_asset_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS website_settings (
  id UUID PRIMARY KEY,
  default_locale VARCHAR(10) NOT NULL DEFAULT 'id',
  supported_locales JSONB NOT NULL DEFAULT '["id","en"]'::jsonb,
  primary_color VARCHAR(32) NOT NULL DEFAULT '#0B1F3A',
  accent_color VARCHAR(32) NOT NULL DEFAULT '#1D4ED8',
  site_title_id VARCHAR(200) NOT NULL,
  site_title_en VARCHAR(200) NOT NULL,
  tagline_id VARCHAR(255) NOT NULL,
  tagline_en VARCHAR(255) NOT NULL,
  meta_description_id TEXT NOT NULL,
  meta_description_en TEXT NOT NULL,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY,
  storage_driver VARCHAR(32) NOT NULL DEFAULT 'local',
  visibility VARCHAR(24) NOT NULL DEFAULT 'PUBLIC',
  original_filename VARCHAR(255) NOT NULL,
  storage_key VARCHAR(512) NOT NULL UNIQUE,
  mime_type VARCHAR(128) NOT NULL,
  size_bytes BIGINT NOT NULL,
  width INTEGER,
  height INTEGER,
  checksum_sha256 VARCHAR(128),
  alt_text_id VARCHAR(255),
  alt_text_en VARCHAR(255),
  uploaded_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_media_assets_vis ON media_assets (visibility, deleted_at);

CREATE TABLE IF NOT EXISTS navigation_menus (
  id UUID PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  location VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS navigation_items (
  id UUID PRIMARY KEY,
  menu_id UUID NOT NULL REFERENCES navigation_menus(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES navigation_items(id) ON DELETE SET NULL,
  slug_path VARCHAR(255) NOT NULL,
  target_blank BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_nav_items_menu_sort ON navigation_items (menu_id, sort_order);

CREATE TABLE IF NOT EXISTS navigation_item_translations (
  id UUID PRIMARY KEY,
  navigation_item_id UUID NOT NULL REFERENCES navigation_items(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  label VARCHAR(120) NOT NULL,
  UNIQUE (navigation_item_id, locale)
);

CREATE TABLE IF NOT EXISTS site_pages (
  id UUID PRIMARY KEY,
  slug VARCHAR(180) NOT NULL UNIQUE,
  template_code VARCHAR(64) NOT NULL DEFAULT 'STANDARD',
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  is_homepage BOOLEAN NOT NULL DEFAULT FALSE,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_site_pages_status ON site_pages (status, deleted_at);

CREATE TABLE IF NOT EXISTS site_page_translations (
  id UUID PRIMARY KEY,
  page_id UUID NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  title VARCHAR(200) NOT NULL,
  seo_title VARCHAR(200),
  seo_description TEXT,
  translation_status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (page_id, locale)
);

CREATE TABLE IF NOT EXISTS page_sections (
  id UUID PRIMARY KEY,
  page_id UUID NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  block_type VARCHAR(64) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  props_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_page_sections_page_sort ON page_sections (page_id, sort_order);

CREATE TABLE IF NOT EXISTS page_revisions (
  id UUID PRIMARY KEY,
  page_id UUID NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot_json JSONB NOT NULL,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  note VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (page_id, version_number)
);

-- 3. CONTENT MANAGEMENT
CREATE TABLE IF NOT EXISTS post_categories (
  id UUID PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS post_category_translations (
  id UUID PRIMARY KEY,
  category_id UUID NOT NULL REFERENCES post_categories(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  name VARCHAR(120) NOT NULL,
  UNIQUE (category_id, locale)
);

CREATE TABLE IF NOT EXISTS post_tags (
  id UUID PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS posts (
  id UUID PRIMARY KEY,
  post_type VARCHAR(32) NOT NULL DEFAULT 'NEWS',
  slug VARCHAR(200) NOT NULL UNIQUE,
  category_id UUID REFERENCES post_categories(id) ON DELETE SET NULL,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  featured_media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_posts_type_status ON posts (post_type, status, published_at DESC);

CREATE TABLE IF NOT EXISTS post_translations (
  id UUID PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  title VARCHAR(240) NOT NULL,
  excerpt TEXT,
  body_rich_text JSONB NOT NULL DEFAULT '{}'::jsonb,
  seo_title VARCHAR(200),
  seo_description TEXT,
  translation_status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (post_id, locale)
);

CREATE TABLE IF NOT EXISTS post_tag_links (
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES post_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

CREATE TABLE IF NOT EXISTS post_media (
  id UUID PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_post_media_post ON post_media (post_id, sort_order);

CREATE TABLE IF NOT EXISTS post_revisions (
  id UUID PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot_json JSONB NOT NULL,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (post_id, version_number)
);

CREATE TABLE IF NOT EXISTS post_approvals (
  id UUID PRIMARY KEY,
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decision VARCHAR(32) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_post_approvals_post ON post_approvals (post_id, created_at DESC);

-- 4. SCHOOL PROFILE, GTK, FACILITIES, ACHIEVEMENTS, STUDY PROGRAMS
CREATE TABLE IF NOT EXISTS school_profiles (
  id UUID PRIMARY KEY,
  section_key VARCHAR(64) NOT NULL UNIQUE,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_profile_translations (
  id UUID PRIMARY KEY,
  profile_id UUID NOT NULL REFERENCES school_profiles(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  title VARCHAR(200) NOT NULL,
  content TEXT NOT NULL,
  UNIQUE (profile_id, locale)
);

CREATE TABLE IF NOT EXISTS school_facilities (
  id UUID PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  is_visible BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS school_facility_translations (
  id UUID PRIMARY KEY,
  facility_id UUID NOT NULL REFERENCES school_facilities(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  UNIQUE (facility_id, locale)
);

CREATE TABLE IF NOT EXISTS school_achievements (
  id UUID PRIMARY KEY,
  achieved_date DATE,
  level VARCHAR(64) NOT NULL,
  media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  is_visible BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS school_achievement_translations (
  id UUID PRIMARY KEY,
  achievement_id UUID NOT NULL REFERENCES school_achievements(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  UNIQUE (achievement_id, locale)
);

CREATE TABLE IF NOT EXISTS staff_positions (
  id UUID PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name_id VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS staff_profiles (
  id UUID PRIMARY KEY,
  staff_type VARCHAR(32) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  position_id UUID REFERENCES staff_positions(id) ON DELETE SET NULL,
  department VARCHAR(120),
  photo_media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  bio_id TEXT,
  bio_en TEXT,
  is_visible BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_type_vis ON staff_profiles (staff_type, is_visible);

CREATE TABLE IF NOT EXISTS study_programs (
  id UUID PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  slug VARCHAR(160) NOT NULL UNIQUE,
  cover_media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS study_program_translations (
  id UUID PRIMARY KEY,
  study_program_id UUID NOT NULL REFERENCES study_programs(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  name VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE (study_program_id, locale)
);

-- 5. PPDB / SPMB ONLINE ADMISSIONS
CREATE TABLE IF NOT EXISTS admission_periods (
  id UUID PRIMARY KEY,
  academic_year VARCHAR(32) NOT NULL,
  name VARCHAR(160) NOT NULL,
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admission_tracks (
  id UUID PRIMARY KEY,
  period_id UUID NOT NULL REFERENCES admission_periods(id) ON DELETE CASCADE,
  code VARCHAR(48) NOT NULL,
  name_id VARCHAR(140) NOT NULL,
  name_en VARCHAR(140) NOT NULL,
  description TEXT,
  quota INTEGER,
  UNIQUE (period_id, code)
);

CREATE TABLE IF NOT EXISTS admission_requirements (
  id UUID PRIMARY KEY,
  period_id UUID NOT NULL REFERENCES admission_periods(id) ON DELETE CASCADE,
  code VARCHAR(64) NOT NULL,
  label_id VARCHAR(180) NOT NULL,
  label_en VARCHAR(180) NOT NULL,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  allowed_mime VARCHAR(255) NOT NULL DEFAULT 'application/pdf,image/jpeg,image/png',
  max_size_kb INTEGER NOT NULL DEFAULT 2048,
  UNIQUE (period_id, code)
);

CREATE TABLE IF NOT EXISTS applicants (
  id UUID PRIMARY KEY,
  full_name VARCHAR(180) NOT NULL,
  nik_hash VARCHAR(128) NOT NULL UNIQUE,
  nik_encrypted TEXT NOT NULL,
  nisn VARCHAR(32) NOT NULL,
  birth_place VARCHAR(120) NOT NULL,
  birth_date DATE NOT NULL,
  gender VARCHAR(16) NOT NULL,
  origin_school VARCHAR(200) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_applicants_nisn ON applicants (nisn);

CREATE TABLE IF NOT EXISTS applicant_addresses (
  id UUID PRIMARY KEY,
  applicant_id UUID NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  street TEXT NOT NULL,
  village VARCHAR(120),
  district VARCHAR(120),
  city VARCHAR(120) NOT NULL,
  province VARCHAR(120) NOT NULL,
  postal_code VARCHAR(20)
);

CREATE TABLE IF NOT EXISTS applicant_guardians (
  id UUID PRIMARY KEY,
  applicant_id UUID NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  relation_type VARCHAR(32) NOT NULL,
  full_name VARCHAR(180) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  occupation VARCHAR(120)
);

CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY,
  registration_number VARCHAR(64) NOT NULL UNIQUE,
  access_code_hash VARCHAR(128) NOT NULL,
  period_id UUID NOT NULL REFERENCES admission_periods(id) ON DELETE RESTRICT,
  track_id UUID NOT NULL REFERENCES admission_tracks(id) ON DELETE RESTRICT,
  applicant_id UUID NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  study_program_id UUID NOT NULL REFERENCES study_programs(id) ON DELETE RESTRICT,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (period_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS idx_applications_status_period ON applications (status, period_id);

CREATE TABLE IF NOT EXISTS application_documents (
  id UUID PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  requirement_code VARCHAR(64) NOT NULL,
  media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  reviewer_note TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_application_docs_app ON application_documents (application_id);

CREATE TABLE IF NOT EXISTS application_status_logs (
  id UUID PRIMARY KEY,
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  from_status VARCHAR(32),
  to_status VARCHAR(32) NOT NULL,
  changed_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_application_logs_app ON application_status_logs (application_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admission_announcements (
  id UUID PRIMARY KEY,
  period_id UUID NOT NULL REFERENCES admission_periods(id) ON DELETE CASCADE,
  title_id VARCHAR(200) NOT NULL,
  title_en VARCHAR(200),
  body_id TEXT NOT NULL,
  body_en TEXT,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. EVENTS & ACADEMIC CALENDAR
CREATE TABLE IF NOT EXISTS event_categories (
  id UUID PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name_id VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  color VARCHAR(32) NOT NULL DEFAULT '#1D4ED8'
);

CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY,
  slug VARCHAR(180) NOT NULL UNIQUE,
  category_id UUID REFERENCES event_categories(id) ON DELETE SET NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  location VARCHAR(200),
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_events_starts_status ON events (starts_at, status);

CREATE TABLE IF NOT EXISTS event_translations (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  UNIQUE (event_id, locale)
);

CREATE TABLE IF NOT EXISTS event_media (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS academic_calendars (
  id UUID PRIMARY KEY,
  academic_year VARCHAR(32) NOT NULL,
  title_id VARCHAR(200) NOT NULL,
  title_en VARCHAR(200),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. GALLERY & DOWNLOAD CENTER
CREATE TABLE IF NOT EXISTS galleries (
  id UUID PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  gallery_type VARCHAR(24) NOT NULL DEFAULT 'PHOTO',
  category VARCHAR(96),
  is_visible BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS gallery_translations (
  id UUID PRIMARY KEY,
  gallery_id UUID NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  locale VARCHAR(10) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT,
  UNIQUE (gallery_id, locale)
);

CREATE TABLE IF NOT EXISTS gallery_items (
  id UUID PRIMARY KEY,
  gallery_id UUID NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  media_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  youtube_url VARCHAR(512),
  caption_id VARCHAR(255),
  caption_en VARCHAR(255),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gallery_items_gallery ON gallery_items (gallery_id, sort_order);

CREATE TABLE IF NOT EXISTS download_categories (
  id UUID PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name_id VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS download_documents (
  id UUID PRIMARY KEY,
  category_id UUID NOT NULL REFERENCES download_categories(id) ON DELETE RESTRICT,
  title_id VARCHAR(200) NOT NULL,
  title_en VARCHAR(200),
  description_id TEXT,
  description_en TEXT,
  media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_download_docs_approved ON download_documents (is_approved, is_active);

-- 8. PRIVATE COMPLAINTS & ASPIRATIONS
CREATE TABLE IF NOT EXISTS complaint_categories (
  id UUID PRIMARY KEY,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name_id VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL
);

CREATE TABLE IF NOT EXISTS complaints (
  id UUID PRIMARY KEY,
  ticket_code VARCHAR(64) NOT NULL UNIQUE,
  access_secret_hash VARCHAR(128) NOT NULL,
  category_id UUID NOT NULL REFERENCES complaint_categories(id) ON DELETE RESTRICT,
  subject VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  reporter_name VARCHAR(160),
  reporter_contact VARCHAR(180),
  status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTED',
  assigned_to_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_complaints_status_assignee ON complaints (status, assigned_to_id);

CREATE TABLE IF NOT EXISTS complaint_messages (
  id UUID PRIMARY KEY,
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  sender_type VARCHAR(24) NOT NULL,
  sender_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_complaint_messages_complaint ON complaint_messages (complaint_id, created_at);

CREATE TABLE IF NOT EXISTS complaint_attachments (
  id UUID PRIMARY KEY,
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_status_logs (
  id UUID PRIMARY KEY,
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  from_status VARCHAR(32),
  to_status VARCHAR(32) NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_complaint_logs_complaint ON complaint_status_logs (complaint_id, created_at DESC);

-- 9. INTEGRATIONS (WHATSAPP & SOCIAL MEDIA)
CREATE TABLE IF NOT EXISTS whatsapp_settings (
  id UUID PRIMARY KEY,
  channel_code VARCHAR(32) NOT NULL UNIQUE,
  label_id VARCHAR(120) NOT NULL,
  label_en VARCHAR(120) NOT NULL,
  phone_number_e164 VARCHAR(32),
  default_message_id TEXT NOT NULL,
  default_message_en TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS social_media_links (
  id UUID PRIMARY KEY,
  platform VARCHAR(48) NOT NULL UNIQUE,
  label VARCHAR(96) NOT NULL,
  url VARCHAR(512),
  is_visible BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
