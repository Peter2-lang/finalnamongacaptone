import {test,expect} from '@playwright/test';
import {fixture} from './support/sessionFixture';

test('admin pins swine without GPS; auto pins show as approximate',async({page},info)=>{
 test.skip(info.project.name==='mobile','Covered on desktop.');
 const pinned={latitude:10.401804141,longitude:125.18452409};
 const records=[
  {id:'00000000-0000-4000-8000-000000000301',pigIdTag:'HIN-2026-0301',farmerName:'No GPS',barangay:'Salog',swineType:'grower',status:'healthy',isArchived:false,registeredAt:'2026-01-01',latitude:0,longitude:0},
  {id:'00000000-0000-4000-8000-000000000302',pigIdTag:'HIN-2026-0302',farmerName:'Pinned',barangay:'Ambacon',swineType:'grower',status:'healthy',isArchived:false,registeredAt:'2026-01-01',...pinned,customFields:{gpsAutoPinned:pinned}},
 ];
 await fixture(page,'admin',{records});
 const calls:any[]=[];
 await page.route('**/api/admin/gis/auto-pin',async route=>{
  const body=route.request().postDataJSON();calls.push(body);
  await route.fulfill({json:{success:true,preview:!body.apply,records:1,farms:1,alreadyLocated:1,byBarangay:{Salog:{records:1,farms:1}},skippedCount:0,...(body.apply?{updated:1}:{})}});
 });
 await page.goto('/gis?ui_swinePins=true');
 await expect(page.getByText('1 approximate pins (≈)',{exact:false})).toBeVisible({timeout:60000});
 await expect(page.locator('.swine-map-marker').filter({hasText:'≈ HIN-2026-0302'})).toHaveCount(1);
 await page.getByRole('button',{name:'Pin 1 swine without GPS'}).click();
 const dialog=page.getByRole('dialog',{name:'Pin swine without GPS'});
 await expect(dialog).toContainText('1 swine with GPS will not be touched');
 await expect(dialog.getByRole('cell',{name:'Salog'})).toBeVisible();
 await dialog.getByRole('button',{name:'Pin 1 swine'}).click();
 await expect(dialog).toContainText('Done: 1 swine in 1 farms were pinned.');
 expect(calls.map(call=>call.apply)).toEqual([false,true]);
});
