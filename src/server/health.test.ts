import { successfulSchemaRows } from './testSupport/schemaFixture.ts';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { once } from 'node:events';
import type { PoolClient } from 'pg';
import type { AddressInfo } from 'node:net';

// Intentionally absent DATABASE_URL must not crash the Vercel module import.
delete process.env.DATABASE_URL;
delete process.env.SUPABASE_DATABASE_URL;
delete process.env.POSTGRES_URL;
process.env.SUPABASE_URL = process.env.VITE_SUPABASE_URL = 'https://testproject.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
process.env.HEALTH_CACHE_MS = '0'; // each test swaps dependency stubs between requests
const { default: app } = await import('./vercelEntry.ts');
const { pool } = await import('../db/index.ts');
const { supabaseAdminClient } = await import('../lib/supabaseServer.ts');
assert.ok(supabaseAdminClient);
supabaseAdminClient.auth.admin.listUsers = async () => ({ data: { users: [], aud: 'authenticated' }, error: null }) as any;
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); await pool.end(); });

test('lightweight database connectivity check requires an authenticated application session', async () => {
  const response = await fetch(base + '/api/connectivity');
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    success: false,
    error: 'Your session has expired. Please sign in again.',
  });
});

test('missing database configuration returns sanitized 503 JSON after cold start', async () => {
  const response = await fetch(base + '/api/health');
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.status, 'unhealthy');
  assert.equal(body.database_error_kind, 'configuration_error');
  assert.equal(body.schema, 'not_checked');
  assert.doesNotMatch(JSON.stringify(body), /postgresql:\/\/|sb_secret|stack|password/i);
});

test('database authentication failure is unavailable rather than an HTTP 500 crash', async () => {
  pool.connect = async () => { throw Object.assign(new Error('private connection details'), { code: '28P01' }); };
  const response = await fetch(base + '/api/health');
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.database_error_kind, 'authentication_failed');
  assert.doesNotMatch(JSON.stringify(body), /private connection details/);
});

test('TLS failures preserve safe exact codes and omit connection details', async () => {
  pool.connect = async () => { throw new Error('private SQL', { cause: Object.assign(new Error('postgresql://user:private-password@host/db'), { code: 'SELF_SIGNED_CERT_IN_CHAIN' }) }); };
  const response = await fetch(base + '/api/health');
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.database_error_kind, 'tls_error');
  assert.equal(body.database_error_code, 'SELF_SIGNED_CERT_IN_CHAIN');
  assert.equal(body.database_tls_reason, 'untrusted_certificate_chain');
  assert.doesNotMatch(JSON.stringify(body), /private|postgresql:|SELECT/);
});

test('schema failure is distinct from successful connectivity and identifies the known column', async () => {
  let released = false;
  pool.connect = async () => ({ query: async (sql: string) => {
    if (sql.includes('public."issued_certificates"')) throw Object.assign(new Error('column "control_number" does not exist'), { code: '42703' });
    return { rows: successfulSchemaRows(sql) };
  }, release: () => { released = true; } } as unknown as PoolClient);
  const response = await fetch(base + '/api/health');
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.database, 'connected');
  assert.equal(body.schema, 'not_ready');
  assert.equal(body.cloud, 'unavailable');
  assert.equal(body.status, 'unhealthy');
  assert.deepEqual(body.schema_error, { table: 'issued_certificates', column: 'control_number' });
  assert.equal(body.database_error_code, '42703');
  assert.doesNotMatch(JSON.stringify(body), /SELECT|LIMIT|stack|password/);
  assert.equal(released, true);
});

test('failed SELECT 1 reports connectivity failure without claiming a schema check', async () => {
  let released = false;
  const queries: string[] = [];
  pool.connect = async () => ({ query: async (sql: string) => {
    queries.push(sql);
    throw Object.assign(new Error('private details'), { code: 'ECONNRESET' });
  }, release: () => { released = true; } } as unknown as PoolClient);
  const response = await fetch(base + '/api/health');
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.database, 'error');
  assert.equal(body.schema, 'not_checked');
  assert.deepEqual(queries, ['SELECT 1']);
  assert.equal(released, true);
});

test('healthy requires read-only schema probes and working auth', async () => {
  const queries: string[] = [];
  pool.connect = async () => ({ query: async (sql: string) => { queries.push(sql); return { rows: successfulSchemaRows(sql) }; }, release() {} } as unknown as PoolClient);
  const response = await fetch(base + '/api/health');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'healthy');
  assert.equal(body.database, 'connected');
  assert.equal(body.schema, 'ready');
  assert.equal(body.cloud, 'online');
  assert.ok(queries.length > 5);
  assert.equal(queries[0], 'SELECT 1');
  assert.ok(queries.some(sql => sql.includes('pg_catalog.pg_attribute')));
  assert.ok(queries.some(sql => sql.includes('to_regclass')));
});

test('auth outage and project mismatch cannot report cloud connected', async () => {
  supabaseAdminClient.auth.admin.listUsers = async () => { throw new Error('private auth failure'); };
  let response = await fetch(base + '/api/health');
  assert.equal(response.status, 503);
  assert.equal((await response.json()).authentication, 'unavailable');
  process.env.VITE_SUPABASE_URL = 'https://different.supabase.co';
  response = await fetch(base + '/api/health');
  assert.equal((await response.json()).configuration_error, 'project_mismatch');
});

test('existing columns with incompatible ID types cannot report schema ready', async () => {
  process.env.VITE_SUPABASE_URL = 'https://testproject.supabase.co';
  pool.connect = async () => ({ query: async (sql: string) => {
    const rows = successfulSchemaRows(sql) as any[];
    if (sql.includes('pg_catalog.pg_attribute')) {
      const swineId = rows.find(row => row.table_name==='swine_records' && row.column_name==='id');
      swineId.data_type='text';
    }
    return { rows };
  }, release() {} } as unknown as PoolClient);
  const response = await fetch(base+'/api/health');
  const body = await response.json();
  assert.equal(response.status,503);
  assert.equal(body.database,'connected');
  assert.equal(body.schema,'not_ready');
  assert.equal(body.database_error_code,'SCHEMA_TYPE_MISMATCH');
  assert.deepEqual(body.schema_error,{table:'swine_records',column:'id'});
});
