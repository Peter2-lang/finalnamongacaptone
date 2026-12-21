import { strict as assert } from 'node:assert';
import { formatCertificateTemplateDatabaseError } from './certificateTemplateDatabaseError';

const missingColumn = formatCertificateTemplateDatabaseError(
  Object.assign(new Error('column ct.template_data does not exist'), { code: '42703' }),
);
assert.equal(missingColumn.code, '42703');
assert.match(missingColumn.message, /ct\.template_data/);
assert.match(missingColumn.message, /intended Supabase project/);
assert.doesNotMatch(missingColumn.message, /outdated|apply.*migration/i);

const missingRelation = formatCertificateTemplateDatabaseError(
  Object.assign(new Error('relation does not exist'), { code: '42P01' }),
);
assert.equal(missingRelation.code, '42P01');

const sharedScope = formatCertificateTemplateDatabaseError(
  Object.assign(new Error('null value in column "barangay_id" of relation "certificate_templates" violates not-null constraint'), { code: '23502' }),
);
assert.match(sharedScope.message, /all barangays/);
assert.equal(formatCertificateTemplateDatabaseError(new Error('Enter a template name.')).message, 'Enter a template name.');
assert.match(formatCertificateTemplateDatabaseError(new TypeError('x is undefined')).message, /Check server logs/);

console.log('Certificate template database diagnostics tests passed.');