import { z } from 'zod';
import type { Locale } from './types';

export const SAFE_URL_MESSAGE =
  'URL must be a relative path (/...) or use http:// or https:// (javascript: and data: are forbidden).';

export function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const seg = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') || '';
        return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
      }
      const embedMatch = parsed.pathname.match(/^\/(embed|shorts)\/([A-Za-z0-9_-]{11})/);
      if (embedMatch) return embedMatch[2];
    }
  } catch {
    return null;
  }
  return null;
}

const safeUrlSchema = z
  .string()
  .trim()
  .max(600)
  .refine(isSafeUrl, { message: SAFE_URL_MESSAGE });

const bilingualTextSchema = z.object({
  id: z.string().trim().max(400),
  en: z.string().trim().max(400).default(''),
});

const bilingualLongTextSchema = z.object({
  id: z.string().trim().max(6000),
  en: z.string().trim().max(6000).default(''),
});

export function pickLocalizedText(
  field: { id: string; en?: string } | undefined | null,
  locale: Locale
): string {
  if (!field) return '';
  if (locale === 'en' && field.en && field.en.trim().length > 0) {
    return field.en;
  }
  return field.id || '';
}

export const BLOCK_TYPE_VALUES = [
  'hero_banner',
  'heading',
  'rich_text',
  'image',
  'image_gallery',
  'video_embed',
  'button',
  'news_listing',
  'announcement_listing',
  'event_calendar',
  'study_program_cards',
  'teacher_cards',
  'statistics',
  'contact_info',
  'map',
  'download_section',
  'footer',
  'youtube_featured_video',
  'youtube_video_gallery',
  'social_media_showcase',
  'social_media_featured_post',
  'principal_welcome',
  'gtk_directory',
  'alumni_memories',
] as const;

export type BlockType = (typeof BLOCK_TYPE_VALUES)[number];

export const heroBannerPropsSchema = z.object({
  kicker: bilingualTextSchema,
  headline: bilingualTextSchema,
  subheadline: bilingualLongTextSchema,
  primaryCtaLabel: bilingualTextSchema,
  primaryCtaUrl: safeUrlSchema.default('#identitas'),
  secondaryCtaLabel: bilingualTextSchema,
  secondaryCtaUrl: safeUrlSchema.default('/admin/login'),
  imageUrl: safeUrlSchema.default('/src/assets/images/school_campus_hero_1796722756243.jpg'),
  imageCaption: bilingualTextSchema,
  theme: z.enum(['navy', 'light']).default('navy'),
});

export const headingPropsSchema = z.object({
  level: z.enum(['h1', 'h2', 'h3']).default('h2'),
  text: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  align: z.enum(['left', 'center']).default('left'),
});

export const richTextPropsSchema = z.object({
  title: bilingualTextSchema,
  paragraphsId: z.array(z.string().trim().max(2500)).max(20).default([]),
  paragraphsEn: z.array(z.string().trim().max(2500)).max(20).default([]),
  callout: bilingualTextSchema.optional(),
});

export const imagePropsSchema = z.object({
  imageUrl: safeUrlSchema.default('/src/assets/images/school_lab_facility_1796722758337.jpg'),
  alt: bilingualTextSchema,
  caption: bilingualTextSchema,
  aspectRatio: z.enum(['16:9', '4:3', 'auto']).default('16:9'),
});

export const imageGalleryPropsSchema = z.object({
  title: bilingualTextSchema,
  columns: z.union([z.literal(2), z.literal(3)]).default(3),
  items: z
    .array(
      z.object({
        imageUrl: safeUrlSchema,
        caption: bilingualTextSchema,
      })
    )
    .max(12)
    .default([]),
});

export const videoEmbedPropsSchema = z.object({
  title: bilingualTextSchema,
  youtubeUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || extractYouTubeVideoId(v) !== null, {
      message: 'Please provide a valid YouTube URL or 11-character YouTube video ID.',
    }),
  description: bilingualTextSchema,
});

export const buttonPropsSchema = z.object({
  label: bilingualTextSchema,
  url: safeUrlSchema.default('/id/'),
  variant: z.enum(['primary', 'secondary', 'outline']).default('primary'),
  align: z.enum(['left', 'center']).default('left'),
});

export const newsListingPropsSchema = z.object({
  title: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  limit: z.number().int().min(1).max(12).default(3),
});

export const announcementListingPropsSchema = z.object({
  title: bilingualTextSchema,
  limit: z.number().int().min(1).max(10).default(4),
});

export const eventCalendarPropsSchema = z.object({
  title: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  limit: z.number().int().min(1).max(12).default(4),
});

export const studyProgramCardsPropsSchema = z.object({
  title: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  limit: z.number().int().min(1).max(12).default(6),
});

export const teacherCardsPropsSchema = z.object({
  title: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  staffFilter: z.enum(['ALL', 'TEACHER', 'STAFF']).default('ALL'),
  limit: z.number().int().min(1).max(12).default(6),
});

export const statisticsPropsSchema = z.object({
  title: bilingualTextSchema,
  items: z
    .array(
      z.object({
        value: z.string().trim().min(1).max(40),
        label: bilingualTextSchema,
        note: bilingualTextSchema.optional(),
      })
    )
    .min(1)
    .max(6),
});

export const contactInfoPropsSchema = z.object({
  title: bilingualTextSchema,
  description: bilingualLongTextSchema,
  showAdminLink: z.boolean().default(true),
});

export const mapPropsSchema = z.object({
  title: bilingualTextSchema,
  locationLabel: bilingualTextSchema,
  latitude: z.number().min(-90).max(90).default(-7.4063),
  longitude: z.number().min(-180).max(180).default(112.5789),
  zoom: z.number().int().min(10).max(19).default(15),
});

export const downloadSectionPropsSchema = z.object({
  title: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  limit: z.number().int().min(1).max(12).default(6),
});

export const footerPropsSchema = z.object({
  showNavigation: z.boolean().default(true),
  showLocaleSwitch: z.boolean().default(true),
});

export const youtubeFeaturedVideoPropsSchema = z.object({
  title: bilingualTextSchema,
  description: bilingualLongTextSchema,
  videoIdRef: z.string().trim().max(80).default(''),
  showDescription: z.boolean().default(true),
});

export const youtubeVideoGalleryPropsSchema = z.object({
  title: bilingualTextSchema,
  description: bilingualLongTextSchema,
  limit: z.number().int().min(1).max(12).default(6),
  layout: z.enum(['grid', 'carousel']).default('grid'),
  categoryFilter: z.string().trim().max(80).default(''),
});

export const socialMediaShowcasePropsSchema = z.object({
  title: bilingualTextSchema,
  description: bilingualLongTextSchema,
  limit: z.number().int().min(1).max(12).default(6),
  layout: z.enum(['grid', 'carousel']).default('grid'),
  platformFilter: z.enum(['ALL', 'INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'X']).default('ALL'),
});

export const socialMediaFeaturedPostPropsSchema = z.object({
  title: bilingualTextSchema,
  description: bilingualLongTextSchema,
  postIdRef: z.string().trim().max(80).default(''),
});

export const principalWelcomePropsSchema = z.object({
  titleOverride: bilingualTextSchema,
  subtitleOverride: bilingualTextSchema,
});

export const gtkDirectoryPropsSchema = z.object({
  title: bilingualTextSchema,
  description: bilingualLongTextSchema,
  staffFilter: z.enum(['ALL', 'TEACHER', 'STAFF']).default('ALL'),
  layout: z.enum(['grid', 'carousel']).default('grid'),
  limit: z.number().int().min(1).max(24).default(8),
  showSeeAll: z.boolean().default(true),
});

export const alumniMemoriesPropsSchema = z.object({
  title: bilingualTextSchema,
  subtitle: bilingualTextSchema,
  description: bilingualLongTextSchema,
  layout: z.enum(['grid', 'carousel']).default('grid'),
  limit: z.number().int().min(1).max(24).default(6),
});

export const BLOCK_PROP_SCHEMAS: Record<BlockType, z.ZodTypeAny> = {
  hero_banner: heroBannerPropsSchema,
  heading: headingPropsSchema,
  rich_text: richTextPropsSchema,
  image: imagePropsSchema,
  image_gallery: imageGalleryPropsSchema,
  video_embed: videoEmbedPropsSchema,
  button: buttonPropsSchema,
  news_listing: newsListingPropsSchema,
  announcement_listing: announcementListingPropsSchema,
  event_calendar: eventCalendarPropsSchema,
  study_program_cards: studyProgramCardsPropsSchema,
  teacher_cards: teacherCardsPropsSchema,
  statistics: statisticsPropsSchema,
  contact_info: contactInfoPropsSchema,
  map: mapPropsSchema,
  download_section: downloadSectionPropsSchema,
  footer: footerPropsSchema,
  youtube_featured_video: youtubeFeaturedVideoPropsSchema,
  youtube_video_gallery: youtubeVideoGalleryPropsSchema,
  social_media_showcase: socialMediaShowcasePropsSchema,
  social_media_featured_post: socialMediaFeaturedPostPropsSchema,
  principal_welcome: principalWelcomePropsSchema,
  gtk_directory: gtkDirectoryPropsSchema,
  alumni_memories: alumniMemoriesPropsSchema,
};

export interface BuilderBlock {
  id: string;
  blockType: BlockType;
  isVisible: boolean;
  props: Record<string, unknown>;
}

export const builderBlockSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    blockType: z.enum(BLOCK_TYPE_VALUES),
    isVisible: z.boolean().default(true),
    props: z.record(z.string(), z.unknown()),
  })
  .superRefine((block, ctx) => {
    const schema = BLOCK_PROP_SCHEMAS[block.blockType];
    const result = schema.safeParse(block.props);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['props', ...issue.path],
          message: `${block.blockType}: ${issue.message}`,
        });
      }
    }
  });

export const builderSectionsArraySchema = z.array(builderBlockSchema).max(40);

export interface BlockCatalogEntry {
  type: BlockType;
  category: 'Layout & Media' | 'School Dynamic' | 'Utilities';
  labelId: string;
  labelEn: string;
  description: string;
}

export const BLOCK_CATALOG: BlockCatalogEntry[] = [
  { type: 'hero_banner', category: 'Layout & Media', labelId: 'Hero Banner', labelEn: 'Hero Banner', description: 'Spanduk utama dengan judul, tombol aksi, dan foto kampus.' },
  { type: 'heading', category: 'Layout & Media', labelId: 'Heading', labelEn: 'Heading', description: 'Judul bagian H1/H2/H3 dengan subjudul bilingual.' },
  { type: 'rich_text', category: 'Layout & Media', labelId: 'Rich Text', labelEn: 'Rich Text', description: 'Paragraf artikel terstruktur yang aman dari injeksi HTML.' },
  { type: 'image', category: 'Layout & Media', labelId: 'Image', labelEn: 'Image', description: 'Gambar tunggal dari Media Library dengan keterangan.' },
  { type: 'image_gallery', category: 'Layout & Media', labelId: 'Image Gallery', labelEn: 'Image Gallery', description: 'Grid galeri foto kegiatan sekolah 2–3 kolom.' },
  { type: 'video_embed', category: 'Layout & Media', labelId: 'Video Embed', labelEn: 'Video Embed', description: 'Embed video YouTube tervalidasi.' },
  { type: 'button', category: 'Layout & Media', labelId: 'Button', labelEn: 'Button', description: 'Tombol tautan tervalidasi (primary/secondary/outline).' },
  { type: 'news_listing', category: 'School Dynamic', labelId: 'News Listing', labelEn: 'News Listing', description: 'Daftar berita terbit otomatis dari CMS Berita.' },
  { type: 'announcement_listing', category: 'School Dynamic', labelId: 'Announcement Listing', labelEn: 'Announcement Listing', description: 'Daftar pengumuman resmi yang sudah disetujui.' },
  { type: 'event_calendar', category: 'School Dynamic', labelId: 'Event Calendar', labelEn: 'Event Calendar', description: 'Jadwal agenda dan kegiatan sekolah.' },
  { type: 'study_program_cards', category: 'School Dynamic', labelId: 'Study Program Cards', labelEn: 'Study Program Cards', description: 'Kartu program keahlian vokasi dari database sekolah.' },
  { type: 'teacher_cards', category: 'School Dynamic', labelId: 'Teacher Cards', labelEn: 'Teacher Cards', description: 'Direktori Guru & Tenaga Kependidikan yang dipublikasikan.' },
  { type: 'statistics', category: 'School Dynamic', labelId: 'Statistics', labelEn: 'Statistics', description: 'Angka ringkasan terukur dengan tipografi tabular.' },
  { type: 'contact_info', category: 'Utilities', labelId: 'Contact Information', labelEn: 'Contact Information', description: 'Informasi alamat, telepon, dan email resmi dari Identitas Sekolah.' },
  { type: 'map', category: 'Utilities', labelId: 'Map', labelEn: 'Map', description: 'Peta lokasi kampus sekolah berbasis koordinat tervalidasi.' },
  { type: 'download_section', category: 'Utilities', labelId: 'Download Section', labelEn: 'Download Section', description: 'Daftar dokumen resmi yang telah disetujui untuk diunduh.' },
  { type: 'footer', category: 'Utilities', labelId: 'Footer', labelEn: 'Footer', description: 'Footer resmi sekolah dengan navigasi dan pilihan bahasa.' },
  { type: 'youtube_featured_video', category: 'Layout & Media', labelId: 'YouTube Featured Video', labelEn: 'YouTube Featured Video', description: 'Sorotan satu video YouTube resmi sekolah dari modul Multimedia.' },
  { type: 'youtube_video_gallery', category: 'Layout & Media', labelId: 'YouTube Video Gallery', labelEn: 'YouTube Video Gallery', description: 'Galeri video YouTube kegiatan sekolah dalam tata letak grid atau carousel.' },
  { type: 'social_media_showcase', category: 'School Dynamic', labelId: 'Social Media Showcase', labelEn: 'Social Media Showcase', description: 'Etalase postingan media sosial resmi sekolah (Instagram, Facebook, TikTok, X).' },
  { type: 'social_media_featured_post', category: 'School Dynamic', labelId: 'Social Media Featured Post', labelEn: 'Social Media Featured Post', description: 'Sorotan satu postingan media sosial resmi pilihan dari modul Multimedia.' },
  { type: 'principal_welcome', category: 'School Dynamic', labelId: 'Sambutan Kepala Sekolah', labelEn: 'Principal Welcome', description: 'Section Sambutan Kepala Sekolah dengan foto profil lingkaran otomatis dari CMS.' },
  { type: 'gtk_directory', category: 'School Dynamic', labelId: 'Guru & Tenaga Kependidikan (GTK)', labelEn: 'GTK Directory', description: 'Direktori profil lingkaran Guru & Tendik beserta pesan dan filter kategori.' },
  { type: 'alumni_memories', category: 'School Dynamic', labelId: 'Chapters & Memories Alumni', labelEn: 'Alumni Memories', description: 'Kumpulan kenangan alumni terbit beserta tombol publik Bagikan Kenanganmu.' },
];

export function createDefaultProps(blockType: BlockType): Record<string, unknown> {
  switch (blockType) {
    case 'hero_banner':
      return {
        kicker: { id: 'Portal Resmi Sekolah', en: 'Official School Portal' },
        headline: { id: '', en: '' },
        subheadline: {
          id: 'Pendidikan modern, berkarakter, dan siap menghadapi tantangan masa depan.',
          en: 'Modern education focused on character, excellence, and future readiness.',
        },
        primaryCtaLabel: { id: 'Profil Sekolah', en: 'School Profile' },
        primaryCtaUrl: '#profil',
        secondaryCtaLabel: { id: 'Portal Admin', en: 'Admin Portal' },
        secondaryCtaUrl: '/admin/login',
        imageUrl: '/src/assets/images/school_campus_hero_1796722756243.jpg',
        imageCaption: {
          id: 'Ilustrasi kampus sekolah (ganti melalui Media Library).',
          en: 'Illustrative campus view (replace via Media Library).',
        },
        theme: 'navy',
      };
    case 'heading':
      return {
        level: 'h2',
        text: { id: 'Judul Bagian Halaman', en: 'Page Section Heading' },
        subtitle: {
          id: 'Tambahkan ringkasan singkat mengenai bagian ini.',
          en: 'Add a concise introduction for this section.',
        },
        align: 'left',
      };
    case 'rich_text':
      return {
        title: { id: 'Informasi Sekolah', en: 'School Information' },
        paragraphsId: [
          'Silakan isi paragraf informasi resmi sekolah melalui panel properti Visual Website Builder.',
        ],
        paragraphsEn: [
          'Enter verified institutional copy via the Visual Website Builder properties inspector.',
        ],
        callout: { id: '', en: '' },
      };
    case 'image':
      return {
        imageUrl: '/src/assets/images/school_lab_facility_1796722758337.jpg',
        alt: { id: 'Fasilitas laboratorium sekolah', en: 'School vocational laboratory' },
        caption: {
          id: 'Keterangan gambar dapat diubah melalui panel properti.',
          en: 'Image caption editable in the properties panel.',
        },
        aspectRatio: '16:9',
      };
    case 'image_gallery':
      return {
        title: { id: 'Galeri Dokumentasi', en: 'Documentation Gallery' },
        columns: 2,
        items: [
          {
            imageUrl: '/src/assets/images/school_campus_hero_1796722756243.jpg',
            caption: { id: 'Gedung Utama (Ilustrasi)', en: 'Main Campus (Illustrative)' },
          },
          {
            imageUrl: '/src/assets/images/school_lab_facility_1796722758337.jpg',
            caption: { id: 'Ruang Laboratorium (Ilustrasi)', en: 'Laboratory Room (Illustrative)' },
          },
        ],
      };
    case 'video_embed':
      return {
        title: { id: 'Video Profil Sekolah', en: 'School Profile Video' },
        youtubeUrl: '',
        description: {
          id: 'Masukkan tautan YouTube resmi sekolah pada panel properti.',
          en: 'Paste the official school YouTube URL in the properties panel.',
        },
      };
    case 'button':
      return {
        label: { id: 'Pelajari Lebih Lanjut', en: 'Learn More' },
        url: '/id/',
        variant: 'primary',
        align: 'left',
      };
    case 'news_listing':
      return {
        title: { id: 'Berita & Kegiatan Terbaru', en: 'Latest News & Activities' },
        subtitle: {
          id: 'Berita resmi yang telah disetujui dan diterbitkan oleh tim redaksi sekolah.',
          en: 'Official school stories approved and published by the editorial team.',
        },
        limit: 3,
      };
    case 'announcement_listing':
      return {
        title: { id: 'Pengumuman Resmi', en: 'Official Announcements' },
        limit: 4,
      };
    case 'event_calendar':
      return {
        title: { id: 'Agenda & Kalender Sekolah', en: 'School Events & Calendar' },
        subtitle: {
          id: 'Jadwal kegiatan akademik dan non-akademik mendatang.',
          en: 'Upcoming academic and school community schedule.',
        },
        limit: 4,
      };
    case 'study_program_cards':
      return {
        title: { id: 'Program Keahlian', en: 'Vocational Study Programs' },
        subtitle: {
          id: 'Kompetensi keahlian aktif yang dikelola melalui modul Akademik CMS.',
          en: 'Active vocational study programs managed via the Academic CMS.',
        },
        limit: 6,
      };
    case 'teacher_cards':
      return {
        title: { id: 'Guru & Tenaga Kependidikan', en: 'Teachers & Staff (GTK)' },
        subtitle: {
          id: 'Pendidik dan tenaga kependidikan yang telah dipublikasikan administrator.',
          en: 'Published faculty and school administrative staff.',
        },
        staffFilter: 'ALL',
        limit: 6,
      };
    case 'statistics':
      return {
        title: { id: 'Ringkasan Institusi', en: 'Institutional Summary' },
        items: [
          {
            value: 'Terakreditasi',
            label: { id: 'Status Institusi', en: 'Institutional Status' },
            note: { id: 'Sesuai Identitas Sekolah', en: 'Synced with School Settings' },
          },
          {
            value: 'SMK',
            label: { id: 'Jenjang Pendidikan', en: 'Education Level' },
            note: { id: 'Sekolah Menengah Kejuruan', en: 'Vocational High School' },
          },
          {
            value: 'ID / EN',
            label: { id: 'Dukungan Bahasa', en: 'Bilingual Portal' },
            note: { id: 'Bahasa Indonesia & English', en: 'Indonesian & English' },
          },
        ],
      };
    case 'contact_info':
      return {
        title: { id: 'Kontak Resmi Sekolah', en: 'Official School Contact' },
        description: {
          id: 'Seluruh informasi alamat, nomor telepon, dan email bersumber langsung dari pengaturan Identitas Sekolah.',
          en: 'All address, phone, and email details sync directly from School Identity settings.',
        },
        showAdminLink: true,
      };
    case 'map':
      return {
        title: { id: 'Lokasi Sekolah', en: 'School Location' },
        locationLabel: {
          id: 'Krian, Kabupaten Sidoarjo, Jawa Timur',
          en: 'Krian, Sidoarjo Regency, East Java',
        },
        latitude: -7.4063,
        longitude: 112.5789,
        zoom: 15,
      };
    case 'download_section':
      return {
        title: { id: 'Pusat Download Dokumen', en: 'Document Download Center' },
        subtitle: {
          id: 'Dokumen PDF, panduan, dan formulir resmi yang telah disetujui.',
          en: 'Approved official PDFs, guides, and downloadable forms.',
        },
        limit: 6,
      };
    case 'footer':
      return {
        showNavigation: true,
        showLocaleSwitch: true,
      };
    case 'youtube_featured_video':
      return {
        title: { id: 'Video Pilihan Sekolah', en: 'Featured School Video' },
        description: {
          id: 'Cuplikan video kegiatan dan profil sekolah yang telah diterbitkan melalui modul Multimedia.',
          en: 'Featured official school activity and profile video published through the Multimedia module.',
        },
        videoIdRef: '',
        showDescription: true,
      };
    case 'youtube_video_gallery':
      return {
        title: { id: 'Video Sekolah', en: 'School Videos' },
        description: {
          id: 'Dokumentasi video kegiatan belajar, prestasi, dan agenda resmi sekolah.',
          en: 'Video documentation of learning activities, student achievements, and official events.',
        },
        limit: 6,
        layout: 'grid',
        categoryFilter: '',
      };
    case 'social_media_showcase':
      return {
        title: { id: 'Ikuti Aktivitas Kami', en: 'Follow Our Activities' },
        description: {
          id: 'Sorotan aktivitas dan publikasi terbaru dari akun media sosial resmi sekolah.',
          en: 'Highlights and latest updates from official school social media channels.',
        },
        limit: 6,
        layout: 'grid',
        platformFilter: 'ALL',
      };
    case 'social_media_featured_post':
      return {
        title: { id: 'Sorotan Media Sosial', en: 'Featured Social Post' },
        description: {
          id: 'Postingan media sosial pilihan dari kanal resmi sekolah.',
          en: 'Selected official social media highlight from our school channels.',
        },
        postIdRef: '',
      };
    case 'principal_welcome':
      return {
        titleOverride: { id: '', en: '' },
        subtitleOverride: { id: 'Sambutan Kepala Sekolah', en: 'Message from the Principal' },
      };
    case 'gtk_directory':
      return {
        title: { id: 'Guru & Tenaga Kependidikan (GTK)', en: 'Teachers & Staff (GTK)' },
        description: {
          id: 'Pendidik dan tenaga kependidikan yang berdedikasi mendampingi belajar, karakter, dan prestasi peserta didik.',
          en: 'Dedicated teachers and educational staff guiding student growth, character, and competence.',
        },
        staffFilter: 'ALL',
        layout: 'grid',
        limit: 8,
        showSeeAll: true,
      };
    case 'alumni_memories':
      return {
        title: { id: 'Chapters & Memories', en: 'Chapters & Memories' },
        subtitle: { id: 'Alumni', en: 'Alumni' },
        description: {
          id: 'Setiap perjalanan memiliki cerita, setiap kenangan memiliki tempat.',
          en: 'Every journey holds a story, every memory has a home.',
        },
        layout: 'grid',
        limit: 6,
      };
  }
}

export interface PageTemplateDefinition {
  code: string;
  nameId: string;
  nameEn: string;
  description: string;
  blocks: Array<{ blockType: BlockType; props?: Record<string, unknown> }>;
}

export const PAGE_TEMPLATES: PageTemplateDefinition[] = [
  {
    code: 'SCHOOL_HOMEPAGE',
    nameId: 'Beranda Resmi Sekolah',
    nameEn: 'Official School Homepage',
    description: 'Hero Banner, Statistik, Program Keahlian, Berita Terbaru, Pengumuman, Kontak, dan Footer.',
    blocks: [
      { blockType: 'hero_banner' },
      { blockType: 'statistics' },
      { blockType: 'study_program_cards' },
      { blockType: 'news_listing' },
      { blockType: 'announcement_listing' },
      { blockType: 'contact_info' },
      { blockType: 'footer' },
    ],
  },
  {
    code: 'SCHOOL_PROFILE',
    nameId: 'Profil & Fasilitas Sekolah',
    nameEn: 'School Profile & Facilities',
    description: 'Heading, Rich Text Sejarah/Visi, Galeri Fasilitas, Kartu GTK, Peta Lokasi, dan Footer.',
    blocks: [
      {
        blockType: 'heading',
        props: {
          level: 'h1',
          text: { id: 'Profil Resmi Sekolah', en: 'Official School Profile' },
          subtitle: {
            id: 'Mengenal visi, misi, tenaga pendidik, dan fasilitas pembelajaran kami.',
            en: 'Discover our vision, mission, faculty, and learning facilities.',
          },
          align: 'left',
        },
      },
      { blockType: 'rich_text' },
      { blockType: 'image_gallery' },
      { blockType: 'teacher_cards' },
      { blockType: 'map' },
      { blockType: 'footer' },
    ],
  },
  {
    code: 'PPDB_LANDING',
    nameId: 'Informasi PPDB / SPMB',
    nameEn: 'Admissions (PPDB) Landing',
    description: 'Hero PPDB, Rich Text Persyaratan, Program Keahlian, Pusat Download, Kontak, dan Footer.',
    blocks: [
      {
        blockType: 'hero_banner',
        props: {
          kicker: { id: 'Penerimaan Peserta Didik Baru', en: 'New Student Admissions' },
          headline: { id: 'PPDB / SPMB Online', en: 'Online Student Admissions' },
          subheadline: {
            id: 'Informasi jalur pendaftaran, persyaratan berkas, dan jadwal seleksi penerimaan siswa baru.',
            en: 'Admission tracks, required documents, and registration timeline for new students.',
          },
          primaryCtaLabel: { id: 'Lihat Program Keahlian', en: 'Explore Study Programs' },
          primaryCtaUrl: '#program-keahlian',
          secondaryCtaLabel: { id: 'Hubungi Sekolah', en: 'Contact School' },
          secondaryCtaUrl: '#kontak-sekolah',
          imageUrl: '/src/assets/images/school_campus_hero_1796722756243.jpg',
          imageCaption: {
            id: 'Ilustrasi kampus sekolah.',
            en: 'Illustrative school campus.',
          },
          theme: 'navy',
        },
      },
      { blockType: 'rich_text' },
      { blockType: 'study_program_cards' },
      { blockType: 'download_section' },
      { blockType: 'contact_info' },
      { blockType: 'footer' },
    ],
  },
  {
    code: 'BLANK',
    nameId: 'Halaman Kosong',
    nameEn: 'Blank Canvas',
    description: 'Mulai dari satu blok Heading bersih dan susun halaman sesuai kebutuhan.',
    blocks: [{ blockType: 'heading' }],
  },
];

export function instantiateTemplateBlocks(
  templateCode: string,
  idFactory: () => string
): BuilderBlock[] {
  const tpl = PAGE_TEMPLATES.find((t) => t.code === templateCode) || PAGE_TEMPLATES[3];
  return tpl.blocks.map((entry) => ({
    id: idFactory(),
    blockType: entry.blockType,
    isVisible: true,
    props: entry.props ? { ...createDefaultProps(entry.blockType), ...entry.props } : createDefaultProps(entry.blockType),
  }));
}
