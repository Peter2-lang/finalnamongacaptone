import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicRegistrySummary, PUBLIC_REGISTRY_SQL } from './publicRegistry.ts';
const base = { farmers: 2, barangays: [{ id:'b',name:'Ambacon',code:'AMB',swineCount:0,readyToSellCount:0 }],audits:[] };
test('real zero records remain zero; missing approved assessments are unavailable', () => {
 const data=publicRegistrySummary(base);
 assert.equal(data.barangays[0].focalPersonName,null); assert.equal(data.activeSwine,0); assert.equal(data.readyToSell,0); assert.equal(data.coveredBarangays,1); assert.equal(data.registeredFarmers,2); assert.equal(data.compliancePercent,null); assert.equal(data.barangays[0].riskLevel,null);
});
test('only latest approved valid assessment contributes; private fields never returned', () => {
 const audit={id:'1',barangay:'Ambacon',auditDate:'2026-11-01',reviewStatus:'approved',asfZone:'yellow',auditorName:'PRIVATE',notes:'PRIVATE',footbathsOperational:true,vehicleDisinfectionStation:true,quarantineCheckpointActive:true,deadSwineDisposalFacility:true,swillFeedingBanEnforced:true,visitorLogCompliance:true,waterChlorination:true,perimeterFencingAudit:true};
 const data=publicRegistrySummary({...base,audits:[audit,{...audit,id:'2',reviewStatus:'draft',auditDate:'2026-11-02',asfZone:'green'}]});
 assert.equal(data.assessedBarangays,1); assert.equal(data.barangays[0].riskLevel,'green'); assert.equal(data.compliancePercent,0); assert.equal(JSON.stringify(data).includes('PRIVATE'),false);
 assert.equal(publicRegistrySummary({...base,audits:[{...audit,footbathsOperational:null}]}).compliancePercent,null);
});
test('SQL counts distinct farmer identities and excludes archived, inactive, sold and deceased swine',()=>{
 assert.match(PUBLIC_REGISTRY_SQL,/count\(DISTINCT id\)/); assert.match(PUBLIC_REGISTRY_SQL,/s.is_archived = FALSE/); assert.match(PUBLIC_REGISTRY_SQL,/is_active/); assert.match(PUBLIC_REGISTRY_SQL,/'sold', 'deceased'/); assert.match(PUBLIC_REGISTRY_SQL,/s.ready_to_sell = TRUE/); assert.match(PUBLIC_REGISTRY_SQL,/LEFT JOIN/);
});

test('canonical assessment IDs cannot be overridden by a matching display name',()=>{
 const audit={id:'a',reviewStatus:'approved',barangayId:'different',barangay:'Ambacon',auditDate:'2026-11-01',asfZone:'green'};
 assert.equal(publicRegistrySummary({...base,audits:[audit]}).assessedBarangays,0);
});
test('malformed aggregate and assessment results fail instead of reporting zero',()=>{
 assert.throws(()=>publicRegistrySummary(null));
 assert.throws(()=>publicRegistrySummary({...base,audits:{invalid:true}}));
 assert.throws(()=>publicRegistrySummary({...base,farmers:'invalid'}));
});

test('duplicate or invalid barangay aggregates fail closed',()=>{
 assert.throws(()=>publicRegistrySummary({...base,barangays:[base.barangays[0],base.barangays[0]]}));
 assert.throws(()=>publicRegistrySummary({...base,barangays:[{...base.barangays[0],swineCount:null,readyToSellCount:2}]}));
});

test('ASF cases drive the published zone: red for the case, yellow for bordering barangays',()=>{
 const rows={farmers:1,audits:[],incidents:[],barangays:[
  {id:'a',name:'Ambacon',code:'AMB',swineCount:3,readyToSellCount:0,asfPositive:1},
  {id:'b',name:'Tawog',code:'TAW',swineCount:2,readyToSellCount:0},
  {id:'c',name:'Salog',code:'SAL',swineCount:2,readyToSellCount:0}]};
 const data=publicRegistrySummary(rows);
 assert.deepEqual(data.barangays.map((b:any)=>b.riskLevel),['red','yellow',null]);
});
