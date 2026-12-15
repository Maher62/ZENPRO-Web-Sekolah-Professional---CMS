import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface StorageStats {
  driver: 'local';
  rootPath: string;
  publicFiles: number;
  privateFiles: number;
  totalBytes: number;
}

export interface StorageDriver {
  readonly driverName: string;
  save(key: string, data: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  getStats(): Promise<StorageStats>;
}

function resolveSafePath(root: string, key: string): string {
  const normalizedKey = key.replace(/\\\\/g, '/');
  if (!normalizedKey || normalizedKey.startsWith('/') || normalizedKey.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Invalid storage key.');
  }
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, normalizedKey);
  if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Storage key escapes storage root.');
  }
  return resolved;
}

export class LocalStorageDriver implements StorageDriver {
  readonly driverName = 'local';

  constructor(private readonly rootPath: string) {
    if (!rootPath.trim()) throw new Error('STORAGE_LOCAL_ROOT must not be empty.');
  }

  private filePath(key: string): string {
    return resolveSafePath(this.rootPath, key);
  }

  async save(key: string, data: Buffer): Promise<void> {
    if (!Buffer.isBuffer(data)) throw new TypeError('Storage data must be a Buffer.');
    const target = this.filePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o750 });
    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, data, { mode: 0o640, flag: 'wx' });
      await fs.rename(temporary, target);
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async read(key: string): Promise<Buffer> {
    return fs.readFile(this.filePath(key));
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.filePath(key), { force: true });
  }

  async getStats(): Promise<StorageStats> {
    let publicFiles = 0;
    let privateFiles = 0;
    let totalBytes = 0;

    const walk = async (directory: string, visibility: 'public' | 'private'): Promise<void> => {
      let entries;
      try {
        entries = await fs.readdir(directory, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
        throw error;
      }
      for (const entry of entries) {
        const fullPath = path.join(directory, entry.name);
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          await walk(fullPath, visibility);
        } else if (entry.isFile()) {
          const stat = await fs.stat(fullPath);
          totalBytes += stat.size;
          if (visibility === 'public') publicFiles += 1;
          else privateFiles += 1;
        }
      }
    };

    const root = path.resolve(this.rootPath);
    await walk(path.join(root, 'public'), 'public');
    await walk(path.join(root, 'private'), 'private');
    return { driver: 'local', rootPath: root, publicFiles, privateFiles, totalBytes };
  }
}

export function createStorageDriver(config: {
  storageDriver: 'local' | 's3';
  storageLocalRoot: string;
  s3Endpoint?: string;
  s3Bucket?: string;
}): StorageDriver {
  if (config.storageDriver === 's3') {
    throw new Error(
      'STORAGE_DRIVER=s3 is not implemented in this release. Use STORAGE_DRIVER=local until an S3-compatible driver is added.'
    );
  }
  return new LocalStorageDriver(config.storageLocalRoot);
}

export function buildStorageKey(
  visibility: 'PUBLIC' | 'PRIVATE',
  assetId: string,
  extension: string
): string {
  if (!/^[0-9a-f-]{36}$/i.test(assetId)) throw new Error('Invalid media asset ID.');
  const safeExtension = extension.startsWith('.') ? extension.toLowerCase() : `.${extension.toLowerCase()}`;
  if (!/^\\.[a-z0-9]{1,10}$/.test(safeExtension)) throw new Error('Invalid media extension.');
  return `${visibility.toLowerCase()}/${assetId}${safeExtension}`;
}

export function getPublicMediaUrl(assetId: string, visibility: 'PUBLIC' | 'PRIVATE'): string | null {
  if (visibility !== 'PUBLIC' || !/^[0-9a-f-]{36}$/i.test(assetId)) return null;
  return `/api/v1/media/public/${assetId}`;
}

export function sanitizeOriginalFilename(filename: string): string {
  const base = path.basename(String(filename || '').replace(/\\\\/g, '/'));
  const safe = base
    .normalize('NFKC')
    .replace(/[\\u0000-\\u001f\\u007f]/g, '')
    .replace(/[<>:"/\\\\|?*]/g, '_')
    .replace(/\\s+/g, ' ')
    .trim()
    .replace(/^\\.+/, '')
    .slice(0, 180);
  return safe || 'uploaded-file';
}

type UploadValidation =
  | { valid: true; detectedMime: string; extension: string; safeOriginalFilename: string; checksumSha256: string }
  | { valid: false; reason: string };

function detectFileType(buffer: Buffer): { mime: string; extension: string } | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', extension: '.png' };
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mime: 'image/jpeg', extension: '.jpg' };
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', extension: '.webp' };
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return { mime: 'application/pdf', extension: '.pdf' };
  if (buffer.length >= 4 && buffer.readUInt32BE(0) === 0x504b0304) return { mime: 'application/zip', extension: '.zip' };
  return null;
}

export function validateUploadedFile(
  buffer: Buffer,
  originalFilename: string,
  claimedMime?: string
): UploadValidation {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return { valid: false, reason: 'File kosong atau tidak dapat dibaca.' };
  const detected = detectFileType(buffer);
  if (!detected) return { valid: false, reason: 'Format file tidak didukung atau signature file tidak valid.' };

  const extension = path.extname(sanitizeOriginalFilename(originalFilename)).toLowerCase();
  const allowedExtensions: Record<string, string[]> = {
    'image/png': ['.png'],
    'image/jpeg': ['.jpg', '.jpeg'],
    'image/webp': ['.webp'],
    'application/pdf': ['.pdf'],
    'application/zip': ['.zip', '.docx', '.xlsx', '.pptx'],
  };
  if (!allowedExtensions[detected.mime]?.includes(extension)) {
    return { valid: false, reason: 'Ekstensi file tidak sesuai dengan isi file.' };
  }
  if (claimedMime && claimedMime !== 'application/octet-stream' && claimedMime !== detected.mime &&
      !(detected.mime === 'application/zip' && [
        'application/zip',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ].includes(claimedMime))) {
    return { valid: false, reason: 'Tipe MIME file tidak sesuai dengan isi file.' };
  }
  return {
    valid: true,
    detectedMime: detected.mime,
    extension: extension === '.jpeg' ? '.jpg' : extension,
    safeOriginalFilename: sanitizeOriginalFilename(originalFilename),
    checksumSha256: crypto.createHash('sha256').update(buffer).digest('hex'),
  };
}
