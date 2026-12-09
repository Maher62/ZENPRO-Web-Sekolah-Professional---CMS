import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALUMNI_CATEGORIES,
  getProfileInitials,
  isValidAlumniYear,
  normalizeProfileFocalPoint,
  resolveProfileObjectPosition,
  sanitizePlainText,
  validateAlumniSubmissionInput,
} from './phase102bTypes';

test('Phase 10.2B Unit: Profile focal point normalization & CSS object-position resolution', () => {
  assert.equal(normalizeProfileFocalPoint(undefined), 'top');
  assert.equal(normalizeProfileFocalPoint(null), 'top');
  assert.equal(normalizeProfileFocalPoint('center'), 'center');
  assert.equal(normalizeProfileFocalPoint('left'), 'left');
  assert.equal(normalizeProfileFocalPoint('right'), 'right');
  assert.equal(normalizeProfileFocalPoint('bottom'), 'bottom');
  assert.equal(normalizeProfileFocalPoint('invalid_value'), 'center');

  assert.equal(resolveProfileObjectPosition('top'), 'center top');
  assert.equal(resolveProfileObjectPosition('center'), 'center center');
  assert.equal(resolveProfileObjectPosition('left'), 'left center');
  assert.equal(resolveProfileObjectPosition('right'), 'right center');
  assert.equal(resolveProfileObjectPosition('bottom'), 'center bottom');
});

test('Phase 10.2B Unit: Profile initials fallback handles titles, single names, and empty values', () => {
  assert.equal(getProfileInitials('Ahmad Fauzi'), 'AF');
  assert.equal(getProfileInitials('Dr. Siti Rahmawati, M.Pd.'), 'DP');
  assert.equal(getProfileInitials('Budi'), 'BU');
  assert.equal(getProfileInitials('   '), 'AL');
  assert.equal(getProfileInitials(null), 'AL');
});

test('Phase 10.2B Unit: Plain text sanitizer strips HTML tags and control characters safely', () => {
  const dirty = '<script>alert(1)</script>Halo <b>Sekolah</b>\u0000\r\nBaris kedua';
  assert.equal(sanitizePlainText(dirty), 'alert(1)Halo Sekolah\nBaris kedua');
  assert.equal(sanitizePlainText('1234567890', 5), '12345');
});

test('Phase 10.2B Unit: Alumni year validation enforces realistic bounds', () => {
  const currentYear = new Date().getFullYear();
  assert.equal(isValidAlumniYear(2018), true);
  assert.equal(isValidAlumniYear(1950), true);
  assert.equal(isValidAlumniYear(currentYear + 1), true);
  assert.equal(isValidAlumniYear(1949), false);
  assert.equal(isValidAlumniYear(currentYear + 5), false);
  assert.equal(isValidAlumniYear(2018.5), false);
});

test('Phase 10.2B Unit: Alumni public submission validator enforces honeypot, years, category fallback & length', () => {
  // Valid full submission
  const ok = validateAlumniSubmissionInput({
    alumniName: '  Rizky Pratama  ',
    batchYear: '2018',
    graduationYear: '2021',
    category: ALUMNI_CATEGORIES[1],
    message: 'Terima kasih bapak ibu guru atas bimbingan selama tiga tahun di sekolah.',
    photoFocalPoint: 'top',
  });
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.data.alumniName, 'Rizky Pratama');
    assert.equal(ok.data.batchYear, 2018);
    assert.equal(ok.data.graduationYear, 2021);
    assert.equal(ok.data.category, 'Kenangan Sekolah');
    assert.equal(ok.data.photoFocalPoint, 'top');
  }

  // Unknown category safely falls back to default
  const fallbackCat = validateAlumniSubmissionInput({
    alumniName: 'Nadia Putri',
    batchYear: 2019,
    category: 'Kategori Tidak Dikenal',
    message: 'Kenangan indah saat lomba kompetensi siswa tingkat provinsi.',
  });
  assert.equal(fallbackCat.valid, true);
  if (fallbackCat.valid) {
    assert.equal(fallbackCat.data.category, 'Pesan dan Kesan');
    assert.equal(fallbackCat.data.graduationYear, null);
  }

  // Honeypot spam blocked
  const spam = validateAlumniSubmissionInput({
    alumniName: 'Bot Spam',
    batchYear: 2020,
    message: 'Pesan promosi otomatis dari bot.',
    honeypot: 'https://spam.example.com',
  });
  assert.equal(spam.valid, false);
  if (!spam.valid) {
    assert.equal(spam.code, 'SPAM_DETECTED');
  }

  // Graduation year earlier than batch year rejected
  const badYears = validateAlumniSubmissionInput({
    alumniName: 'Andi Wijaya',
    batchYear: 2021,
    graduationYear: 2019,
    message: 'Pesan kenangan sekolah yang cukup panjang untuk diuji.',
  });
  assert.equal(badYears.valid, false);
  if (!badYears.valid) {
    assert.equal(badYears.code, 'VALIDATION_ERROR');
  }

  // Message too short rejected
  const shortMsg = validateAlumniSubmissionInput({
    alumniName: 'Sari',
    batchYear: 2020,
    message: 'Bagus.',
  });
  assert.equal(shortMsg.valid, false);
  if (!shortMsg.valid) {
    assert.equal(shortMsg.code, 'VALIDATION_ERROR');
  }
});
