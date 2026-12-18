import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllActiveFields, isAutoAssignedTagField, isDuplicateOrRetiredField, isRetiredRegistryField, normalizeRegistrySchema, RECORD_SUMMARY_FIELD_IDS } from './registryFieldUtils.ts';
import { INITIAL_REGISTRY_FORM_SCHEMA } from '../data/initialFormSchema.ts';
import type { RegistryFormSchema } from '../types.ts';

// Shape of the live, previously saved form settings (old labels, RSBSA shown).
const saved: RegistryFormSchema = {
  ...INITIAL_REGISTRY_FORM_SCHEMA,
  sections: INITIAL_REGISTRY_FORM_SCHEMA.sections.map(section => ({
    ...section,
    fields: section.fields.map(field =>
      field.id === 'fld_breed' ? { ...field, label: 'Swine Breed', placeholder: 'Select Swine Breed' }
      : field.id === 'fld_gender' ? { ...field, label: 'Gender / Castration Status' }
      : field.id === 'fld_rsbsa_id' ? { ...field, visible: true, fieldKey: 'rsbsa_reference_number' }
      : field.id === 'fld_farmer_name' ? { ...field, helpText: 'Must match official government ID / RSBSA' }
      : field),
  })),
};
const all = (schema: RegistryFormSchema) => schema.sections.flatMap(section => section.fields);

test('saved forms get one Breed and one Sex label and no RSBSA', () => {
  const fields = all(normalizeRegistrySchema(saved));
  assert.equal(fields.find(f => f.id === 'fld_breed')?.label, 'Breed');
  assert.equal(fields.find(f => f.id === 'fld_breed')?.placeholder, 'Select breed');
  assert.equal(fields.find(f => f.id === 'fld_gender')?.label, 'Sex');
  assert.equal(fields.find(f => f.id === 'fld_rsbsa_id')?.visible, false);
  assert.equal(fields.find(f => f.id === 'fld_farmer_name')?.helpText, 'Must match official government ID');
  assert.ok(!fields.some(f => /rsbsa/i.test(`${f.helpText} ${f.visible !== false ? f.label : ''}`)));
});

test('RSBSA is never an active field, even if an admin re-enables it', () => {
  const ids = getAllActiveFields(saved).map(item => item.field.id);
  assert.ok(!ids.includes('fld_rsbsa_id'));
  assert.ok(ids.includes('fld_breed') && ids.includes('fld_gender'));
  assert.equal(isRetiredRegistryField({ id: 'custom_1', fieldKey: 'rsbsa_reference_number', label: 'RSBSA No.', type: 'text', required: false } as any), true);
});

test('the auto-assigned ear tag and the summary fields are recognised', () => {
  const field = (id: string) => all(saved).find(f => f.id === id)!;
  assert.equal(isAutoAssignedTagField(field('fld_ear_tag')), true);
  assert.equal(isAutoAssignedTagField(field('fld_breed')), false);
  for (const id of ['fld_breed', 'fld_gender', 'fld_birth_date', 'fld_rsbsa_id']) assert.equal(isDuplicateOrRetiredField(field(id), RECORD_SUMMARY_FIELD_IDS), true, id);
  assert.equal(isDuplicateOrRetiredField(field('fld_health_notes'), RECORD_SUMMARY_FIELD_IDS), false);
});
