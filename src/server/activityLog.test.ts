import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { activityLogMiddleware, describeActivity } from './activityLog.ts';

test('describes registry changes with action, module and record id', () => {
  assert.deepEqual(describeActivity('PUT', '/api/swine-records/abc-123'), { action: 'update', tableName: 'swine_records', entityId: 'abc-123' });
  assert.deepEqual(describeActivity('PATCH', '/api/swine/abc/archive'), { action: 'archive', tableName: 'swine_records', entityId: 'abc' });
  assert.deepEqual(describeActivity('POST', '/api/swine-records/import'), { action: 'import', tableName: 'swine_records', entityId: null });
  assert.deepEqual(describeActivity('DELETE', '/api/certificates/HN-0001'), { action: 'delete', tableName: 'certificates', entityId: 'HN-0001' });
  assert.deepEqual(describeActivity('POST', '/api/accounts/u1/reset-password'), { action: 'reset_password', tableName: 'users', entityId: 'u1' });
  assert.deepEqual(describeActivity('PUT', '/api/module-data/biosecurity_audits'), { action: 'update', tableName: 'module:biosecurity_audits', entityId: null });
  assert.deepEqual(describeActivity('POST', '/api/auth/login'), { action: 'sign_in', tableName: 'auth', entityId: null });
});

test('does not log reads, chat, pulls or the log endpoint itself', () => {
  for (const [method, path] of [['GET', '/api/swine-records'], ['POST', '/api/assistant/chat'], ['POST', '/api/public/assistant/chat'], ['POST', '/api/sync/pull'], ['POST', '/api/activity-log/export'], ['PATCH', '/api/messages/m1/read']]) {
    assert.equal(describeActivity(method, path), null, `${method} ${path}`);
  }
});

async function serve(pool: { query: (...args: any[]) => Promise<any> }, status: number) {
  const app = express();
  app.use(express.json());
  app.use(activityLogMiddleware(pool as any, () => ({ userId: 'auth-1', username: 'focal.ambacon', role: 'focal', assignedBarangay: 'Ambacon' })));
  app.all('/api/*', (_req, res) => { res.status(status).json({ ok: status < 300 }); });
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

test('writes one log row for a successful change without storing the request body', async () => {
  const calls: any[][] = [];
  const { server, base } = await serve({ query: async (...args) => { calls.push(args); return { rows: [] }; } }, 200);
  try {
    const response = await fetch(base + '/api/swine-records/00000000-0000-4000-8000-000000000001', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ farmerContact: '09171234567', password: 'secret' }) });
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    const params = calls[0][1];
    assert.equal(params[2], 'update');
    assert.equal(params[3], 'swine_records');
    assert.equal(params[4], '00000000-0000-4000-8000-000000000001');
    assert.doesNotMatch(params[5], /09171234567|secret/);
    assert.match(params[5], /"username":"focal.ambacon"/);
  } finally { server.close(); }
});

test('failed changes are not logged, failed sign-ins are, and a log failure never breaks the response', async () => {
  const calls: any[][] = [];
  let { server, base } = await serve({ query: async (...args) => { calls.push(args); return { rows: [] }; } }, 403);
  try {
    await fetch(base + '/api/accounts/x', { method: 'DELETE' });
    assert.equal(calls.length, 0);
    await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'Someone@Example.org', password: 'x' }) });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][1][2], 'sign_in_failed');
    assert.match(calls[0][1][5], /someone@example.org/);
    assert.doesNotMatch(calls[0][1][5], /"password"/);
  } finally { server.close(); }
  ({ server, base } = await serve({ query: async () => { throw new Error('database down'); } }, 201));
  try {
    const response = await fetch(base + '/api/certificates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), { ok: true });
  } finally { server.close(); }
});
