import type express from 'express';
import type { Pool } from 'pg';

/**
 * Record-level activity log ("who did what, when") for audits and the Data Privacy Act (RA 10173).
 * Every successful create/update/delete/archive request, every export of registry data, and every
 * sign-in attempt is written to public.audit_logs. Request bodies are NOT stored (they can contain
 * personal data and passwords): only the action, module, record id, actor and outcome.
 */

export interface ActivityDescription {
  action: string;
  tableName: string;
  entityId: string | null;
}

const MODULES: Array<[RegExp, string]> = [
  [/^\/api\/(swine-records|swine)(\/|$)/, 'swine_records'],
  [/^\/api\/certificates(\/|$)/, 'certificates'],
  [/^\/api\/accounts(\/|$)/, 'users'],
  [/^\/api\/barangays(\/|$)/, 'barangays'],
  [/^\/api\/legal-documents(\/|$)/, 'legal_documents'],
  [/^\/api\/messages(\/|$)/, 'messages'],
  [/^\/api\/media(\/|$)/, 'media'],
  [/^\/api\/module-data\/([a-z_]+)/, 'module:$1'],
  [/^\/api\/(registry-schema|admin\/registry-form-schema)(\/|$)/, 'registry_form'],
  [/^\/api\/(config\/master|admin\/landing-cms|admin\/sidebar-theme|landing-config|landing\/settings|settings)(\/|$)/, 'system_configuration'],
  [/^\/api\/sync\/push$/, 'offline_sync'],
  [/^\/api\/auth\/profile$/, 'own_profile'],
];

// Requests that change nothing persistent, or are already logged elsewhere.
const NOT_LOGGED = /^\/api\/(assistant\/chat|public\/|sync\/pull|storage\/upload-url|admin\/database\/test|config\/master\/audit-log|activity-log|messages\/[^/]+\/read)/;

const UUIDISH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function describeActivity(method: string, path: string): ActivityDescription | null {
  const verb = method.toUpperCase();
  if (path === '/api/auth/login' || path === '/api/auth/superadmin-login') {
    return verb === 'POST' ? { action: 'sign_in', tableName: 'auth', entityId: null } : null;
  }
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(verb) || NOT_LOGGED.test(path)) return null;
  const match = MODULES.find(([pattern]) => pattern.test(path));
  if (!match) return null;
  const tableName = match[1] === 'module:$1' ? `module:${path.match(match[0])?.[1] || 'data'}` : match[1];
  const segments = path.split('/').filter(Boolean);
  let action = verb === 'POST' ? 'create' : verb === 'DELETE' ? 'delete' : 'update';
  if (/\/archive$/.test(path)) action = 'archive';
  else if (/\/sell$/.test(path)) action = 'mark_sold';
  else if (/\/(import)$/.test(path)) action = 'import';
  else if (/\/bulk-delete$/.test(path)) action = 'bulk_delete';
  else if (/\/reset-password$/.test(path)) action = 'reset_password';
  else if (/\/publish$/.test(path)) action = 'publish';
  else if (/\/restore\//.test(path)) action = 'restore';
  else if (/\/upload$/.test(path) || /\/attachments$/.test(path)) action = 'upload';
  else if (path === '/api/sync/push') action = 'offline_sync';
  // The record id is the path segment after the module name, when the route has one.
  const moduleIndex = segments.findIndex(segment => ['swine-records', 'swine', 'certificates', 'accounts', 'barangays', 'legal-documents', 'messages', 'media', 'registry-schema', 'items'].includes(segment));
  const candidate = moduleIndex >= 0 ? segments[moduleIndex + 1] : undefined;
  const entityId = candidate && !['archive', 'sell', 'import', 'bulk-delete', 'upload', 'reset-password', 'attachments'].includes(candidate)
    ? decodeURIComponent(candidate).slice(0, 200)
    : null;
  return { action, tableName, entityId };
}

export interface ActivityEntry extends ActivityDescription {
  authUserId: string | null;
  username: string;
  role: string;
  barangay: string;
  method: string;
  path: string;
  status: number;
  ip: string;
  /** Only for exports/sign-in: small, non-sensitive details (never request bodies). */
  details?: Record<string, string | number | boolean>;
}

export async function recordActivity(pool: Pick<Pool, 'query'>, entry: ActivityEntry): Promise<void> {
  const newData = {
    method: entry.method,
    path: entry.path.slice(0, 300),
    status: entry.status,
    outcome: entry.status < 400 ? 'success' : 'failed',
    username: entry.username.slice(0, 120),
    role: entry.role,
    barangay: entry.barangay,
    ip: entry.ip.slice(0, 64),
    entityId: entry.entityId,
    ...(entry.details || {}),
  };
  await pool.query(
    `INSERT INTO public.audit_logs (user_id, barangay_id, action, table_name, record_id, new_data)
     VALUES (
       (SELECT u.id FROM public.users u WHERE $1::text IS NOT NULL AND (u.auth_user_id::text = $1 OR u.id::text = $1) LIMIT 1),
       (SELECT b.id FROM public.barangays b WHERE $2::text <> '' AND lower(b.name) = lower($2) LIMIT 1),
       $3, $4, $5::uuid, $6::jsonb
     )`,
    [entry.authUserId, entry.barangay, entry.action, entry.tableName,
      entry.entityId && UUIDISH.test(entry.entityId) ? entry.entityId : null, JSON.stringify(newData)],
  );
}

type ContextReader = (req: express.Request) => { userId: string; username: string; role: string; assignedBarangay: string };

/**
 * Writes the log row before the response is finished, so it is not lost when a serverless
 * function is frozen right after responding. A logging failure never changes the response.
 */
export function activityLogMiddleware(pool: Pick<Pool, 'query'>, readContext: ContextReader, timeoutMs = 1500): express.RequestHandler {
  return (req, res, next) => {
    const description = describeActivity(req.method, req.path);
    if (!description) return next();
    const originalEnd = res.end.bind(res) as (...args: unknown[]) => express.Response;
    let ended = false;
    (res as any).end = (...args: unknown[]) => {
      if (ended) return res;
      ended = true;
      const status = res.statusCode;
      const isSignIn = description.action === 'sign_in';
      // Sign-ins are logged whether they succeed or fail; changes only when they succeed.
      if (!isSignIn && (status < 200 || status >= 300)) return originalEnd(...args);
      const context = readContext(req);
      const attemptedLogin = String(req.body?.email || req.body?.username || '').trim().toLowerCase().slice(0, 120);
      const entry: ActivityEntry = {
        ...description,
        action: isSignIn ? (status < 300 ? 'sign_in' : 'sign_in_failed') : description.action,
        authUserId: context.userId || null,
        username: isSignIn ? attemptedLogin || 'unknown' : context.username,
        role: context.role,
        barangay: context.assignedBarangay,
        method: req.method,
        path: req.path,
        status,
        ip: req.ip || '',
      };
      const timeout = new Promise<void>(resolve => setTimeout(resolve, timeoutMs));
      void Promise.race([recordActivity(pool, entry), timeout])
        .catch(error => console.error('[AUDIT] activity_log_write_failed', { action: entry.action, table: entry.tableName, message: String(error?.message || error).slice(0, 200) }))
        .finally(() => originalEnd(...args));
      return res;
    };
    next();
  };
}
