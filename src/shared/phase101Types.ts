export type SchoolStatus = 'NEGERI' | 'SWASTA';

export type ExternalAppPlacement = 'HEADER' | 'DROPDOWN' | 'HOMEPAGE' | 'SECTION' | 'FOOTER';

export type ExternalAppIconKey =
  | 'globe'
  | 'graduation-cap'
  | 'book-open'
  | 'clipboard-check'
  | 'file-spreadsheet'
  | 'laptop'
  | 'library'
  | 'shield-check'
  | 'calendar'
  | 'mail'
  | 'users'
  | 'award';

export type HeroFocalPoint = 'center' | 'left' | 'right' | 'top' | 'bottom';

export const HERO_FOCAL_POINTS: readonly HeroFocalPoint[] = [
  'center',
  'left',
  'right',
  'top',
  'bottom',
] as const;

export function normalizeHeroFocalPoint(value: string | null | undefined): HeroFocalPoint {
  switch (value) {
    case 'left':
    case 'right':
    case 'top':
    case 'bottom':
    case 'center':
      return value;
    default:
      return 'center';
  }
}

export function resolveHeroObjectPosition(focalPoint: HeroFocalPoint | string | null | undefined): string {
  switch (normalizeHeroFocalPoint(focalPoint)) {
    case 'left':
      return 'left center';
    case 'right':
      return 'right center';
    case 'top':
      return 'center top';
    case 'bottom':
      return 'center bottom';
    case 'center':
    default:
      return 'center center';
  }
}

export interface HeroSlideItem {
  id: string;
  mediaId: string | null;
  imageUrl: string | null;
  titleId: string;
  titleEn: string;
  descriptionId: string;
  descriptionEn: string;
  ctaLabelId: string | null;
  ctaLabelEn: string | null;
  ctaUrl: string | null;
  focalPoint: HeroFocalPoint;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicHeroSlide {
  id: string;
  imageUrl: string | null;
  title: string;
  description: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  focalPoint: HeroFocalPoint;
  sortOrder: number;
}

export interface ExternalAppItem {
  id: string;
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  appUrl: string;
  iconKey: ExternalAppIconKey;
  buttonColor: string;
  placement: ExternalAppPlacement;
  sortOrder: number;
  isActive: boolean;
  openInNewTab: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicExternalApp {
  id: string;
  name: string;
  description: string;
  appUrl: string;
  iconKey: ExternalAppIconKey;
  buttonColor: string;
  placement: ExternalAppPlacement;
  sortOrder: number;
  openInNewTab: boolean;
}

export interface PublicNavNode {
  id: string;
  parentId: string | null;
  label: string;
  slugPath: string;
  targetBlank: boolean;
  isExternal: boolean;
  children: PublicNavNode[];
}

export interface BrandingStateResponse {
  logoAssetId: string | null;
  logoUrl: string | null;
  faviconAssetId: string | null;
  faviconUrl: string | null;
  autoFaviconAssetId: string | null;
  autoFaviconUrl: string | null;
  customFaviconAssetId: string | null;
  customFaviconUrl: string | null;
  useCustomFavicon: boolean;
  brandingVersion: string;
}
