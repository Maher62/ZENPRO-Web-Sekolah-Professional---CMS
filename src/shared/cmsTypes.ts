import type { BuilderBlock } from './builderSchema';
import type { PublicMultimediaVideo, PublicSocialMediaPost } from './multimediaTypes';
import type { PublicExternalApp, PublicHeroSlide, PublicNavNode } from './phase101Types';
import type {
  PublicAlumniMemory,
  PublicGtkProfile,
  PublicPrincipalWelcome,
} from './phase102bTypes';
import type { Locale } from './types';

export interface MediaAssetItem {
  id: string;
  storageDriver: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string | null;
  altTextId: string | null;
  altTextEn: string | null;
  publicUrl: string | null;
  createdAt: string;
}

export type PostStatus = 'DRAFT' | 'PENDING_REVIEW' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';
export type PostType = 'NEWS' | 'ARTICLE' | 'ANNOUNCEMENT';
export type TranslationStatus = 'MISSING' | 'DRAFT' | 'PUBLISHED';

export interface PostCategoryItem {
  id: string;
  slug: string;
  nameId: string;
  nameEn: string;
}

export interface PostTranslationPayload {
  locale: Locale;
  title: string;
  excerpt: string;
  paragraphs: string[];
  seoTitle: string;
  seoDescription: string;
  translationStatus: 'DRAFT' | 'PUBLISHED';
}

export interface PostListItem {
  id: string;
  postType: PostType;
  slug: string;
  status: PostStatus;
  categoryId: string | null;
  categoryNameId: string | null;
  categoryNameEn: string | null;
  featuredMediaId: string | null;
  featuredImageUrl: string | null;
  authorEmail: string | null;
  titleId: string;
  titleEn: string;
  translationStatusId: TranslationStatus;
  translationStatusEn: TranslationStatus;
  tags: string[];
  scheduledAt: string | null;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PostDetail extends PostListItem {
  translations: {
    id: PostTranslationPayload;
    en: PostTranslationPayload;
  };
  approvals: Array<{
    id: string;
    decision: string;
    notes: string | null;
    reviewerEmail: string | null;
    createdAt: string;
  }>;
}

export interface SitePageItem {
  id: string;
  slug: string;
  templateCode: string;
  status: 'DRAFT' | 'PUBLISHED';
  isHomepage: boolean;
  titleId: string;
  titleEn: string;
  translationStatusId: TranslationStatus;
  translationStatusEn: TranslationStatus;
  sectionsCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

export interface SitePageDetail extends SitePageItem {
  seoTitleId: string;
  seoDescriptionId: string;
  seoTitleEn: string;
  seoDescriptionEn: string;
  sections: BuilderBlock[];
}

export interface PageRevisionItem {
  id: string;
  pageId: string;
  versionNumber: number;
  note: string | null;
  createdByEmail: string | null;
  createdAt: string;
  blocksCount: number;
}

export interface NavItemNode {
  id: string;
  menuId: string;
  parentId: string | null;
  slugPath: string;
  targetBlank: boolean;
  sortOrder: number;
  isVisible: boolean;
  labelId: string;
  labelEn: string;
}

export interface NavMenuDetail {
  id: string;
  code: string;
  location: string;
  items: NavItemNode[];
}

export interface SchoolProfileSection {
  id: string;
  sectionKey: 'HISTORY' | 'VISION_MISSION' | 'PRINCIPAL_MESSAGE';
  status: 'DRAFT' | 'PUBLISHED';
  mediaId: string | null;
  imageUrl: string | null;
  titleId: string;
  contentId: string;
  titleEn: string;
  contentEn: string;
  updatedAt: string;
}

export interface FacilityItem {
  id: string;
  slug: string;
  mediaId: string | null;
  imageUrl: string | null;
  isVisible: boolean;
  sortOrder: number;
  nameId: string;
  descriptionId: string;
  nameEn: string;
  descriptionEn: string;
}

export interface AchievementItem {
  id: string;
  achievedDate: string | null;
  level: string;
  mediaId: string | null;
  imageUrl: string | null;
  isVisible: boolean;
  titleId: string;
  descriptionId: string;
  titleEn: string;
  descriptionEn: string;
}

export interface StaffPositionItem {
  id: string;
  code: string;
  nameId: string;
  nameEn: string;
}

export interface StaffProfileItem {
  id: string;
  staffType: 'TEACHER' | 'STAFF';
  fullName: string;
  positionId: string | null;
  positionNameId: string | null;
  positionNameEn: string | null;
  department: string | null;
  photoMediaId: string | null;
  photoUrl: string | null;
  bioId: string | null;
  bioEn: string | null;
  isVisible: boolean;
  sortOrder: number;
}

export interface StudyProgramItem {
  id: string;
  code: string;
  slug: string;
  coverMediaId: string | null;
  coverImageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  nameId: string;
  summaryId: string;
  descriptionId: string;
  nameEn: string;
  summaryEn: string;
  descriptionEn: string;
}

export interface PublicCmsBundle {
  locale: Locale;
  posts: Array<{
    id: string;
    postType: PostType;
    slug: string;
    title: string;
    excerpt: string;
    paragraphs: string[];
    categoryName: string | null;
    featuredImageUrl: string | null;
    publishedAt: string | null;
    usedFallback: boolean;
  }>;
  profiles: Array<{
    sectionKey: string;
    title: string;
    content: string;
    imageUrl: string | null;
  }>;
  facilities: Array<{
    id: string;
    slug: string;
    name: string;
    description: string;
    imageUrl: string | null;
  }>;
  achievements: Array<{
    id: string;
    title: string;
    description: string;
    level: string;
    achievedDate: string | null;
    imageUrl: string | null;
  }>;
  staff: PublicGtkProfile[];
  principalWelcome: PublicPrincipalWelcome | null;
  alumniMemories: PublicAlumniMemory[];
  studyPrograms: Array<{
    id: string;
    code: string;
    slug: string;
    name: string;
    summary: string;
    description: string;
    coverImageUrl: string | null;
  }>;
  navigation: {
    header: PublicNavNode[];
    footer: PublicNavNode[];
    mobile: PublicNavNode[];
    ctaApps: PublicNavNode[];
  };
  heroSlides: PublicHeroSlide[];
  externalApps: PublicExternalApp[];
  videos: PublicMultimediaVideo[];
  socialPosts: PublicSocialMediaPost[];
  homepagePage: {
    id: string;
    slug: string;
    title: string;
    seoTitle: string | null;
    seoDescription: string | null;
    sections: BuilderBlock[];
  } | null;
}
