import {
  HERO_FOCAL_POINTS,
  normalizeHeroFocalPoint,
  resolveHeroObjectPosition,
  type HeroFocalPoint,
} from './phase101Types';

export type ProfileFocalPoint = HeroFocalPoint;
export const PROFILE_FOCAL_POINTS = HERO_FOCAL_POINTS;

export const PROFILE_FOCAL_POINT_LABELS: Record<ProfileFocalPoint, string> = {
  top: 'Atas Tengah (Disarankan untuk Wajah)',
  center: 'Tengah',
  left: 'Kiri Tengah',
  right: 'Kanan Tengah',
  bottom: 'Bawah Tengah',
};

export function normalizeProfileFocalPoint(value: string | null | undefined): ProfileFocalPoint {
  if (!value) return 'top';
  return normalizeHeroFocalPoint(value);
}

export function resolveProfileObjectPosition(value: string | null | undefined): string {
  return resolveHeroObjectPosition(normalizeProfileFocalPoint(value));
}

export type EditorialStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
export type GtkChangeStatus = 'NONE' | 'PENDING_REVIEW' | 'REJECTED';
export type GtkStaffType = 'TEACHER' | 'STAFF';

export const ALUMNI_CATEGORIES = [
  'Pesan dan Kesan',
  'Kenangan Sekolah',
  'Harapan untuk Sekolah',
  'Doa untuk Almamater',
  'Ucapan Terima Kasih',
  'Cerita Perjalanan',
  'Bebas / Lainnya',
] as const;

export type AlumniCategory = (typeof ALUMNI_CATEGORIES)[number];

export interface PrincipalWelcomeDetail {
  id: string;
  sectionKey: 'PRINCIPAL_MESSAGE';
  principalName: string;
  personTitle: string;
  titleId: string;
  contentId: string;
  titleEn: string;
  contentEn: string;
  closingSignature: string | null;
  mediaId: string | null;
  photoUrl: string | null;
  photoFocalPoint: ProfileFocalPoint;
  status: EditorialStatus;
  isActive: boolean;
  displayOrder: number;
  rejectionReason: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PublicPrincipalWelcome {
  principalName: string;
  personTitle: string;
  title: string;
  content: string;
  closingSignature: string | null;
  photoUrl: string | null;
  photoFocalPoint: ProfileFocalPoint;
}

export interface GtkCategoryItem {
  id: string;
  code: string;
  nameId: string;
  nameEn: string;
  staffType: GtkStaffType;
  isActive: boolean;
  sortOrder: number;
  profilesCount: number;
}

export interface GtkPendingChanges {
  fullName?: string;
  positionId?: string | null;
  department?: string | null;
  subjectArea?: string | null;
  photoMediaId?: string | null;
  photoFocalPoint?: ProfileFocalPoint;
  bioId?: string | null;
  bioEn?: string | null;
  messageId?: string | null;
  messageEn?: string | null;
  submittedAt?: string;
  submittedByEmail?: string | null;
}

export interface GtkProfileItem {
  id: string;
  staffType: GtkStaffType;
  fullName: string;
  positionId: string | null;
  positionNameId: string | null;
  positionNameEn: string | null;
  userId: string | null;
  linkedUserEmail: string | null;
  department: string | null;
  subjectArea: string | null;
  nip: string | null;
  nuptk: string | null;
  photoMediaId: string | null;
  photoUrl: string | null;
  photoFocalPoint: ProfileFocalPoint;
  bioId: string | null;
  bioEn: string | null;
  messageId: string | null;
  messageEn: string | null;
  status: EditorialStatus;
  isActive: boolean;
  isVisible: boolean;
  sortOrder: number;
  changeStatus: GtkChangeStatus;
  pendingChanges: GtkPendingChanges | null;
  pendingPhotoUrl: string | null;
  rejectionReason: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PublicGtkProfile {
  id: string;
  staffType: GtkStaffType;
  fullName: string;
  positionName: string | null;
  department: string | null;
  subjectArea: string | null;
  bio: string | null;
  message: string | null;
  photoUrl: string | null;
  photoFocalPoint: ProfileFocalPoint;
}

export interface AlumniMemoryItem {
  id: string;
  alumniName: string;
  photoMediaId: string | null;
  photoUrl: string | null;
  photoFocalPoint: ProfileFocalPoint;
  batchYear: number;
  graduationYear: number | null;
  category: string;
  message: string;
  sourceChannel: 'PUBLIC_FORM' | 'CMS_ADMIN';
  status: EditorialStatus;
  moderationNote: string | null;
  isVisible: boolean;
  isFeatured: boolean;
  displayOrder: number;
  reviewerEmail: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAlumniMemory {
  id: string;
  alumniName: string;
  photoUrl: string | null;
  photoFocalPoint: ProfileFocalPoint;
  batchYear: number;
  graduationYear: number | null;
  category: string;
  message: string;
  isFeatured: boolean;
  publishedAt: string | null;
}

export function getProfileInitials(name: string | null | undefined): string {
  const cleaned = String(name || '')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim();
  if (!cleaned) return 'AL';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function sanitizePlainText(raw: string | null | undefined, maxLength = 2000): string {
  return String(raw || '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLength);
}

export function isValidAlumniYear(year: number): boolean {
  const currentYear = new Date().getFullYear();
  return Number.isInteger(year) && year >= 1950 && year <= currentYear + 1;
}

export interface AlumniSubmissionValidationInput {
  alumniName: unknown;
  batchYear: unknown;
  graduationYear?: unknown;
  category?: unknown;
  message: unknown;
  honeypot?: unknown;
  photoFocalPoint?: unknown;
}

export type AlumniSubmissionValidationResult =
  | {
      valid: true;
      data: {
        alumniName: string;
        batchYear: number;
        graduationYear: number | null;
        category: string;
        message: string;
        photoFocalPoint: ProfileFocalPoint;
      };
    }
  | {
      valid: false;
      code: 'SPAM_DETECTED' | 'VALIDATION_ERROR';
      reason: string;
    };

export function validateAlumniSubmissionInput(
  input: AlumniSubmissionValidationInput
): AlumniSubmissionValidationResult {
  if (typeof input.honeypot === 'string' && input.honeypot.trim().length > 0) {
    return {
      valid: false,
      code: 'SPAM_DETECTED',
      reason: 'Permintaan tidak dapat diproses.',
    };
  }

  const alumniName = sanitizePlainText(String(input.alumniName || ''), 120);
  if (alumniName.length < 2) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      reason: 'Nama alumni wajib diisi minimal 2 karakter.',
    };
  }

  const batchYear = Number.parseInt(String(input.batchYear ?? ''), 10);
  if (!isValidAlumniYear(batchYear)) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      reason: 'Tahun angkatan tidak valid (gunakan 4 digit tahun, misal 2019).',
    };
  }

  let graduationYear: number | null = null;
  if (input.graduationYear !== undefined && input.graduationYear !== null && String(input.graduationYear).trim() !== '') {
    const parsedGrad = Number.parseInt(String(input.graduationYear), 10);
    if (!isValidAlumniYear(parsedGrad)) {
      return {
        valid: false,
        code: 'VALIDATION_ERROR',
        reason: 'Tahun kelulusan tidak valid.',
      };
    }
    if (parsedGrad < batchYear) {
      return {
        valid: false,
        code: 'VALIDATION_ERROR',
        reason: 'Tahun kelulusan tidak boleh lebih awal dari tahun angkatan.',
      };
    }
    graduationYear = parsedGrad;
  }

  const rawCategory = sanitizePlainText(String(input.category || ''), 80);
  const category = (ALUMNI_CATEGORIES as readonly string[]).includes(rawCategory)
    ? rawCategory
    : 'Pesan dan Kesan';

  const message = sanitizePlainText(String(input.message || ''), 1500);
  if (message.length < 10) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      reason: 'Isi pesan atau kenangan wajib diisi minimal 10 karakter.',
    };
  }

  return {
    valid: true,
    data: {
      alumniName,
      batchYear,
      graduationYear,
      category,
      message,
      photoFocalPoint: normalizeProfileFocalPoint(
        typeof input.photoFocalPoint === 'string' ? input.photoFocalPoint : 'top'
      ),
    },
  };
}
