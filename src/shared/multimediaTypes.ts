export type MultimediaStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'ARCHIVED';

export const MULTIMEDIA_STATUS_VALUES: readonly MultimediaStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'PUBLISHED',
  'REJECTED',
  'ARCHIVED',
] as const;

export type SocialPlatform = 'INSTAGRAM' | 'FACEBOOK' | 'TIKTOK' | 'X';

export const SOCIAL_PLATFORM_VALUES: readonly SocialPlatform[] = [
  'INSTAGRAM',
  'FACEBOOK',
  'TIKTOK',
  'X',
] as const;

export type SocialContentType = 'POST' | 'REEL' | 'VIDEO' | 'SHORT';

export interface YouTubeParsedUrl {
  platform: 'YOUTUBE';
  videoId: string;
  contentType: 'VIDEO' | 'SHORT';
  canonicalUrl: string;
  embedUrl: string;
  defaultThumbnailUrl: string;
}

export interface SocialParsedUrl {
  platform: SocialPlatform;
  contentType: SocialContentType;
  canonicalUrl: string;
  embedUrl: string | null;
  externalId: string | null;
  platformLabel: string;
  supportsIframeEmbed: boolean;
}

export interface YouTubePreviewResponse {
  valid: true;
  videoId: string;
  contentType: 'VIDEO' | 'SHORT';
  canonicalUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  suggestedTitle: string;
  authorName: string | null;
  embedAvailable: boolean;
  metadataStatus: 'OEMBED_VERIFIED' | 'FALLBACK_BASIC';
  fallbackNotice: string | null;
}

export interface SocialPreviewResponse {
  valid: true;
  platform: SocialPlatform;
  platformLabel: string;
  contentType: SocialContentType;
  canonicalUrl: string;
  embedUrl: string | null;
  externalId: string | null;
  suggestedTitle: string;
  suggestedCaption: string;
  authorName: string | null;
  thumbnailUrl: string | null;
  embedAvailable: boolean;
  metadataStatus: 'OEMBED_VERIFIED' | 'OFFICIAL_EMBED_READY' | 'FALLBACK_ONLY';
  fallbackNotice: string | null;
}

export interface MultimediaVideoItem {
  id: string;
  title: string;
  description: string;
  youtubeUrl: string;
  videoId: string;
  embedUrl: string;
  thumbnailUrl: string | null;
  category: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  status: MultimediaStatus;
  rejectionReason: string | null;
  publishedAt: string | null;
  displayOrder: number;
  isFeatured: boolean;
  isVisible: boolean;
  embedAvailable: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PublicMultimediaVideo {
  id: string;
  title: string;
  description: string;
  youtubeUrl: string;
  videoId: string;
  embedUrl: string;
  thumbnailUrl: string | null;
  category: string;
  authorName: string | null;
  publishedAt: string | null;
  displayOrder: number;
  isFeatured: boolean;
  embedAvailable: boolean;
}

export interface SocialMediaPostItem {
  id: string;
  platform: SocialPlatform;
  platformLabel: string;
  contentType: SocialContentType;
  originalUrl: string;
  embedUrl: string | null;
  title: string;
  caption: string;
  thumbnailUrl: string | null;
  category: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  status: MultimediaStatus;
  rejectionReason: string | null;
  publishedAt: string | null;
  displayOrder: number;
  isFeatured: boolean;
  isVisible: boolean;
  embedAvailable: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSocialMediaPost {
  id: string;
  platform: SocialPlatform;
  platformLabel: string;
  contentType: SocialContentType;
  originalUrl: string;
  embedUrl: string | null;
  title: string;
  caption: string;
  thumbnailUrl: string | null;
  category: string;
  authorName: string | null;
  publishedAt: string | null;
  displayOrder: number;
  isFeatured: boolean;
  embedAvailable: boolean;
}

export const SOCIAL_PLATFORM_LABELS: Record<SocialPlatform, string> = {
  INSTAGRAM: 'Instagram',
  FACEBOOK: 'Facebook',
  TIKTOK: 'TikTok',
  X: 'X (Twitter)',
};
