import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWhatsAppUrl,
  decryptSensitiveField,
  encryptSensitiveField,
  escapeCsvCell,
  generateAccessCode,
  generateComplaintTicketCode,
  generateRegistrationNumber,
  hmacLookupHash,
  maskFullName,
  maskNik,
  normalizeWhatsAppDigits,
} from './crypto';

const TEST_SECRET = 'zenpro-test-master-secret-key-2026';

test('AES-256-GCM sensitive field encryption roundtrip hides plaintext and uses unique IV', () => {
  const nik = '3515080101090001';
  const enc1 = encryptSensitiveField(nik, TEST_SECRET);
  const enc2 = encryptSensitiveField(nik, TEST_SECRET);

  assert.notEqual(enc1, enc2);
  assert.equal(enc1.includes(nik), false);
  assert.equal(enc1.startsWith('v1:'), true);
  assert.equal(decryptSensitiveField(enc1, TEST_SECRET), nik);
  assert.equal(decryptSensitiveField(enc2, TEST_SECRET), nik);

  assert.throws(() => decryptSensitiveField(enc1, 'wrong-secret'));
  assert.throws(() => decryptSensitiveField('invalid-format', TEST_SECRET));
});

test('HMAC lookup hash is deterministic for duplicate prevention and distinct across secrets', () => {
  const h1 = hmacLookupHash('3515080101090001', TEST_SECRET);
  const h2 = hmacLookupHash(' 3515080101090001 ', TEST_SECRET);
  const h3 = hmacLookupHash('3515080101090002', TEST_SECRET);
  const h4 = hmacLookupHash('3515080101090001', 'other-secret');

  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.notEqual(h1, h4);
  assert.equal(h1.length, 64);
});

test('Privacy masking protects full names and NIK values', () => {
  assert.equal(maskFullName('Budi Santoso'), 'B*** S*****');
  assert.equal(maskFullName('Al'), 'A*');
  assert.equal(maskFullName('   '), '****');
  assert.equal(maskNik('3515080101090001'), '************0001');
  assert.equal(maskNik('1234'), '****');
});

test('CSV cell escaping neutralizes spreadsheet formula injection and RFC4180 quotes', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(escapeCsvCell('+SUM(A1:A2)'), '"\'+SUM(A1:A2)"');
  assert.equal(escapeCsvCell('-2+3'), '"\'-2+3"');
  assert.equal(escapeCsvCell('@HYPERLINK("http://evil")'), '"\'@HYPERLINK(""http://evil"")"');
  assert.equal(escapeCsvCell('Normal, "Quoted" Value'), '"Normal, ""Quoted"" Value"');
  assert.equal(escapeCsvCell(null), '""');
});

test('Registration numbers, complaint tickets, and access codes use clean unambiguous formats', () => {
  const regNo = generateRegistrationNumber('2026/2027');
  assert.match(regNo, /^SPMB-2026-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

  const ticket = generateComplaintTicketCode();
  assert.match(ticket, /^ADU-\d{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

  const code = generateAccessCode();
  assert.match(code, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/);
});

test('WhatsApp phone normalization and wa.me URL builder handle E.164 and reject invalid numbers', () => {
  assert.equal(normalizeWhatsAppDigits('+62 812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppDigits('12345'), null);
  assert.equal(normalizeWhatsAppDigits(null), null);

  assert.equal(
    buildWhatsAppUrl('+6281234567890', 'Halo Panitia PPDB'),
    'https://wa.me/6281234567890?text=Halo%20Panitia%20PPDB'
  );
  assert.equal(buildWhatsAppUrl('+6281234567890', ''), 'https://wa.me/6281234567890');
  assert.equal(buildWhatsAppUrl('invalid'), null);
});
