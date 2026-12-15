import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  LocalStorageDriver,
  buildStorageKey,
  getPublicMediaUrl,
  sanitizeOriginalFilename,
  validateUploadedFile,
} from './storageDriver';

test('local storage saves, reads, removes, and reports files', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-storage-'));
  try {
    const storage = new LocalStorageDriver(root);
    const key = buildStorageKey('PUBLIC', crypto.randomUUID(), '.png');
    const payload = Buffer.from('storage-test');
    await storage.save(key, payload);
    assert.deepEqual(await storage.read(key), payload);
    const stats = await storage.getStats();
    assert.equal(stats.publicFiles, 1);
    assert.equal(stats.privateFiles, 0);
    assert.equal(stats.totalBytes, payload.length);
    await storage.remove(key);
    await assert.rejects(() => storage.read(key));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('storage rejects traversal keys', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'zenpro-storage-'));
  try {
    const storage = new LocalStorageDriver(root);
    await assert.rejects(() => storage.read('../outside.txt'), /Invalid storage key/);
    await assert.rejects(() => storage.save('/absolute.txt', Buffer.from('x')), /Invalid storage key/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('media helpers sanitize filenames and validate real file signatures', () => {
  assert.equal(sanitizeOriginalFilename('../../logo.png'), 'logo.png');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const result = validateUploadedFile(png, 'logo.png', 'image/png');
  assert.equal(result.valid, true);
  assert.equal(getPublicMediaUrl(crypto.randomUUID(), 'PRIVATE'), null);
  assert.equal(buildStorageKey('PRIVATE', crypto.randomUUID(), '.pdf').startsWith('private/'), true);
});
