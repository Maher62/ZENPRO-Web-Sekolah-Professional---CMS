export interface EventCategoryItem {
  id: string;
  slug: string;
  nameId: string;
  nameEn: string;
  color: string;
}

export interface PublicEventItem {
  id: string;
  slug: string;
  categoryName: string | null;
  categoryColor: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
}

export interface AdminEventItem {
  id: string;
  slug: string;
  categoryId: string | null;
  categoryName: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  titleId: string;
  descriptionId: string;
  titleEn: string;
  descriptionEn: string;
  updatedAt: string;
}

export interface AcademicCalendarItem {
  id: string;
  academicYear: string;
  titleId: string;
  titleEn: string | null;
  title: string;
  startDate: string;
  endDate: string;
  isPublished: boolean;
}

export interface GalleryItemEntry {
  id: string;
  mediaId: string | null;
  imageUrl: string | null;
  youtubeUrl: string | null;
  youtubeVideoId: string | null;
  captionId: string | null;
  captionEn: string | null;
  caption: string | null;
  sortOrder: number;
}

export interface PublicGalleryAlbum {
  id: string;
  slug: string;
  galleryType: 'PHOTO' | 'VIDEO';
  category: string | null;
  title: string;
  description: string | null;
  items: GalleryItemEntry[];
}

export interface AdminGalleryAlbum {
  id: string;
  slug: string;
  galleryType: 'PHOTO' | 'VIDEO';
  category: string | null;
  isVisible: boolean;
  titleId: string;
  descriptionId: string | null;
  titleEn: string;
  descriptionEn: string | null;
  items: GalleryItemEntry[];
  updatedAt: string;
}

export interface DownloadCategoryItem {
  id: string;
  slug: string;
  nameId: string;
  nameEn: string;
}

export interface PublicDownloadItem {
  id: string;
  categoryId: string;
  categoryName: string;
  title: string;
  description: string | null;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  publishedAt: string | null;
  downloadUrl: string;
}

export interface AdminDownloadItem {
  id: string;
  categoryId: string;
  categoryName: string;
  mediaAssetId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  titleId: string;
  titleEn: string | null;
  descriptionId: string | null;
  descriptionEn: string | null;
  isApproved: boolean;
  isActive: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export type ComplaintStatus = 'SUBMITTED' | 'IN_REVIEW' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export interface ComplaintCategoryItem {
  id: string;
  slug: string;
  nameId: string;
  nameEn: string;
}

export interface ComplaintReceipt {
  complaintId: string;
  ticketCode: string;
  accessSecret: string;
  status: ComplaintStatus;
  createdAt: string;
}

export interface PublicComplaintTrackResult {
  ticketCode: string;
  categoryName: string;
  subject: string;
  description: string;
  status: ComplaintStatus;
  createdAt: string;
  updatedAt: string;
  attachments: Array<{
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  messages: Array<{
    id: string;
    senderType: 'REPORTER' | 'STAFF';
    message: string;
    createdAt: string;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }>;
}

export interface AdminComplaintListItem {
  id: string;
  ticketCode: string;
  categoryId: string;
  categoryName: string;
  subject: string;
  reporterName: string | null;
  status: ComplaintStatus;
  assignedToId: string | null;
  assignedToName: string | null;
  messageCount: number;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminComplaintDetail {
  id: string;
  ticketCode: string;
  category: { id: string; slug: string; nameId: string };
  subject: string;
  description: string;
  reporterName: string | null;
  reporterContact: string | null;
  status: ComplaintStatus;
  assignedTo: { id: string; fullName: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
  attachments: Array<{
    id: string;
    mediaAssetId: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }>;
  messages: Array<{
    id: string;
    senderType: 'REPORTER' | 'STAFF';
    senderName: string | null;
    message: string;
    createdAt: string;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    actorName: string | null;
    note: string | null;
    createdAt: string;
  }>;
}

export interface SystemReadinessCheck {
  key: string;
  label: string;
  status: 'PASS' | 'WARN';
  detail: string;
}

export interface SystemReadinessPayload {
  generatedAt: string;
  databaseEngine: string;
  seo: {
    robotsTxtPath: string;
    sitemapXmlPath: string;
    publishedPostsCount: number;
    publishedPagesCount: number;
    indexedPublicUrlsEstimate: number;
  };
  securityChecks: SystemReadinessCheck[];
  counts: {
    events: number;
    galleries: number;
    approvedDownloads: number;
    complaints: number;
    applications: number;
    auditLogs: number;
  };
}

export interface BackupVerificationResult {
  valid: boolean;
  reason?: string;
  exportedAt?: string;
  schoolName?: string;
  npsn?: string;
  checksumSha256?: string;
  tableCounts?: Record<string, number>;
}

export interface VisitorAnalyticsSummary {
  todayViews: number;
  last7DaysViews: number;
  totalViews: number;
  idViews: number;
  enViews: number;
  topPaths: Array<{ path: string; views: number }>;
  dailySeries: Array<{ date: string; views: number }>;
}

export interface SystemDiagnosticsPayload {
  generatedAt: string;
  maintenanceMode: boolean;
  runtime: {
    nodeVersion: string;
    nodeEnv: string;
    uptimeSeconds: number;
    memoryRssMb: number;
    databaseEngine: string;
  };
  storage: {
    driver: string;
    rootPath: string;
    publicFiles: number;
    privateFiles: number;
    totalBytes: number;
    s3Configured: boolean;
  };
  analytics: VisitorAnalyticsSummary;
  deploymentChecks: Array<{
    key: string;
    label: string;
    status: 'READY' | 'ACTION_NEEDED';
    detail: string;
  }>;
}

export interface BackupRestoreResult {
  mode: 'DRY_RUN' | 'APPLY';
  applied: boolean;
  schoolName: string;
  npsn: string;
  checksumSha256: string;
  summary: Record<string, number>;
  preservedNote: string;
  restoredAt?: string;
}

export interface TranslationAuditModuleStat {
  key: string;
  label: string;
  adminPath: string;
  totalItems: number;
  englishReadyCount: number;
  missingOrDraftCount: number;
  coveragePercent: number;
}

export interface TranslationIncompleteItem {
  moduleKey: string;
  moduleLabel: string;
  id: string;
  titleId: string;
  englishStatus: 'MISSING' | 'DRAFT';
  adminPath: string;
}

export interface TranslationAuditPayload {
  generatedAt: string;
  overallTotal: number;
  overallEnglishReady: number;
  overallCoveragePercent: number;
  modules: TranslationAuditModuleStat[];
  incompleteItems: TranslationIncompleteItem[];
}

