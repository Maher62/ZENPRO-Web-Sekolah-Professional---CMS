import type { RoleCode } from '../../shared/types';

export interface PermissionDefinition {
  code: string;
  module: string;
  name: string;
  description: string;
}

export interface RoleDefinition {
  code: RoleCode;
  name: string;
  description: string;
  permissions: string[];
}

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  // Dashboard
  { code: 'dashboard.view', module: 'dashboard', name: 'View Admin Dashboard', description: 'Access administration dashboard overview.' },

  // Website & Visual Builder
  { code: 'website.builder.edit', module: 'website', name: 'Use Visual Website Builder', description: 'Edit layout blocks and page sections.' },
  { code: 'pages.read', module: 'website', name: 'Read Site Pages', description: 'View website pages and revisions.' },
  { code: 'pages.write', module: 'website', name: 'Write Site Pages', description: 'Create and edit site pages.' },
  { code: 'pages.publish', module: 'website', name: 'Publish Site Pages', description: 'Publish or unpublish website pages.' },
  { code: 'menus.manage', module: 'website', name: 'Manage Navigation Menus', description: 'Configure header and footer navigation menus.' },
  { code: 'settings.read', module: 'website', name: 'Read School & Website Identity', description: 'View official school identity and website configuration.' },
  { code: 'settings.update', module: 'website', name: 'Update School & Website Identity', description: 'Modify official school identity, address, contact, and website settings.' },

  // Content Management
  { code: 'posts.read', module: 'content', name: 'Read News & Announcements', description: 'View news, articles, and announcements.' },
  { code: 'posts.create', module: 'content', name: 'Create News & Drafts', description: 'Create draft news articles and submit for review.' },
  { code: 'posts.update', module: 'content', name: 'Edit News & Articles', description: 'Edit news, translations, and SEO metadata.' },
  { code: 'posts.publish', module: 'content', name: 'Approve & Publish Content', description: 'Approve pending content and publish to public website.' },
  { code: 'posts.delete', module: 'content', name: 'Delete News & Articles', description: 'Archive or delete content items.' },
  { code: 'events.manage', module: 'content', name: 'Manage Events & Calendar', description: 'Create, edit, and publish school agendas and academic calendars.' },
  { code: 'gallery.manage', module: 'content', name: 'Manage Photo & Video Gallery', description: 'Manage photo albums and YouTube video galleries.' },
  { code: 'downloads.manage', module: 'content', name: 'Manage Download Center', description: 'Upload, approve, and manage downloadable documents.' },
  { code: 'media.read', module: 'media', name: 'Read Media Library', description: 'Browse media assets.' },
  { code: 'media.upload', module: 'media', name: 'Upload Media Assets', description: 'Upload images and documents to media library.' },
  { code: 'media.delete', module: 'media', name: 'Delete Media Assets', description: 'Remove media assets.' },

  // School Profile & GTK
  { code: 'school_profile.manage', module: 'school', name: 'Manage School Profile & GTK', description: 'Manage school history, vision/mission, facilities, achievements, GTK, and study programs.' },

  // PPDB / SPMB
  { code: 'ppdb.read', module: 'ppdb', name: 'View PPDB Applications', description: 'View admission periods, tracks, and applicant records.' },
  { code: 'ppdb.verify', module: 'ppdb', name: 'Verify PPDB Documents & Status', description: 'Verify applicant documents and update application status.' },
  { code: 'ppdb.manage', module: 'ppdb', name: 'Manage PPDB Periods & Export', description: 'Configure admission periods, requirements, and export applicant data.' },

  // Private Complaints
  { code: 'complaints.read_assigned', module: 'complaints', name: 'Read Assigned Complaints', description: 'View private complaints assigned to the handler.' },
  { code: 'complaints.respond', module: 'complaints', name: 'Respond to Complaints', description: 'Reply to reporters and update complaint follow-up status.' },
  { code: 'complaints.manage_all', module: 'complaints', name: 'Manage All Complaints', description: 'View, assign, and audit all school complaints.' },

  // Multimedia (YouTube Videos) — Phase 10.2A Collaborative Content Management
  { code: 'multimedia.view', module: 'multimedia', name: 'View Multimedia Videos', description: 'View school YouTube video library and editorial statuses.' },
  { code: 'multimedia.create', module: 'multimedia', name: 'Add YouTube Videos', description: 'Submit YouTube video URLs as drafts or for editorial review.' },
  { code: 'multimedia.edit_own', module: 'multimedia', name: 'Edit Own Videos', description: 'Edit multimedia videos created by the user themselves.' },
  { code: 'multimedia.edit_all', module: 'multimedia', name: 'Edit All Videos', description: 'Edit multimedia videos submitted by any contributor.' },
  { code: 'multimedia.delete_own', module: 'multimedia', name: 'Delete Own Draft Videos', description: 'Delete own draft or rejected multimedia videos.' },
  { code: 'multimedia.delete_all', module: 'multimedia', name: 'Delete Any Video', description: 'Archive or delete any school multimedia video.' },
  { code: 'multimedia.review', module: 'multimedia', name: 'Review Submitted Videos', description: 'Review, request revision, or reject videos submitted by contributors.' },
  { code: 'multimedia.publish', module: 'multimedia', name: 'Publish Videos', description: 'Approve and publish YouTube videos to the public school website.' },
  { code: 'multimedia.manage_order', module: 'multimedia', name: 'Manage Video Display Order', description: 'Reorder multimedia videos and adjust visibility.' },
  { code: 'multimedia.manage_featured', module: 'multimedia', name: 'Manage Featured Videos', description: 'Designate featured school videos for homepage highlight.' },

  // Social Media Post Preview Showcase — Phase 10.2A
  { code: 'social_media.view', module: 'social_media', name: 'View Social Media Posts', description: 'View curated social media posts and editorial statuses.' },
  { code: 'social_media.create', module: 'social_media', name: 'Add Social Media Posts', description: 'Submit Instagram, Facebook, TikTok, or X post links as drafts or for review.' },
  { code: 'social_media.edit_own', module: 'social_media', name: 'Edit Own Social Posts', description: 'Edit social media posts created by the user themselves.' },
  { code: 'social_media.edit_all', module: 'social_media', name: 'Edit All Social Posts', description: 'Edit social media posts submitted by any contributor.' },
  { code: 'social_media.delete_own', module: 'social_media', name: 'Delete Own Draft Social Posts', description: 'Delete own draft or rejected social media posts.' },
  { code: 'social_media.delete_all', module: 'social_media', name: 'Delete Any Social Post', description: 'Archive or delete any school social media post.' },
  { code: 'social_media.review', module: 'social_media', name: 'Review Social Media Posts', description: 'Review, request revision, or reject submitted social media posts.' },
  { code: 'social_media.publish', module: 'social_media', name: 'Publish Social Media Posts', description: 'Approve and publish social media posts to the public website.' },
  { code: 'social_media.manage_order', module: 'social_media', name: 'Manage Social Post Order & Featured', description: 'Reorder social media posts, toggle featured status, and manage visibility.' },

  // Principal Welcome, GTK Profiles & Alumni Memories — Phase 10.2B
  { code: 'principal_welcome.view', module: 'school', name: 'View Principal Welcome Message', description: 'View and preview Principal welcome message settings.' },
  { code: 'principal_welcome.edit', module: 'school', name: 'Edit Principal Welcome Message', description: 'Edit Principal welcome text, circular portrait photo, and metadata.' },
  { code: 'principal_welcome.publish', module: 'school', name: 'Publish Principal Welcome Message', description: 'Publish, unpublish, or activate the Principal welcome section.' },
  { code: 'gtk.view', module: 'gtk', name: 'View GTK Directory', description: 'View Guru & Tenaga Kependidikan profiles and statuses.' },
  { code: 'gtk.create', module: 'gtk', name: 'Create GTK Profiles', description: 'Add new Guru & Tenaga Kependidikan profiles.' },
  { code: 'gtk.edit_own', module: 'gtk', name: 'Edit Own GTK Profile', description: 'Edit own linked GTK profile photo and message for editorial review.' },
  { code: 'gtk.edit_all', module: 'gtk', name: 'Edit All GTK Profiles', description: 'Edit any Guru & Tenaga Kependidikan profile.' },
  { code: 'gtk.delete_own', module: 'gtk', name: 'Delete Own Draft GTK Profile', description: 'Delete own unpublished draft GTK profile.' },
  { code: 'gtk.delete_all', module: 'gtk', name: 'Delete Any GTK Profile', description: 'Archive or delete any GTK profile.' },
  { code: 'gtk.review', module: 'gtk', name: 'Review GTK Submissions & Edits', description: 'Review and approve or reject GTK profile submissions and change requests.' },
  { code: 'gtk.publish', module: 'gtk', name: 'Publish GTK Profiles', description: 'Publish or unpublish GTK profiles on the public website.' },
  { code: 'gtk.manage_order', module: 'gtk', name: 'Manage GTK Display Order', description: 'Reorder GTK profiles and adjust display visibility.' },
  { code: 'gtk.manage_categories', module: 'gtk', name: 'Manage GTK Categories', description: 'Create, edit, and manage Guru & Tenaga Kependidikan categories.' },
  { code: 'alumni.view', module: 'alumni', name: 'View Alumni Memories', description: 'View alumni Chapters & Memories submissions and published items.' },
  { code: 'alumni.review', module: 'alumni', name: 'Moderate Alumni Memories', description: 'Review, edit, or reject alumni memory submissions.' },
  { code: 'alumni.publish', module: 'alumni', name: 'Publish Alumni Memories', description: 'Approve, publish, feature, or archive alumni memories.' },
  { code: 'alumni.delete', module: 'alumni', name: 'Delete Alumni Memories', description: 'Delete or remove alumni memory entries.' },

  // System, Users, RBAC, Audit & Backup
  { code: 'users.read', module: 'system', name: 'View Users', description: 'View administrator and operator accounts.' },
  { code: 'users.create', module: 'system', name: 'Create Users', description: 'Create new CMS user accounts.' },
  { code: 'users.update', module: 'system', name: 'Update Users', description: 'Activate, deactivate, or edit CMS user accounts.' },
  { code: 'roles.read', module: 'system', name: 'View Roles & Permissions', description: 'Inspect system roles and permission matrices.' },
  { code: 'roles.assign', module: 'system', name: 'Assign User Roles', description: 'Modify role assignments and role permission matrices for CMS users.' },
  { code: 'sessions.read', module: 'system', name: 'View Active Sessions', description: 'Inspect active login sessions.' },
  { code: 'sessions.revoke', module: 'system', name: 'Revoke Sessions', description: 'Force terminate login sessions.' },
  { code: 'audit.read', module: 'system', name: 'View Security Audit Logs', description: 'Inspect system audit trail.' },
  { code: 'system.config', module: 'system', name: 'Manage Critical System Config', description: 'Modify critical security and system parameters.' },
  { code: 'backup.manage', module: 'system', name: 'Manage Backup & Restore', description: 'Create, verify, and restore database and media backups.' },
];

const ALL_PERMISSION_CODES = PERMISSION_CATALOG.map((p) => p.code);

export const ROLE_CATALOG: RoleDefinition[] = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Administrator',
    description: 'Full unrestricted access to website, CMS, multimedia, users, RBAC, audit logs, security configuration, and backup/restore.',
    permissions: ALL_PERMISSION_CODES,
  },
  {
    code: 'ADMIN',
    name: 'Administrator',
    description: 'Manages website identity, pages, visual builder, multimedia approvals, school profile, and users without critical system config or backup restore access.',
    permissions: [
      'dashboard.view',
      'website.builder.edit',
      'pages.read',
      'pages.write',
      'pages.publish',
      'menus.manage',
      'settings.read',
      'settings.update',
      'posts.read',
      'posts.create',
      'posts.update',
      'posts.publish',
      'posts.delete',
      'events.manage',
      'gallery.manage',
      'downloads.manage',
      'media.read',
      'media.upload',
      'media.delete',
      'multimedia.view',
      'multimedia.create',
      'multimedia.edit_own',
      'multimedia.edit_all',
      'multimedia.delete_own',
      'multimedia.delete_all',
      'multimedia.review',
      'multimedia.publish',
      'multimedia.manage_order',
      'multimedia.manage_featured',
      'social_media.view',
      'social_media.create',
      'social_media.edit_own',
      'social_media.edit_all',
      'social_media.delete_own',
      'social_media.delete_all',
      'social_media.review',
      'social_media.publish',
      'social_media.manage_order',
      'school_profile.manage',
      'principal_welcome.view',
      'principal_welcome.edit',
      'principal_welcome.publish',
      'gtk.view',
      'gtk.create',
      'gtk.edit_own',
      'gtk.edit_all',
      'gtk.delete_own',
      'gtk.delete_all',
      'gtk.review',
      'gtk.publish',
      'gtk.manage_order',
      'gtk.manage_categories',
      'alumni.view',
      'alumni.review',
      'alumni.publish',
      'alumni.delete',
      'ppdb.read',
      'ppdb.verify',
      'ppdb.manage',
      'complaints.manage_all',
      'users.read',
      'users.create',
      'users.update',
      'roles.read',
      'sessions.read',
      'audit.read',
    ],
  },
  {
    code: 'EDITOR',
    name: 'Content Manager & Editor',
    description: 'Manages, reviews, orders, and publishes news, announcements, events, galleries, YouTube videos, social media showcases, Principal welcome, GTK profiles, and alumni memories without system administrator access.',
    permissions: [
      'dashboard.view',
      'pages.read',
      'posts.read',
      'posts.create',
      'posts.update',
      'posts.publish',
      'events.manage',
      'gallery.manage',
      'downloads.manage',
      'media.read',
      'media.upload',
      'multimedia.view',
      'multimedia.create',
      'multimedia.edit_own',
      'multimedia.edit_all',
      'multimedia.delete_own',
      'multimedia.delete_all',
      'multimedia.review',
      'multimedia.publish',
      'multimedia.manage_order',
      'multimedia.manage_featured',
      'social_media.view',
      'social_media.create',
      'social_media.edit_own',
      'social_media.edit_all',
      'social_media.delete_own',
      'social_media.delete_all',
      'social_media.review',
      'social_media.publish',
      'social_media.manage_order',
      'principal_welcome.view',
      'principal_welcome.edit',
      'principal_welcome.publish',
      'gtk.view',
      'gtk.create',
      'gtk.edit_own',
      'gtk.edit_all',
      'gtk.delete_own',
      'gtk.review',
      'gtk.publish',
      'gtk.manage_order',
      'gtk.manage_categories',
      'alumni.view',
      'alumni.review',
      'alumni.publish',
      'sessions.read',
    ],
  },
  {
    code: 'CONTRIBUTOR',
    name: 'Teacher & Content Contributor',
    description: 'Creates draft news, YouTube videos, and social media links, edits own linked GTK profile for editorial review, and submits content for review; cannot publish directly or change system settings.',
    permissions: [
      'dashboard.view',
      'posts.read',
      'posts.create',
      'media.read',
      'media.upload',
      'multimedia.view',
      'multimedia.create',
      'multimedia.edit_own',
      'multimedia.delete_own',
      'social_media.view',
      'social_media.create',
      'social_media.edit_own',
      'social_media.delete_own',
      'gtk.view',
      'gtk.edit_own',
      'sessions.read',
    ],
  },
  {
    code: 'PPDB_OPERATOR',
    name: 'PPDB / SPMB Operator',
    description: 'Reviews online student admission applications, verifies uploaded documents, and updates registration status.',
    permissions: [
      'dashboard.view',
      'ppdb.read',
      'ppdb.verify',
      'ppdb.manage',
      'sessions.read',
    ],
  },
  {
    code: 'COMPLAINT_HANDLER',
    name: 'Complaint Handler',
    description: 'Accesses and responds strictly to private complaints assigned to them with full audit tracking.',
    permissions: [
      'dashboard.view',
      'complaints.read_assigned',
      'complaints.respond',
      'sessions.read',
    ],
  },
];

export function hasPermission(userPermissions: readonly string[], required: string): boolean {
  return userPermissions.includes(required);
}

export function hasAllPermissions(
  userPermissions: readonly string[],
  required: readonly string[]
): boolean {
  return required.every((perm) => userPermissions.includes(perm));
}

export function hasAnyPermission(
  userPermissions: readonly string[],
  required: readonly string[]
): boolean {
  return required.some((perm) => userPermissions.includes(perm));
}

export function resolvePermissionsForRoles(roles: readonly RoleCode[]): string[] {
  const permSet = new Set<string>();
  for (const roleCode of roles) {
    const def = ROLE_CATALOG.find((r) => r.code === roleCode);
    if (def) {
      for (const perm of def.permissions) {
        permSet.add(perm);
      }
    }
  }
  return Array.from(permSet).sort();
}
