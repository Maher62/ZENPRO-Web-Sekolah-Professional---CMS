import type { Locale, PublicIdentityPayload } from '../../shared/types';

export const PUBLIC_COPY = {
  id: {
    navHome: 'Beranda',
    navProfile: 'Profil',
    navAcademic: 'Akademik',
    navNews: 'Berita',
    navAgenda: 'Agenda',
    navGallery: 'Galeri',
    navDownloads: 'Unduhan',
    navComplaints: 'Pengaduan',
    navAdmissions: 'PPDB',
    navContact: 'Kontak',
    navSearch: 'Pencarian',
    adminPortal: 'Portal Admin',
    dashboardBtn: 'Dashboard CMS',
    heroKicker: 'Portal Resmi Sekolah',
    heroSubtitlePrefix: 'NPSN',
    heroPrimaryCta: 'Informasi PPDB/SPMB',
    heroSecondaryCta: 'Masuk CMS Sekolah',
    campusCaption:
      'Foto arsitektur ilustratif. Administrator dapat mengunggah foto resmi gedung sekolah melalui Media Library CMS.',
    labCaption:
      'Foto fasilitas ilustratif. Data fasilitas dan program keahlian resmi dikelola melalui CMS Profil Sekolah.',
    identitySectionTitle: 'Identitas Resmi Sekolah',
    identitySectionDesc:
      'Seluruh data identitas sekolah di bawah ini bersumber langsung dari database PostgreSQL dan dikelola oleh administrator sekolah tanpa penanaman permanen pada kode tampilan.',
    fieldSchoolName: 'Nama Sekolah',
    fieldNpsn: 'NPSN',
    fieldLevel: 'Jenjang',
    fieldAccreditation: 'Akreditasi',
    fieldLocation: 'Wilayah',
    fieldAddress: 'Alamat Lengkap',
    fieldPhone: 'Telepon Resmi',
    fieldEmail: 'Email Resmi',
    fieldWebsite: 'Situs Web',
    notConfigured: 'Belum diisi oleh administrator sekolah',
    servicesTitle: 'Layanan & Portal Informasi Terpadu',
    servicesDesc:
      'Akses cepat layanan resmi sekolah, profil institusi, program keahlian, pendaftaran PPDB/SPMB online, dan kontak terverifikasi.',
    serviceProfileTitle: '01. Profil Sekolah & GTK',
    serviceProfileBody:
      'Sejarah sekolah, visi dan misi, sambutan kepala sekolah, fasilitas, prestasi, serta direktori guru dan tenaga kependidikan.',
    serviceAcademicTitle: '02. Program Keahlian & Kalender',
    serviceAcademicBody:
      'Informasi jurusan vokasi, kurikulum, jadwal kegiatan sekolah, serta pusat unduhan dokumen resmi.',
    servicePpdbTitle: '03. PPDB / SPMB Online',
    servicePpdbBody:
      'Pendaftaran peserta didik baru tervalidasi dengan nomor pendaftaran unik, unggah berkas privat, dan cek status berkala.',
    serviceComplaintTitle: '04. Pengaduan & Aspirasi Privat',
    serviceComplaintBody:
      'Saluran pengaduan terenkripsi dengan kode tiket acak, verifikasi akses aman, dan tindak lanjut petugas berwenang.',
    phaseLabel: 'Tahap Fondasi Aktif',
    phaseStatusEmpty: 'Belum ada data publik yang diterbitkan — dikelola melalui CMS Administrator.',
    contactTitle: 'Kontak & Lokasi Sekolah',
    contactDesc:
      'Informasi kontak resmi, nomor WhatsApp layanan (Umum, PPDB, Tata Usaha), serta koordinat peta sekolah dikelola terpusat oleh administrator.',
    contactAdminHint:
      'Administrator dapat melengkapi alamat resmi, nomor telepon, dan email sekolah melalui menu Identitas Website di CMS.',
    footerNavTitle: 'Navigasi Utama',
    footerOfficialTitle: 'Informasi Resmi',
    footerSystemTitle: 'Sistem Informasi',
    footerManagedBy: 'Dikelola menggunakan',
  },
  en: {
    navHome: 'Home',
    navProfile: 'Profile',
    navAcademic: 'Academics',
    navNews: 'News',
    navAgenda: 'Events',
    navGallery: 'Gallery',
    navDownloads: 'Downloads',
    navComplaints: 'Complaints',
    navAdmissions: 'Admissions',
    navContact: 'Contact',
    navSearch: 'Search',
    adminPortal: 'Admin Portal',
    dashboardBtn: 'CMS Dashboard',
    heroKicker: 'Official School Portal',
    heroSubtitlePrefix: 'NPSN',
    heroPrimaryCta: 'Admissions Info',
    heroSecondaryCta: 'Open School CMS',
    campusCaption:
      'Illustrative architectural image. Administrators can upload verified campus photos via the CMS Media Library.',
    labCaption:
      'Illustrative facility image. Official facilities and vocational study programs are managed via School Profile CMS.',
    identitySectionTitle: 'Official School Identity',
    identitySectionDesc:
      'All school identity records below are loaded directly from PostgreSQL and managed by school administrators rather than hardcoded in frontend components.',
    fieldSchoolName: 'School Name',
    fieldNpsn: 'National School ID (NPSN)',
    fieldLevel: 'Education Level',
    fieldAccreditation: 'Accreditation',
    fieldLocation: 'Region',
    fieldAddress: 'Official Address',
    fieldPhone: 'Official Phone',
    fieldEmail: 'Official Email',
    fieldWebsite: 'Website',
    notConfigured: 'Pending configuration by school administrator',
    servicesTitle: 'Integrated School Services & Information',
    servicesDesc:
      'Quick access to official school services, institutional profile, vocational programs, online PPDB/SPMB admissions, and verified contact channels.',
    serviceProfileTitle: '01. School Profile & Faculty',
    serviceProfileBody:
      'Institutional history, vision and mission, principal message, campus facilities, achievements, and verified staff directory.',
    serviceAcademicTitle: '02. Vocational Programs & Calendar',
    serviceAcademicBody:
      'Study program descriptions, academic schedules, school event calendars, and approved official document downloads.',
    servicePpdbTitle: '03. Online Student Admissions (PPDB)',
    servicePpdbBody:
      'Validated online registration with unique registration numbers, private document uploads, and live status verification.',
    serviceComplaintTitle: '04. Private Complaints & Aspirations',
    serviceComplaintBody:
      'Confidential reporting with randomized ticket codes, verified access tokens, private attachments, and audited follow-up.',
    phaseLabel: 'Foundation Active',
    phaseStatusEmpty: 'No public records published yet — managed through the Administrator CMS.',
    contactTitle: 'School Contact & Location',
    contactDesc:
      'Official contact details, Click-to-Chat WhatsApp channels (General, Admissions, Administration), and map coordinates are centrally managed by administrators.',
    contactAdminHint:
      'Administrators can enter the official street address, phone number, and school email in the Website Identity section of the CMS.',
    footerNavTitle: 'Navigation',
    footerOfficialTitle: 'Official Information',
    footerSystemTitle: 'Platform',
    footerManagedBy: 'Powered by',
  },
} as const;

export interface SeoOverrideOptions {
  pageTitle?: string | null;
  pageDescription?: string | null;
  pathSuffix?: string;
}

export function syncBilingualSeoHead(
  locale: Locale,
  identity: PublicIdentityPayload | null,
  options?: SeoOverrideOptions
): void {
  document.documentElement.lang = locale;

  const baseTitle = identity
    ? locale === 'en'
      ? identity.website.siteTitleEn
      : identity.website.siteTitleId
    : locale === 'en'
      ? 'Official School Website'
      : 'Website Resmi Sekolah';
  const schoolName = identity?.school.schoolName || (locale === 'en' ? 'School Portal' : 'Portal Sekolah');
  const title = options?.pageTitle ? `${options.pageTitle} — ${schoolName}` : baseTitle;
  const description =
    options?.pageDescription ||
    (identity
      ? locale === 'en'
        ? identity.website.metaDescriptionEn
        : identity.website.metaDescriptionId
      : '');

  document.title = title;

  const upsertMeta = (attr: 'name' | 'property', key: string, content: string) => {
    if (!content) return;
    let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.content = content;
  };

  const origin = window.location.origin;
  const suffix = options?.pathSuffix ? options.pathSuffix.replace(/^\/+/, '') : '';
  const buildUrl = (loc: Locale) => (suffix ? `${origin}/${loc}/${suffix}` : `${origin}/${loc}/`);
  const canonicalUrl = buildUrl(locale);

  upsertMeta('name', 'description', description);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('property', 'og:locale', locale === 'en' ? 'en_US' : 'id_ID');
  upsertMeta('property', 'og:site_name', schoolName);
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);

  const upsertLink = (rel: string, href: string, hreflang?: string) => {
    const selector = hreflang
      ? `link[rel="${rel}"][hreflang="${hreflang}"]`
      : `link[rel="${rel}"]:not([hreflang])`;
    let link = document.querySelector<HTMLLinkElement>(selector);
    if (!link) {
      link = document.createElement('link');
      link.rel = rel;
      if (hreflang) link.hreflang = hreflang;
      document.head.appendChild(link);
    }
    link.href = href;
  };

  upsertLink('canonical', canonicalUrl);
  upsertLink('alternate', buildUrl('id'), 'id');
  upsertLink('alternate', buildUrl('en'), 'en');
  upsertLink('alternate', buildUrl('id'), 'x-default');

  // Inject or update EducationalOrganization Schema.org JSON-LD safely via textContent
  const school = identity?.school;
  const jsonLdPayload: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: schoolName,
    url: canonicalUrl,
    description,
    identifier: school?.npsn
      ? {
          '@type': 'PropertyValue',
          name: 'NPSN',
          value: school.npsn,
        }
      : undefined,
    address: school
      ? {
          '@type': 'PostalAddress',
          streetAddress: school.streetAddress || undefined,
          addressLocality: school.city,
          addressRegion: school.province,
          postalCode: school.postalCode || undefined,
          addressCountry: 'ID',
        }
      : undefined,
    telephone: school?.phone || undefined,
    email: school?.email || undefined,
  };

  let scriptEl = document.getElementById('zenpro-jsonld') as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = document.createElement('script');
    scriptEl.id = 'zenpro-jsonld';
    scriptEl.type = 'application/ld+json';
    document.head.appendChild(scriptEl);
  }
  scriptEl.textContent = JSON.stringify(jsonLdPayload);
}
