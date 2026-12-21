import {test,expect} from '@playwright/test';
import {fixture} from './support/sessionFixture';
import {HINUNANGAN_BARANGAYS} from '../../src/data/barangays';

// The GIS zones must match Barangay Biosecurity: declared zones from the barangay records,
// open incidents from the incident log, and swine density never painted in ASF colours.
test('GIS ASF zones come from Barangay Biosecurity data, not static or density colours',async({page},info)=>{
 test.skip(info.project.name==='mobile','Same map; covered on desktop.');
 const barangays=HINUNANGAN_BARANGAYS.map(b=>({id:b.id,name:b.name,code:b.code,latitude:b.latitude,longitude:b.longitude,riskLevel:'green'}));
 const records=Array.from({length:12},(_,i)=>({id:`00000000-0000-4000-8000-0000000001${String(i).padStart(2,'0')}`,pigIdTag:`HIN-2026-01${String(i).padStart(2,'0')}`,farmerName:'Fixture',barangay:'Salog',swineType:'grower',status:'healthy',isArchived:false,registeredAt:'2026-01-01'}));
 await fixture(page,'admin',{records,barangays});
 await page.route('**/api/module-data/biosecurity_incidents',route=>route.fulfill({json:{success:true,data:[
  {id:'i1',barangay:'Ambacon',reportDate:'2026-12-01',type:'suspected_symptoms',severity:'high',description:'Fever',reportedBy:'Focal',actionTaken:'',resolved:false,updatedAt:'2026-12-01'},
  {id:'i2',barangay:'Salog',reportDate:'2026-11-01',type:'mortality',severity:'low',description:'Closed',reportedBy:'Focal',actionTaken:'Done',resolved:true,updatedAt:'2026-11-02'},
 ]}}));
 await page.goto('/gis?ui_boundaries=true');
 await expect(page.locator('.leaflet-overlay-pane path.leaflet-interactive').first()).toBeVisible({timeout:60000});
 // No barangay is red or yellow: every declared zone is green.
 const strokes=()=>page.locator('.leaflet-overlay-pane path.leaflet-interactive').evaluateAll(paths=>paths.map(p=>({stroke:p.getAttribute('stroke'),dash:p.getAttribute('stroke-dasharray')})));
 // Incidents load after the map; wait for them before checking the outlines.
 await expect(page.getByText('Open incidents · 1')).toBeVisible();
 await expect(page.getByText('Red (Infected) · 0')).toBeVisible();
 // Only the barangay with an unresolved incident (Ambacon) has the dashed red outline.
 await expect.poll(async()=>(await strokes()).filter(s=>s.stroke==='#dc2626'&&s.dash==='6 4').length).toBe(1);
 expect((await strokes()).filter(s=>s.stroke==='#d97706')).toHaveLength(0);
 // Swine density fill uses the blue scale, never ASF colours.
 await page.goto('/gis?ui_boundaries=true&ui_heatmap=true');
 await expect(page.locator('.leaflet-overlay-pane path.leaflet-interactive').first()).toBeVisible({timeout:60000});
 const fills=await page.locator('.leaflet-overlay-pane path.leaflet-interactive').evaluateAll(paths=>paths.map(p=>p.getAttribute('fill')));
 expect(fills.some(f=>['#1e3a8a','#2563eb','#60a5fa','#bfdbfe'].includes(String(f)))).toBe(true);
 expect(fills.filter(f=>f==='#dc2626'||f==='#d97706')).toHaveLength(0);
 await expect(page.getByText('Barangay fill shows swine density',{exact:false})).toBeVisible();
});
