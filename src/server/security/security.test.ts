import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, validatePasswordStrength, verifyPassword } from './password';
import {
  PERMISSION_CATALOG,
  ROLE_CATALOG,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  resolvePermissionsForRoles,
} from './rbac';
import { redactAuditMetadata } from './redact';
import { generateOpaqueToken, hashToken, timingSafeStringEqual } from './token';

test('password strength policy enforces length and character diversity', () => {
  assert.equal(validatePasswordStrength('short').valid, false);
  assert.equal(validatePasswordStrength('alllowercase123!').valid, false);
  assert.equal(validatePasswordStrength('ALLUPPERCASE123!').valid, false);
  assert.equal(validatePasswordStrength('NoDigitsHere!@#').valid, false);
  assert.equal(validatePasswordStrength('NoSymbols12345').valid, false);

  const strong = validatePasswordStrength('ZenproSchool#2026!');
  assert.equal(strong.valid, true);
  assert.deepEqual(strong.errors, []);
});

test('bcrypt hashing verifies valid passwords and rejects invalid or missing hashes', async () => {
  const hash = await hashPassword('ZenproSchool#2026!', 6);
  assert.ok(hash.startsWith('$2'));
  assert.equal(await verifyPassword('ZenproSchool#2026!', hash), true);
  assert.equal(await verifyPassword('WrongPassword#2026!', hash), false);
  assert.equal(await verifyPassword('AnyPassword#2026!', null), false);
});

test('opaque tokens are unique, deterministically hashed, and compared in timing-safe manner', () => {
  const t1 = generateOpaqueToken(32);
  const t2 = generateOpaqueToken(32);
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 40);

  const h1 = hashToken(t1);
  const h1Repeat = hashToken(t1);
  assert.equal(h1.length, 64);
  assert.equal(h1, h1Repeat);
  assert.equal(timingSafeStringEqual(t1, t1), true);
  assert.equal(timingSafeStringEqual(t1, t2), false);
  assert.equal(timingSafeStringEqual('short', 'much-longer-string'), false);
});

test('audit metadata redactor strips nested passwords, tokens, cookies, and NIK fields', () => {
  const input = {
    actionDetail: 'update_profile',
    password: 'SuperSecretPassword!1',
    nested: {
      csrfToken: 'csrf-raw-value',
      cookie: 'zenpro_sid=abc',
      applicantNik: '3515000000000001',
      safeField: 'SMK AL IHSAN KRIAN',
    },
    items: [{ secretKey: 'xyz', ok: true }],
  };

  const redacted = redactAuditMetadata(input) as Record<string, unknown>;
  assert.equal(redacted.actionDetail, 'update_profile');
  assert.equal(redacted.password, '[REDACTED]');

  const nested = redacted.nested as Record<string, unknown>;
  assert.equal(nested.csrfToken, '[REDACTED]');
  assert.equal(nested.cookie, '[REDACTED]');
  assert.equal(nested.applicantNik, '[REDACTED]');
  assert.equal(nested.safeField, 'SMK AL IHSAN KRIAN');

  const items = redacted.items as Array<Record<string, unknown>>;
  assert.equal(items[0].secretKey, '[REDACTED]');
  assert.equal(items[0].ok, true);
});

test('RBAC role definitions satisfy Phase 1 least-privilege boundaries', () => {
  assert.equal(ROLE_CATALOG.length, 6);
  assert.ok(PERMISSION_CATALOG.length >= 30);

  const superPerms = resolvePermissionsForRoles(['SUPER_ADMIN']);
  const adminPerms = resolvePermissionsForRoles(['ADMIN']);
  const editorPerms = resolvePermissionsForRoles(['EDITOR']);
  const contributorPerms = resolvePermissionsForRoles(['CONTRIBUTOR']);
  const ppdbPerms = resolvePermissionsForRoles(['PPDB_OPERATOR']);
  const complaintPerms = resolvePermissionsForRoles(['COMPLAINT_HANDLER']);

  // SUPER_ADMIN has full access including critical system config & backup restore
  assert.equal(hasAllPermissions(superPerms, ['system.config', 'backup.manage', 'roles.assign']), true);

  // ADMIN must NOT have critical system config or backup restore by default
  assert.equal(hasPermission(adminPerms, 'settings.update'), true);
  assert.equal(hasPermission(adminPerms, 'system.config'), false);
  assert.equal(hasPermission(adminPerms, 'backup.manage'), false);

  // EDITOR can publish posts, cannot manage users or audit logs
  assert.equal(hasPermission(editorPerms, 'posts.publish'), true);
  assert.equal(hasAnyPermission(editorPerms, ['users.create', 'audit.read', 'settings.update']), false);

  // CONTRIBUTOR can draft posts, cannot publish directly
  assert.equal(hasPermission(contributorPerms, 'posts.create'), true);
  assert.equal(hasPermission(contributorPerms, 'posts.publish'), false);

  // PPDB_OPERATOR strictly scoped to PPDB domain
  assert.equal(hasPermission(ppdbPerms, 'ppdb.verify'), true);
  assert.equal(hasAnyPermission(ppdbPerms, ['users.read', 'complaints.read_assigned', 'posts.publish']), false);

  // COMPLAINT_HANDLER strictly scoped to assigned complaints
  assert.equal(hasAllPermissions(complaintPerms, ['complaints.read_assigned', 'complaints.respond']), true);
  assert.equal(hasAnyPermission(complaintPerms, ['complaints.manage_all', 'ppdb.read', 'users.read']), false);
});
