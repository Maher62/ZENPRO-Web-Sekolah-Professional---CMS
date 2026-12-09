export type WhatsAppChannelCode = 'GENERAL' | 'PPDB' | 'ADMINISTRATION';

export interface WhatsAppChannelItem {
  id: string;
  channelCode: WhatsAppChannelCode;
  labelId: string;
  labelEn: string;
  label: string;
  phoneNumberE164: string | null;
  defaultMessageId: string | null;
  defaultMessageEn: string | null;
  defaultMessage: string | null;
  isActive: boolean;
  waUrl: string | null;
}

export interface SocialMediaLinkItem {
  id: string;
  platform: string;
  label: string;
  url: string | null;
  isVisible: boolean;
  sortOrder: number;
}

export interface PublicChannelsPayload {
  whatsapp: WhatsAppChannelItem[];
  socialLinks: SocialMediaLinkItem[];
  map: {
    latitude: number | null;
    longitude: number | null;
  };
}

export interface PublicSearchResult {
  query: string;
  locale: 'id' | 'en';
  totalCount: number;
  posts: Array<{
    id: string;
    postType: string;
    slug: string;
    title: string;
    excerpt: string;
    publishedAt: string | null;
  }>;
  pages: Array<{
    id: string;
    slug: string;
    title: string;
  }>;
  studyPrograms: Array<{
    id: string;
    code: string;
    slug: string;
    name: string;
    summary: string;
  }>;
  facilities: Array<{
    id: string;
    slug: string;
    name: string;
    description: string;
  }>;
  staff: Array<{
    id: string;
    staffType: 'TEACHER' | 'STAFF';
    fullName: string;
    positionName: string | null;
    department: string | null;
  }>;
}

export type PpdbApplicationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'DOCUMENTS_INCOMPLETE'
  | 'VERIFIED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WAITLISTED';

export type DocumentVerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AdmissionTrackItem {
  id: string;
  periodId: string;
  code: string;
  nameId: string;
  nameEn: string;
  description: string | null;
  quota: number | null;
}

export interface AdmissionRequirementItem {
  id: string;
  periodId: string;
  code: string;
  labelId: string;
  labelEn: string;
  isRequired: boolean;
  allowedMime: string | null;
  maxSizeKb: number | null;
}

export interface AdmissionAnnouncementItem {
  id: string;
  periodId: string;
  titleId: string;
  titleEn: string;
  bodyId: string;
  bodyEn: string;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
}

export interface AdmissionPeriodItem {
  id: string;
  academicYear: string;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  tracks: AdmissionTrackItem[];
  requirements: AdmissionRequirementItem[];
  announcements: AdmissionAnnouncementItem[];
  applicationCount?: number;
}

export interface PublicPpdbOverview {
  isOpen: boolean;
  activePeriod: {
    id: string;
    academicYear: string;
    name: string;
    startDate: string;
    endDate: string;
  } | null;
  tracks: Array<{
    id: string;
    code: string;
    name: string;
    description: string | null;
    quota: number | null;
  }>;
  requirements: Array<{
    id: string;
    code: string;
    label: string;
    isRequired: boolean;
    allowedMime: string | null;
    maxSizeKb: number | null;
  }>;
  studyPrograms: Array<{
    id: string;
    code: string;
    name: string;
    summary: string;
  }>;
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    publishedAt: string | null;
  }>;
}

export interface PpdbSubmissionReceipt {
  applicationId: string;
  registrationNumber: string;
  accessCode: string;
  status: PpdbApplicationStatus;
  submittedAt: string;
  periodName: string;
  trackName: string;
  studyProgramName: string;
}

export interface PublicPpdbStatusResult {
  registrationNumber: string;
  maskedApplicantName: string;
  periodName: string;
  academicYear: string;
  trackName: string;
  studyProgramName: string;
  status: PpdbApplicationStatus;
  submittedAt: string | null;
  updatedAt: string;
  documents: Array<{
    id: string;
    requirementCode: string;
    originalName: string;
    verificationStatus: DocumentVerificationStatus;
    reviewerNote: string | null;
    uploadedAt: string;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }>;
}

export interface AdminPpdbApplicationListItem {
  id: string;
  registrationNumber: string;
  status: PpdbApplicationStatus;
  submittedAt: string | null;
  updatedAt: string;
  periodId: string;
  periodName: string;
  academicYear: string;
  trackId: string;
  trackName: string;
  studyProgramId: string;
  studyProgramCode: string;
  studyProgramName: string;
  applicantName: string;
  nisn: string | null;
  originSchool: string | null;
  phone: string | null;
  documentCount: number;
  approvedDocumentCount: number;
}

export interface AdminPpdbApplicationDetail {
  id: string;
  registrationNumber: string;
  status: PpdbApplicationStatus;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  period: { id: string; name: string; academicYear: string };
  track: { id: string; code: string; nameId: string };
  studyProgram: { id: string; code: string; nameId: string };
  applicant: {
    id: string;
    fullName: string;
    nikMasked: string;
    nisn: string | null;
    birthPlace: string | null;
    birthDate: string | null;
    gender: string | null;
    originSchool: string | null;
    phone: string | null;
    email: string | null;
  };
  address: {
    street: string | null;
    village: string | null;
    district: string | null;
    city: string | null;
    province: string | null;
    postalCode: string | null;
  } | null;
  guardian: {
    relationType: string;
    fullName: string;
    phone: string | null;
    occupation: string | null;
  } | null;
  documents: Array<{
    id: string;
    requirementCode: string;
    mediaAssetId: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    verificationStatus: DocumentVerificationStatus;
    reviewerNote: string | null;
    uploadedAt: string;
  }>;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    changedByName: string | null;
    note: string | null;
    createdAt: string;
  }>;
}
