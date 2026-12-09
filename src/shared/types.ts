export type Locale = 'id' | 'en';

export type RoleCode =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'EDITOR'
  | 'CONTRIBUTOR'
  | 'PPDB_OPERATOR'
  | 'COMPLAINT_HANDLER';

export interface SchoolIdentity {
  id: string;
  schoolName: string;
  shortName: string | null;
  npsn: string;
  educationLevel: string;
  schoolStatus: 'NEGERI' | 'SWASTA';
  accreditation: string | null;
  streetAddress: string | null;
  rtRw: string | null;
  village: string | null;
  district: string | null;
  city: string;
  province: string;
  country: string;
  postalCode: string | null;
  phone: string | null;
  whatsappPrimary: string | null;
  email: string | null;
  websiteUrl: string | null;
  establishedYear: number | null;
  principalName: string | null;
  foundationName: string | null;
  logoAssetId: string | null;
  logoUrl: string | null;
  faviconAssetId: string | null;
  faviconUrl: string | null;
  autoFaviconAssetId: string | null;
  autoFaviconUrl: string | null;
  customFaviconAssetId: string | null;
  customFaviconUrl: string | null;
  useCustomFavicon: boolean;
  setupCompleted: boolean;
  brandingVersion: string;
  updatedAt: string;
}

export interface WebsiteSettings {
  id: string;
  defaultLocale: Locale;
  supportedLocales: Locale[];
  primaryColor: string;
  accentColor: string;
  siteTitleId: string;
  siteTitleEn: string;
  taglineId: string;
  taglineEn: string;
  metaDescriptionId: string;
  metaDescriptionEn: string;
  footerNoteId: string | null;
  footerNoteEn: string | null;
  schoolCopyright: string | null;
  maintenanceMode: boolean;
  updatedAt: string;
}

export interface PublicIdentityPayload {
  school: SchoolIdentity;
  website: WebsiteSettings;
  phase: {
    current: number;
    label: string;
    modulesReady: string[];
  };
  developerCredit: {
    productName: string;
    productIdentity: string;
    tagline: string;
    copyright: string;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  roles: RoleCode[];
  permissions: string[];
}

export interface AuthMeResponse {
  user: AuthUser;
  csrfToken: string;
  session: {
    id: string;
    expiresAt: string;
    lastActiveAt: string;
  };
}

export interface BootstrapStatusResponse {
  initialized: boolean;
  allowFirstRunSetup: boolean;
  schoolName: string;
  npsn: string;
  logoUrl?: string | null;
  setupCompleted?: boolean;
}

export interface AdminOverviewResponse {
  databaseEngine: 'postgresql' | 'pglite';
  maintenanceMode?: boolean;
  counts: {
    users: number;
    activeUsers: number;
    roles: number;
    permissions: number;
    activeSessions: number;
    auditLogs: number;
    sitePages: number;
    posts: number;
    pendingApprovalPosts: number;
    events: number;
    applications: number;
    complaints: number;
    mediaAssets: number;
    downloadDocuments: number;
  };
  analytics?: {
    todayViews: number;
    last7DaysViews: number;
    totalViews: number;
    idViews: number;
    enViews: number;
    topPaths: Array<{ path: string; views: number }>;
    dailySeries: Array<{ date: string; views: number }>;
  };
  recentAuditLogs: AuditLogEntry[];
  schemaTablesCount: number;
}

export interface UserListItem {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  failedAttempts: number;
  createdAt: string;
  roles: RoleCode[];
}

export interface RoleDetail {
  id: string;
  code: RoleCode;
  name: string;
  description: string;
  isSystem: boolean;
  userCount: number;
  permissions: Array<{
    id: string;
    code: string;
    module: string;
    name: string;
  }>;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  status: string;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SessionListItem {
  id: string;
  userId: string;
  userEmail: string;
  userFullName: string;
  ipAddress: string | null;
  userAgent: string | null;
  expiresAt: string;
  lastActiveAt: string;
  createdAt: string;
  isCurrent: boolean;
}
