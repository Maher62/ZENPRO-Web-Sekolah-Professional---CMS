import crypto from 'node:crypto';
import type { AppConfig } from '../config/env';
import type { DbClient } from './client';
import { hashPassword, validatePasswordStrength } from '../security/password';
import { PERMISSION_CATALOG, ROLE_CATALOG } from '../security/rbac';

export interface SeedResult {
  rolesCount: number;
  permissionsCount: number;
  schoolNpsn: string;
  devAdminSeeded: boolean;
}

export async function seedDatabase(db: DbClient, config: AppConfig): Promise<SeedResult> {
  return db.transaction(async (tx) => {
    // 1. Upsert all granular permissions
    const permissionIdByCode = new Map<string, string>();
    for (const perm of PERMISSION_CATALOG) {
      const existing = await tx.query<{ id: string }>(
        'SELECT id FROM permissions WHERE code = $1',
        [perm.code]
      );
      if (existing.rows.length > 0) {
        permissionIdByCode.set(perm.code, existing.rows[0].id);
        await tx.query(
          'UPDATE permissions SET module = $1, name = $2, description = $3 WHERE id = $4',
          [perm.module, perm.name, perm.description, existing.rows[0].id]
        );
      } else {
        const id = crypto.randomUUID();
        await tx.query(
          'INSERT INTO permissions (id, code, module, name, description) VALUES ($1, $2, $3, $4, $5)',
          [id, perm.code, perm.module, perm.name, perm.description]
        );
        permissionIdByCode.set(perm.code, id);
      }
    }

    // 2. Upsert all 6 system roles and bind role_permissions
    const roleIdByCode = new Map<string, string>();
    for (const role of ROLE_CATALOG) {
      const existing = await tx.query<{ id: string }>(
        'SELECT id FROM roles WHERE code = $1',
        [role.code]
      );
      let roleId: string;
      if (existing.rows.length > 0) {
        roleId = existing.rows[0].id;
        await tx.query(
          'UPDATE roles SET name = $1, description = $2, updated_at = NOW() WHERE id = $3',
          [role.name, role.description, roleId]
        );
      } else {
        roleId = crypto.randomUUID();
        await tx.query(
          'INSERT INTO roles (id, code, name, description, is_system) VALUES ($1, $2, $3, $4, TRUE)',
          [roleId, role.code, role.name, role.description]
        );
      }
      roleIdByCode.set(role.code, roleId);

      for (const permCode of role.permissions) {
        const permId = permissionIdByCode.get(permCode);
        if (!permId) continue;
        await tx.query(
          'INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [roleId, permId]
        );
      }
    }

    // 3. Seed initial school identity ONLY when school_settings is completely empty.
    // Never overwrite or duplicate customized school data on subsequent startups.
    const existingSchool = await tx.query<{ id: string; npsn: string }>(
      'SELECT id, npsn FROM school_settings ORDER BY created_at ASC LIMIT 1'
    );
    let activeSchoolNpsn = existingSchool.rows[0]?.npsn || '69990338';
    if (existingSchool.rows.length === 0) {
      await tx.query(
        `INSERT INTO school_settings (
          id, school_name, short_name, npsn, education_level, school_status, accreditation,
          street_address, district, city, province, country,
          postal_code, phone, email, website_url
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          crypto.randomUUID(),
          'SMK AL IHSAN KRIAN',
          'SMK Al Ihsan',
          '69990338',
          'SMK',
          'SWASTA',
          null,
          null,
          'Krian',
          'Sidoarjo',
          'Jawa Timur',
          'Indonesia',
          null,
          null,
          null,
          null,
        ]
      );
      activeSchoolNpsn = '69990338';
    }

    // 4. Seed initial bilingual website settings
    const existingWeb = await tx.query<{ id: string }>('SELECT id FROM website_settings LIMIT 1');
    if (existingWeb.rows.length === 0) {
      await tx.query(
        `INSERT INTO website_settings (
          id, default_locale, supported_locales, primary_color, accent_color,
          site_title_id, site_title_en, tagline_id, tagline_en,
          meta_description_id, meta_description_en, maintenance_mode
        ) VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
        [
          crypto.randomUUID(),
          'id',
          JSON.stringify(['id', 'en']),
          '#0B1F3A',
          '#1D4ED8',
          'SMK AL IHSAN KRIAN — Website Resmi Sekolah',
          'SMK AL IHSAN KRIAN — Official School Website',
          'Portal Informasi Resmi, Layanan Akademik, dan PPDB/SPMB Online',
          'Official Information Portal, Academic Services, and Online Admissions',
          'Website resmi SMK AL IHSAN KRIAN (NPSN 69990338), Kabupaten Sidoarjo, Provinsi Jawa Timur, Indonesia.',
          'Official website of SMK AL IHSAN KRIAN (NPSN 69990338), Sidoarjo Regency, East Java Province, Indonesia.',
        ]
      );
    }

    // 5. Seed inactive WhatsApp Click-to-Chat channel skeletons (no fabricated phone numbers)
    const waChannels = [
      {
        code: 'GENERAL',
        labelId: 'WhatsApp Umum Sekolah',
        labelEn: 'General School WhatsApp',
        msgId: 'Halo Admin SMK AL IHSAN KRIAN, saya ingin menanyakan informasi sekolah.',
        msgEn: 'Hello SMK AL IHSAN KRIAN Admin, I would like to inquire about school information.',
      },
      {
        code: 'PPDB',
        labelId: 'WhatsApp Panitia PPDB/SPMB',
        labelEn: 'Admissions (PPDB) WhatsApp',
        msgId: 'Halo Panitia PPDB SMK AL IHSAN KRIAN, saya ingin bertanya mengenai pendaftaran siswa baru.',
        msgEn: 'Hello SMK AL IHSAN KRIAN Admissions, I have a question regarding new student registration.',
      },
      {
        code: 'ADMINISTRATION',
        labelId: 'WhatsApp Tata Usaha',
        labelEn: 'Administration Office WhatsApp',
        msgId: 'Halo Tata Usaha SMK AL IHSAN KRIAN, saya memerlukan bantuan layanan administrasi.',
        msgEn: 'Hello SMK AL IHSAN KRIAN Administration Office, I need assistance with school records.',
      },
    ];
    for (const ch of waChannels) {
      await tx.query(
        `INSERT INTO whatsapp_settings (
          id, channel_code, label_id, label_en, phone_number_e164,
          default_message_id, default_message_en, is_active
        ) VALUES ($1, $2, $3, $4, NULL, $5, $6, FALSE)
        ON CONFLICT (channel_code) DO NOTHING`,
        [crypto.randomUUID(), ch.code, ch.labelId, ch.labelEn, ch.msgId, ch.msgEn]
      );
    }

    // 5b. Seed inactive official social media channel skeletons (zero fabricated URLs)
    const socialSkeletons = [
      { platform: 'INSTAGRAM', label: 'Instagram Resmi Sekolah', sortOrder: 1 },
      { platform: 'YOUTUBE', label: 'YouTube Resmi Sekolah', sortOrder: 2 },
      { platform: 'FACEBOOK', label: 'Facebook Resmi Sekolah', sortOrder: 3 },
      { platform: 'TIKTOK', label: 'TikTok Resmi Sekolah', sortOrder: 4 },
    ];
    for (const soc of socialSkeletons) {
      await tx.query(
        `INSERT INTO social_media_links (id, platform, label, url, is_visible, sort_order)
         VALUES ($1, $2, $3, NULL, FALSE, $4)
         ON CONFLICT (platform) DO NOTHING`,
        [crypto.randomUUID(), soc.platform, soc.label, soc.sortOrder]
      );
    }

    // 6. Seed default navigation menu containers (HEADER, FOOTER, MOBILE, CTA_APPS)
    const menuIdsByCode = new Map<string, string>();
    for (const menu of [
      { code: 'HEADER_MAIN', location: 'HEADER' },
      { code: 'FOOTER_LINKS', location: 'FOOTER' },
      { code: 'MOBILE_NAV', location: 'MOBILE' },
      { code: 'CTA_APPS', location: 'CTA_APPS' },
    ]) {
      await tx.query(
        'INSERT INTO navigation_menus (id, code, location) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING',
        [crypto.randomUUID(), menu.code, menu.location]
      );
      const foundMenu = await tx.query<{ id: string }>(
        'SELECT id FROM navigation_menus WHERE code = $1',
        [menu.code]
      );
      if (foundMenu.rows[0]) {
        menuIdsByCode.set(menu.code, foundMenu.rows[0].id);
      }
    }

    // Seed initial HEADER_MAIN items ONLY if the header menu currently has 0 items
    const headerMenuId = menuIdsByCode.get('HEADER_MAIN');
    if (headerMenuId) {
      const countHeader = await tx.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM navigation_items WHERE menu_id = $1',
        [headerMenuId]
      );
      if (Number.parseInt(countHeader.rows[0]?.count || '0', 10) === 0) {
        const defaultHeaderItems = [
          { slugPath: '/', labelId: 'Beranda', labelEn: 'Home', sortOrder: 1 },
          { slugPath: '/profil', labelId: 'Profil', labelEn: 'Profile', sortOrder: 2 },
          { slugPath: '/akademik', labelId: 'Akademik', labelEn: 'Academics', sortOrder: 3 },
          { slugPath: '/berita', labelId: 'Berita', labelEn: 'News', sortOrder: 4 },
          { slugPath: '/galeri', labelId: 'Galeri', labelEn: 'Gallery', sortOrder: 5 },
          { slugPath: '/ppdb', labelId: 'PPDB', labelEn: 'Admissions', sortOrder: 6 },
          { slugPath: '/kontak', labelId: 'Kontak', labelEn: 'Contact', sortOrder: 7 },
        ];
        for (const nav of defaultHeaderItems) {
          const itemId = crypto.randomUUID();
          await tx.query(
            `INSERT INTO navigation_items (id, menu_id, parent_id, slug_path, target_blank, sort_order, is_visible)
             VALUES ($1, $2, NULL, $3, FALSE, $4, TRUE)`,
            [itemId, headerMenuId, nav.slugPath, nav.sortOrder]
          );
          await tx.query(
            `INSERT INTO navigation_item_translations (id, navigation_item_id, locale, label)
             VALUES ($1, $2, 'id', $3), ($4, $2, 'en', $5)`,
            [crypto.randomUUID(), itemId, nav.labelId, crypto.randomUUID(), nav.labelEn]
          );
        }
      }
    }

    // Seed initial FOOTER_LINKS items ONLY if the footer menu currently has 0 items
    const footerMenuId = menuIdsByCode.get('FOOTER_LINKS');
    if (footerMenuId) {
      const countFooter = await tx.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM navigation_items WHERE menu_id = $1',
        [footerMenuId]
      );
      if (Number.parseInt(countFooter.rows[0]?.count || '0', 10) === 0) {
        const defaultFooterItems = [
          { slugPath: '/agenda', labelId: 'Agenda', labelEn: 'Events', sortOrder: 1 },
          { slugPath: '/unduhan', labelId: 'Unduhan', labelEn: 'Downloads', sortOrder: 2 },
          { slugPath: '/pengaduan', labelId: 'Pengaduan', labelEn: 'Complaints', sortOrder: 3 },
          { slugPath: '/pencarian', labelId: 'Pencarian', labelEn: 'Search', sortOrder: 4 },
        ];
        for (const nav of defaultFooterItems) {
          const itemId = crypto.randomUUID();
          await tx.query(
            `INSERT INTO navigation_items (id, menu_id, parent_id, slug_path, target_blank, sort_order, is_visible)
             VALUES ($1, $2, NULL, $3, FALSE, $4, TRUE)`,
            [itemId, footerMenuId, nav.slugPath, nav.sortOrder]
          );
          await tx.query(
            `INSERT INTO navigation_item_translations (id, navigation_item_id, locale, label)
             VALUES ($1, $2, 'id', $3), ($4, $2, 'en', $5)`,
            [crypto.randomUUID(), itemId, nav.labelId, crypto.randomUUID(), nav.labelEn]
          );
        }
      }
    }

    // 6b. Seed structural post categories (bilingual, no fabricated articles)
    const defaultCategories = [
      { slug: 'berita-sekolah', nameId: 'Berita Sekolah', nameEn: 'School News' },
      { slug: 'prestasi', nameId: 'Prestasi', nameEn: 'Achievements' },
      { slug: 'akademik', nameId: 'Akademik', nameEn: 'Academics' },
      { slug: 'pengumuman', nameId: 'Pengumuman', nameEn: 'Announcements' },
    ];
    for (const cat of defaultCategories) {
      const existingCat = await tx.query<{ id: string }>(
        'SELECT id FROM post_categories WHERE slug = $1',
        [cat.slug]
      );
      let catId: string;
      if (existingCat.rows.length > 0) {
        catId = existingCat.rows[0].id;
      } else {
        catId = crypto.randomUUID();
        await tx.query('INSERT INTO post_categories (id, slug) VALUES ($1, $2)', [catId, cat.slug]);
      }
      await tx.query(
        `INSERT INTO post_category_translations (id, category_id, locale, name)
         VALUES ($1, $2, 'id', $3) ON CONFLICT (category_id, locale) DO NOTHING`,
        [crypto.randomUUID(), catId, cat.nameId]
      );
      await tx.query(
        `INSERT INTO post_category_translations (id, category_id, locale, name)
         VALUES ($1, $2, 'en', $3) ON CONFLICT (category_id, locale) DO NOTHING`,
        [crypto.randomUUID(), catId, cat.nameEn]
      );
    }

    // 6c. Seed standard GTK staff positions & categories lookup (zero fake people)
    const defaultPositions = [
      { code: 'PRINCIPAL', nameId: 'Kepala Sekolah', nameEn: 'Principal', staffType: 'TEACHER', sortOrder: 1 },
      { code: 'VICE_PRINCIPAL', nameId: 'Wakil Kepala Sekolah', nameEn: 'Vice Principal', staffType: 'TEACHER', sortOrder: 2 },
      { code: 'HEAD_OF_PROGRAM', nameId: 'Kepala Program Keahlian', nameEn: 'Head of Study Program', staffType: 'TEACHER', sortOrder: 3 },
      { code: 'TEACHER', nameId: 'Guru', nameEn: 'Teacher', staffType: 'TEACHER', sortOrder: 4 },
      { code: 'GURU_MAPEL', nameId: 'Guru Mata Pelajaran', nameEn: 'Subject Teacher', staffType: 'TEACHER', sortOrder: 5 },
      { code: 'GURU_PRODUKTIF', nameId: 'Guru Produktif', nameEn: 'Vocational Teacher', staffType: 'TEACHER', sortOrder: 6 },
      { code: 'GURU_BK', nameId: 'Guru BK', nameEn: 'Guidance Counselor', staffType: 'TEACHER', sortOrder: 7 },
      { code: 'WALI_KELAS', nameId: 'Wali Kelas', nameEn: 'Homeroom Teacher', staffType: 'TEACHER', sortOrder: 8 },
      { code: 'GURU_LAINNYA', nameId: 'Guru Lainnya', nameEn: 'Other Teacher', staffType: 'TEACHER', sortOrder: 9 },
      { code: 'ADMIN_STAFF', nameId: 'Tenaga Kependidikan', nameEn: 'Administrative Staff', staffType: 'STAFF', sortOrder: 10 },
      { code: 'TATA_USAHA', nameId: 'Tata Usaha', nameEn: 'Administration Officer', staffType: 'STAFF', sortOrder: 11 },
      { code: 'OPERATOR_SEKOLAH', nameId: 'Operator Sekolah', nameEn: 'School Data Operator', staffType: 'STAFF', sortOrder: 12 },
      { code: 'LABORAN', nameId: 'Laboran', nameEn: 'Laboratory Staff', staffType: 'STAFF', sortOrder: 13 },
      { code: 'PUSTAKAWAN', nameId: 'Pustakawan', nameEn: 'Librarian', staffType: 'STAFF', sortOrder: 14 },
      { code: 'TEKNISI', nameId: 'Teknisi', nameEn: 'Technical Staff', staffType: 'STAFF', sortOrder: 15 },
      { code: 'TENDIK_LAINNYA', nameId: 'Tenaga Kependidikan Lainnya', nameEn: 'Other Education Staff', staffType: 'STAFF', sortOrder: 16 },
    ];
    for (const pos of defaultPositions) {
      await tx.query(
        `INSERT INTO staff_positions (id, code, name_id, name_en, staff_type, is_active, sort_order)
         VALUES ($1, $2, $3, $4, $5, TRUE, $6) ON CONFLICT (code) DO NOTHING`,
        [crypto.randomUUID(), pos.code, pos.nameId, pos.nameEn, pos.staffType, pos.sortOrder]
      );
    }

    // 6d. Seed DRAFT school profile section skeletons (unpublished until verified by admin)
    const profileSkeletons = [
      {
        sectionKey: 'HISTORY',
        titleId: 'Sejarah SMK AL IHSAN KRIAN',
        contentId: 'Konten sejarah resmi sekolah belum diisi. Administrator dapat memperbarui dan menerbitkan bagian ini melalui modul Profil Sekolah.',
        titleEn: 'History of SMK AL IHSAN KRIAN',
        contentEn: 'Official school history has not been published yet. Administrators can update and publish this section via School Profile CMS.',
      },
      {
        sectionKey: 'VISION_MISSION',
        titleId: 'Visi dan Misi Sekolah',
        contentId: 'Visi dan misi resmi sekolah belum diisi. Silakan lengkapi melalui panel administrator.',
        titleEn: 'School Vision & Mission',
        contentEn: 'Official vision and mission statement has not been published yet.',
      },
      {
        sectionKey: 'PRINCIPAL_MESSAGE',
        titleId: 'Sambutan Kepala Sekolah',
        contentId: 'Sambutan resmi Kepala Sekolah belum diisi oleh administrator.',
        titleEn: 'Principal Welcome Message',
        contentEn: 'Official Principal welcome message has not been published yet.',
      },
    ];
    for (const prof of profileSkeletons) {
      const existingProf = await tx.query<{ id: string }>(
        'SELECT id FROM school_profiles WHERE section_key = $1',
        [prof.sectionKey]
      );
      let profId: string;
      if (existingProf.rows.length > 0) {
        profId = existingProf.rows[0].id;
      } else {
        profId = crypto.randomUUID();
        await tx.query(
          `INSERT INTO school_profiles (id, section_key, status) VALUES ($1, $2, 'DRAFT')`,
          [profId, prof.sectionKey]
        );
      }
      await tx.query(
        `INSERT INTO school_profile_translations (id, profile_id, locale, title, content)
         VALUES ($1, $2, 'id', $3, $4) ON CONFLICT (profile_id, locale) DO NOTHING`,
        [crypto.randomUUID(), profId, prof.titleId, prof.contentId]
      );
      await tx.query(
        `INSERT INTO school_profile_translations (id, profile_id, locale, title, content)
         VALUES ($1, $2, 'en', $3, $4) ON CONFLICT (profile_id, locale) DO NOTHING`,
        [crypto.randomUUID(), profId, prof.titleEn, prof.contentEn]
      );
    }

    // 6e. Seed structural Phase 6 categories (Events, Downloads, Complaints — zero fabricated records)
    const eventCats = [
      { slug: 'akademik', nameId: 'Akademik', nameEn: 'Academic', color: '#1D4ED8' },
      { slug: 'kesiswaan', nameId: 'Kesiswaan', nameEn: 'Student Affairs', color: '#0F766E' },
      { slug: 'ujian', nameId: 'Ujian & Asesmen', nameEn: 'Exams & Assessment', color: '#B45309' },
      { slug: 'hari-besar', nameId: 'Hari Besar & Peringatan', nameEn: 'National & School Holidays', color: '#0B1F3A' },
    ];
    for (const c of eventCats) {
      await tx.query(
        `INSERT INTO event_categories (id, slug, name_id, name_en, color)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (slug) DO NOTHING`,
        [crypto.randomUUID(), c.slug, c.nameId, c.nameEn, c.color]
      );
    }

    const downloadCats = [
      { slug: 'akademik', nameId: 'Dokumen Akademik', nameEn: 'Academic Documents' },
      { slug: 'ppdb', nameId: 'Panduan & Brosur PPDB', nameEn: 'Admissions Guides & Brochures' },
      { slug: 'tata-tertib', nameId: 'Tata Tertib & Regulasi', nameEn: 'School Policies & Rules' },
      { slug: 'formulir', nameId: 'Formulir Resmi', nameEn: 'Official Forms' },
    ];
    for (const c of downloadCats) {
      await tx.query(
        `INSERT INTO download_categories (id, slug, name_id, name_en)
         VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING`,
        [crypto.randomUUID(), c.slug, c.nameId, c.nameEn]
      );
    }

    const complaintCats = [
      { slug: 'akademik', nameId: 'Pembelajaran & Akademik', nameEn: 'Academic & Learning' },
      { slug: 'fasilitas', nameId: 'Sarana & Prasarana', nameEn: 'Campus Facilities' },
      { slug: 'layanan', nameId: 'Layanan Tata Usaha & PPDB', nameEn: 'Administration & Admissions' },
      { slug: 'kesiswaan', nameId: 'Kesiswaan & Keamanan', nameEn: 'Student Welfare & Safety' },
      { slug: 'aspirasi', nameId: 'Saran & Aspirasi Umum', nameEn: 'General Suggestions' },
    ];
    for (const c of complaintCats) {
      await tx.query(
        `INSERT INTO complaint_categories (id, slug, name_id, name_en)
         VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING`,
        [crypto.randomUUID(), c.slug, c.nameId, c.nameEn]
      );
    }

    // 7. Optional development-only Super Admin seed ONLY when explicitly supplied via env vars
    let devAdminSeeded = false;
    if (
      config.nodeEnv !== 'production' &&
      config.seedDevAdminEmail &&
      config.seedDevAdminPassword
    ) {
      const normalizedEmail = config.seedDevAdminEmail.toLowerCase();
      const existingUser = await tx.query<{ id: string }>(
        'SELECT id FROM users WHERE email = $1',
        [normalizedEmail]
      );
      if (existingUser.rows.length === 0) {
        const strength = validatePasswordStrength(config.seedDevAdminPassword);
        if (!strength.valid) {
          throw new Error(
            `SEED_DEV_ADMIN_PASSWORD does not meet password policy: ${strength.errors.join(' ')}`
          );
        }
        const userId = crypto.randomUUID();
        const passwordHash = await hashPassword(config.seedDevAdminPassword, config.bcryptCost);
        await tx.query(
          'INSERT INTO users (id, email, full_name, password_hash, is_active) VALUES ($1, $2, $3, $4, TRUE)',
          [userId, normalizedEmail, 'Development Super Admin', passwordHash]
        );
        const superAdminRoleId = roleIdByCode.get('SUPER_ADMIN');
        if (superAdminRoleId) {
          await tx.query(
            'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [userId, superAdminRoleId]
          );
        }
        devAdminSeeded = true;
      }
    }

    return {
      rolesCount: ROLE_CATALOG.length,
      permissionsCount: PERMISSION_CATALOG.length,
      schoolNpsn: activeSchoolNpsn,
      devAdminSeeded,
    };
  });
}
