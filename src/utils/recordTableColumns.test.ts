import test from 'node:test';
import assert from 'node:assert/strict';
import { recordPrintColumns, recordTableExtraColumns } from './registryFieldUtils.ts';

// Field ids/keys/labels as in the live registry form.
const f = (id: string, fieldKey: string, label: string) => ({ field: { id, label, fieldKey, type: 'text' } as any, fieldKey });
const live = [
  f('fld_barangay', 'barangay_location', 'Barangay Location'), f('fld_capacity', 'total_pen_capacity_heads', 'Total Pen Capacity (Heads)'),
  f('fld_sitio', 'sitio_purok_zone', 'Sitio / Purok / Zone'), f('fld_farm_classification', 'farm_classification', 'Farm Classification'),
  f('fld_farmer_name', 'farmer_full_name', 'Farmer Full Name'), f('fld_contact_phone', 'contact_number', 'Contact Number'),
  f('fld_rsbsa_id', 'rsbsa_reference_number', 'RSBSA Reference Number'), f('fld_email', 'email_address', 'Email Address'),
  f('fld_ear_tag', 'ear_tag_microchip_id', 'Ear Tag / Microchip ID'), f('fld_breed', 'swine_breed', 'Breed'),
  f('fld_swine_category', 'swine_classification_stage', 'Swine Classification / Stage'), f('fld_weight_kg', 'live_weight_kg', 'Live Weight (kg)'),
  f('fld_gender', 'gender_castration_status', 'Sex'), f('fld_birth_date', 'estimated_farrowing_birth_date', 'Estimated Farrowing / Birth Date'),
  f('fld_asf_clearance_status', 'asf_biosurveillance_status', 'ASF Biosurveillance Status'), f('fld_ready_to_sell', 'ready_for_takeoff_commercial_sale', 'Ready for Take-Off / Commercial Sale'),
  f('custom_breed_copy', 'breed_2', 'Breed'), f('fld_estimated_price', 'estimated_market_price_php', 'Estimated Market Price (PHP)'),
];

test('records table: no extra column repeats a fixed column, a retired field or another extra column', () => {
  const ids = recordTableExtraColumns(live).map(item => item.field.id);
  for (const repeated of ['fld_breed', 'fld_gender', 'fld_contact_phone', 'fld_ready_to_sell', 'fld_rsbsa_id', 'fld_ear_tag', 'fld_farmer_name', 'fld_barangay', 'fld_birth_date', 'fld_weight_kg', 'custom_breed_copy']) {
    assert.ok(!ids.includes(repeated), `${repeated} must not be an extra column`);
  }
  assert.deepEqual(ids, ['fld_capacity', 'fld_sitio', 'fld_email', 'fld_asf_clearance_status', 'fld_estimated_price']);
});

test('records print: Pig ID Tag is not offered twice, RSBSA is gone, labels are unique', () => {
  const ids = recordPrintColumns(live).map(item => item.field.id);
  assert.ok(!ids.includes('fld_ear_tag') && !ids.includes('fld_rsbsa_id') && !ids.includes('custom_breed_copy'));
  assert.ok(ids.includes('fld_breed') && ids.includes('fld_gender') && ids.includes('fld_farmer_name'));
});
