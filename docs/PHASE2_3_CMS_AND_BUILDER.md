# ZENPRO WEBSITE SEKOLAH PROFESSIONAL — Phase 2 (CMS Core) & Phase 3 (Visual Website Builder)

Product Identity: **ZENPRO for Education**  
Copyright: **© 2026 Maher Zen. All Rights Reserved.**

## Phase 2 — CMS Core Modules Delivered
1. **Storage Abstraction & Media Library (`/api/v1/admin/media`, `/api/v1/media/public/:id`)**
   - `StorageDriver` interface (`LocalStorageDriver` implemented, S3-compatible swap ready).
   - Magic-byte file signature verification (JPEG, PNG, WEBP up to 5 MB; PDF, DOCX, XLSX, PPTX up to 10 MB); blocks HTML, SVG, JS, PHP, and spoofed extensions/MIME types.
   - Strict path confinement (`resolveConfinedStoragePath`) blocking path traversal (`..`, null bytes, absolute paths).
   - Separate `PUBLIC` vs `PRIVATE` storage keys (`storage/public/` vs `storage/private/`); private files return `404` on public endpoints and require authenticated RBAC access.
2. **Bilingual Posts, Categories, Tags, Revisions & Editorial Approval (`/api/v1/admin/posts`)**
   - Supports `NEWS`, `ARTICLE`, `ANNOUNCEMENT` with bilingual `ID`/`EN` translations, SEO metadata, structured safe paragraph arrays, tags, and featured media.
   - Enforces Contributor → Editor workflow: `CONTRIBUTOR` users are blocked (`403 FORBIDDEN`) from direct publishing and submit drafts (`PENDING_REVIEW`) for `posts.publish` reviewers (`APPROVED`, `CHANGES_REQUESTED`, `REJECTED`).
   - Indonesian fallback: `/api/v1/public/posts/:slug?locale=en` falls back to verified Indonesian content (`usedFallback: true`) whenever English translation is missing or still `DRAFT`.
3. **School Profile, Facilities, Achievements, GTK & Study Programs (`/api/v1/admin/school`)**
   - Full CRUD for `HISTORY`, `VISION_MISSION`, `PRINCIPAL_MESSAGE`, facilities, achievements, GTK (`TEACHER`/`STAFF` with seeded `staff_positions`), and study programs. Zero fabricated personal records.
4. **Dynamic Bilingual Navigation Menus (`/api/v1/admin/menus`)**
   - Manages `HEADER_MAIN` and `FOOTER_LINKS` with safe URL validation (`isSafeUrl` blocks `javascript:`/`data:`), visibility toggles, and database-persisted ordering.

## Phase 3 — Visual Website Builder Delivered
1. **17 Strict Schema-Validated Components (`src/shared/builderSchema.ts`)**
   - Layout & Media: `hero_banner`, `heading`, `rich_text`, `image`, `image_gallery`, `video_embed` (validated YouTube embed), `button`.
   - School Dynamic: `news_listing`, `announcement_listing`, `event_calendar`, `study_program_cards`, `teacher_cards`, `statistics`.
   - Utilities: `contact_info`, `map` (validated OpenStreetMap coordinates), `download_section`, `footer`.
   - Zero `dangerouslySetInnerHTML`, zero arbitrary HTML/JS execution; every block payload is validated on the server with Zod before persistence or publishing.
2. **Builder Capabilities (`/admin/builder`, `/admin/pages`, `/api/v1/admin/pages`)**
   - 4 starter templates (`SCHOOL_HOMEPAGE`, `SCHOOL_PROFILE`, `PPDB_LANDING`, `BLANK`).
   - Drag & drop + Up/Down block reorder, duplicate, visibility toggle, delete, bilingual properties inspector with Media Library picker.
   - Desktop / Tablet (`768px`) / Mobile (`390px`) and `ID` / `EN` live preview.
   - Immutable Undo / Redo stack (`src/shared/builderHistory.ts`).
   - Draft / Publish lifecycle + full Revision History & one-click Restore (`page_revisions`), audit logged.
   - Public rendering at `/id/p/:slug`, `/en/p/:slug`, `/id/berita/:slug`, `/en/berita/:slug`, and optional custom Homepage at `/id/` & `/en/`.
