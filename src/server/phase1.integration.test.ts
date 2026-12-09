import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApiApp } from './app';
import { loadConfig } from './config/env';
import { createDbClient, type DbClient } from './db/client';
import { runMigrations } from './db/migrator';
import { seedDatabase } from './db/seed';
import { SESSION_COOKIE_NAME } from './middleware/auth';

interface TestHarness {
  db: DbClient;
  server: http.Server;
  baseUrl: string;
  close: () => Promise<void>;
}

async function createTestHarness(): Promise<TestHarness> {
  const config = loadConfig({
    nodeEnv: 'test',
    databaseUrl: '',
    pgliteDataDir: 'memory://',
    bcryptCost: 4,
    allowFirstRunSetup: true,
    seedDevAdminEmail: '',
    seedDevAdminPassword: '',
  });

  const db = createDbClient({ pgliteDataDir: 'memory://' });
  await runMigrations(db);
  await seedDatabase(db, config);

  const app = createApiApp(db, config);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  return {
    db,
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.close();
    },
  };
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match ? `${SESSION_COOKIE_NAME}=${match[1]}` : '';
}

test('Phase 1 Integration: migrations, seed idempotency, auth, CSRF, RBAC, IDOR, lockout, and audit safety', async () => {
  const harness = await createTestHarness();
  try {
    // 1. Verify migrations & seed idempotency + PostgreSQL table count
    const secondMig = await runMigrations(harness.db);
    assert.equal(secondMig.applied.length, 0);
    assert.ok(secondMig.skipped.length >= 1);

    const tablesRes = await harness.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE '_zenpro%'"
    );
    const tableCount = Number.parseInt(tablesRes.rows[0].count, 10);
    assert.ok(tableCount >= 55, `Expected at least 55 domain tables, got ${tableCount}`);

    // 2. Verify health & public school identity
    const healthRes = await fetch(`${harness.baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as { status: string; database: { connected: boolean } };
    assert.equal(healthBody.status, 'ok');
    assert.equal(healthBody.database.connected, true);

    const pubRes = await fetch(`${harness.baseUrl}/api/v1/public/identity`);
    assert.equal(pubRes.status, 200);
    const pubBody = (await pubRes.json()) as {
      school: { schoolName: string; npsn: string; phone: string | null; email: string | null };
    };
    assert.equal(pubBody.school.schoolName, 'SMK AL IHSAN KRIAN');
    assert.equal(pubBody.school.npsn, '69990338');
    assert.equal(pubBody.school.phone, null);
    assert.equal(pubBody.school.email, null);

    // 3. Unauthenticated admin access MUST return 401
    const unauthOverview = await fetch(`${harness.baseUrl}/api/v1/admin/overview`);
    assert.equal(unauthOverview.status, 401);
    const unauthUsers = await fetch(`${harness.baseUrl}/api/v1/admin/users`);
    assert.equal(unauthUsers.status, 401);

    // 4. First-run bootstrap creates SUPER_ADMIN and permanently locks further bootstrap
    const superPassword = 'SuperAdmin#Password2026!';
    const bootRes = await fetch(`${harness.baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Pengelola Utama Sekolah',
        email: 'superadmin@smkalihsankrian.sch.id',
        password: superPassword,
      }),
    });
    assert.equal(bootRes.status, 201);
    const superCookie = extractSessionCookie(bootRes);
    assert.ok(superCookie.startsWith(`${SESSION_COOKIE_NAME}=`));
    const bootData = (await bootRes.json()) as {
      user: { id: string; roles: string[] };
      csrfToken: string;
      session: { id: string };
    };
    assert.deepEqual(bootData.user.roles, ['SUPER_ADMIN']);
    const superCsrf = bootData.csrfToken;
    const superSessionId = bootData.session.id;

    // Second bootstrap attempt MUST be rejected with 409
    const secondBootRes = await fetch(`${harness.baseUrl}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Attacker Admin',
        email: 'attacker@example.com',
        password: 'Attacker#Password2026!',
      }),
    });
    assert.equal(secondBootRes.status, 409);

    // 5. CSRF enforcement: cookie-authenticated mutation WITHOUT X-CSRF-Token returns 403
    const noCsrfPatch = await fetch(`${harness.baseUrl}/api/v1/admin/school-identity`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: superCookie,
      },
      body: JSON.stringify({
        schoolName: 'SMK AL IHSAN KRIAN',
        npsn: '69990338',
        educationLevel: 'SMK',
        city: 'Sidoarjo',
        province: 'Jawa Timur',
        country: 'Indonesia',
      }),
    });
    assert.equal(noCsrfPatch.status, 403);

    // With valid CSRF token, identity update persists to PostgreSQL
    const validPatch = await fetch(`${harness.baseUrl}/api/v1/admin/school-identity`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: superCookie,
        'X-CSRF-Token': superCsrf,
      },
      body: JSON.stringify({
        schoolName: 'SMK AL IHSAN KRIAN',
        npsn: '69990338',
        educationLevel: 'SMK',
        streetAddress: 'Jl. Raya Krian KM 27, Sidoarjo',
        district: 'Krian',
        city: 'Sidoarjo',
        province: 'Jawa Timur',
        country: 'Indonesia',
      }),
    });
    assert.equal(validPatch.status, 200);

    const updatedPub = (await (
      await fetch(`${harness.baseUrl}/api/v1/public/identity`)
    ).json()) as { school: { streetAddress: string } };
    assert.equal(updatedPub.school.streetAddress, 'Jl. Raya Krian KM 27, Sidoarjo');

    // 6. Create EDITOR, PPDB_OPERATOR, and ADMIN users to verify cross-role RBAC
    const createRoleUser = async (email: string, fullName: string, roles: string[], password: string) => {
      const r = await fetch(`${harness.baseUrl}/api/v1/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: superCookie,
          'X-CSRF-Token': superCsrf,
        },
        body: JSON.stringify({ email, fullName, password, roles }),
      });
      assert.equal(r.status, 201);
      return r.json();
    };

    const editorPwd = 'EditorSecure#2026!';
    const adminPwd = 'AdminSecure#2026!';
    const ppdbPwd = 'PpdbSecure#2026!';

    await createRoleUser('editor@smkalihsankrian.sch.id', 'Tim Editor Konten', ['EDITOR'], editorPwd);
    await createRoleUser('admin@smkalihsankrian.sch.id', 'Admin Website', ['ADMIN'], adminPwd);
    await createRoleUser('ppdb@smkalihsankrian.sch.id', 'Operator PPDB', ['PPDB_OPERATOR'], ppdbPwd);

    // Login as EDITOR
    const editorLogin = await fetch(`${harness.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'editor@smkalihsankrian.sch.id', password: editorPwd }),
    });
    assert.equal(editorLogin.status, 200);
    const editorCookie = extractSessionCookie(editorLogin);
    const editorAuth = (await editorLogin.json()) as { csrfToken: string };

    // EDITOR can view dashboard overview
    const editorOverview = await fetch(`${harness.baseUrl}/api/v1/admin/overview`, {
      headers: { Cookie: editorCookie },
    });
    assert.equal(editorOverview.status, 200);

    // EDITOR MUST be denied users.read, audit.read, settings.update
    assert.equal(
      (await fetch(`${harness.baseUrl}/api/v1/admin/users`, { headers: { Cookie: editorCookie } }))
        .status,
      403
    );
    assert.equal(
      (
        await fetch(`${harness.baseUrl}/api/v1/admin/audit-logs`, {
          headers: { Cookie: editorCookie },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${harness.baseUrl}/api/v1/admin/school-identity`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Cookie: editorCookie,
            'X-CSRF-Token': editorAuth.csrfToken,
          },
          body: JSON.stringify({
            schoolName: 'Tampered',
            npsn: '69990338',
            educationLevel: 'SMK',
            city: 'Sidoarjo',
            province: 'Jawa Timur',
            country: 'Indonesia',
          }),
        })
      ).status,
      403
    );

    // IDOR test: EDITOR cannot revoke SUPER_ADMIN's session
    const idorRevoke = await fetch(
      `${harness.baseUrl}/api/v1/admin/sessions/${superSessionId}`,
      {
        method: 'DELETE',
        headers: {
          Cookie: editorCookie,
          'X-CSRF-Token': editorAuth.csrfToken,
        },
      }
    );
    assert.equal(idorRevoke.status, 403);

    // Privilege escalation test: ADMIN cannot create a SUPER_ADMIN user
    const adminLogin = await fetch(`${harness.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@smkalihsankrian.sch.id', password: adminPwd }),
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = extractSessionCookie(adminLogin);
    const adminAuth = (await adminLogin.json()) as { csrfToken: string };

    const escalateRes = await fetch(`${harness.baseUrl}/api/v1/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-CSRF-Token': adminAuth.csrfToken,
      },
      body: JSON.stringify({
        fullName: 'Shadow Super',
        email: 'shadow@smkalihsankrian.sch.id',
        password: 'ShadowSuper#2026!',
        roles: ['SUPER_ADMIN'],
      }),
    });
    assert.equal(escalateRes.status, 403);

    // 7. Brute-force login lockout test on PPDB_OPERATOR account
    for (let i = 0; i < 5; i += 1) {
      const failRes = await fetch(`${harness.baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ppdb@smkalihsankrian.sch.id',
          password: `WrongPass#${i}2026!`,
        }),
      });
      assert.equal(failRes.status, 401);
    }
    // 6th attempt MUST return 429 ACCOUNT_LOCKED even with the real password
    const lockedRes = await fetch(`${harness.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'ppdb@smkalihsankrian.sch.id',
        password: ppdbPwd,
      }),
    });
    assert.equal(lockedRes.status, 429);

    // 8. Logout invalidates session immediately
    const logoutRes = await fetch(`${harness.baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: editorCookie,
        'X-CSRF-Token': editorAuth.csrfToken,
      },
    });
    assert.equal(logoutRes.status, 200);
    const afterLogoutMe = await fetch(`${harness.baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: editorCookie },
    });
    assert.equal(afterLogoutMe.status, 401);

    // 9. Verify audit logs recorded key security events AND leaked ZERO secrets
    const auditRes = await fetch(`${harness.baseUrl}/api/v1/admin/audit-logs?pageSize=100`, {
      headers: { Cookie: superCookie },
    });
    assert.equal(auditRes.status, 200);
    const auditBody = (await auditRes.json()) as {
      items: Array<{ action: string; metadata: Record<string, unknown> }>;
    };
    const actions = new Set(auditBody.items.map((a) => a.action));
    assert.ok(actions.has('auth.bootstrap_super_admin'));
    assert.ok(actions.has('school_settings.update'));
    assert.ok(actions.has('users.create'));
    assert.ok(actions.has('authz.permission_denied'));
    assert.ok(actions.has('authz.privilege_escalation_blocked'));
    assert.ok(actions.has('authz.idor_session_revoke_blocked'));
    assert.ok(actions.has('auth.login.lockout_triggered'));
    assert.ok(actions.has('auth.logout'));

    const serializedAudits = JSON.stringify(auditBody.items);
    assert.equal(serializedAudits.includes(superPassword), false);
    assert.equal(serializedAudits.includes(editorPwd), false);
    assert.equal(serializedAudits.includes(superCsrf), false);
    assert.equal(serializedAudits.includes('$2b$'), false);
    assert.equal(serializedAudits.includes('$2a$'), false);
  } finally {
    await harness.close();
  }
});
