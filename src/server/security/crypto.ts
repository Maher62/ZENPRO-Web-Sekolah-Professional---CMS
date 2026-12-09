import crypto from 'node:crypto';

const ACCESS_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(`zenpro:aes256:${secret}`).digest();
}

export function encryptSensitiveField(plaintext: string, secret: string): string {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitiveField(encoded: string, secret: string): string {
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted field format.');
  }
  const key = deriveAesKey(secret);
  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function hmacLookupHash(value: string, secret: string): string {
  return crypto
    .createHmac('sha256', `zenpro:lookup:${secret}`)
    .update(value.trim())
    .digest('hex');
}

export function maskFullName(fullName: string): string {
  const tokens = fullName.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return '****';
  return tokens
    .map((word) => {
      if (word.length <= 1) return '*';
      if (word.length === 2) return `${word[0]}*`;
      return `${word[0]}${'*'.repeat(Math.min(word.length - 1, 5))}`;
    })
    .join(' ');
}

export function maskNik(nik: string): string {
  const clean = nik.replace(/\D/g, '');
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function generateRegistrationNumber(academicYear: string): string {
  const yearMatch = academicYear.match(/\d{4}/);
  const year = yearMatch ? yearMatch[0] : String(new Date().getFullYear());
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += ACCESS_CODE_ALPHABET[bytes[i] % ACCESS_CODE_ALPHABET.length];
  }
  return `SPMB-${year}-${suffix}`;
}

export function generateAccessCode(): string {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += ACCESS_CODE_ALPHABET[bytes[i] % ACCESS_CODE_ALPHABET.length];
  }
  return code;
}

export function generateComplaintTicketCode(): string {
  const year = String(new Date().getFullYear());
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += ACCESS_CODE_ALPHABET[bytes[i] % ACCESS_CODE_ALPHABET.length];
  }
  return `ADU-${year}-${suffix}`;
}

export function normalizeWhatsAppDigits(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

export function buildWhatsAppUrl(
  rawPhone: string | null | undefined,
  message?: string | null
): string | null {
  const digits = normalizeWhatsAppDigits(rawPhone);
  if (!digits) return null;
  const trimmedMsg = (message || '').trim();
  if (!trimmedMsg) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(trimmedMsg)}`;
}
