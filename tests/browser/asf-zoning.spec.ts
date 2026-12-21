import {test,expect} from '@playwright/test';
import {fixture} from './support/sessionFixture';
import {HINUNANGAN_BARANGAYS} from '../../src/data/barangays';
import {BARANGAY_NEIGHBORS} from '../../src/data/barangayNeighbors';

const barangays=HINUNANGAN_BARANGAYS.map(b=>({id:b.id,name:b.name,code:b.code,latitude:b.latitude,longitude:b.longitude,riskLevel:'green'}));
const pig=(id:string,barangay:string,status:string)=>({id:`00000000-0000-4000-8000-0000000002${id}`,pigIdTag:`HIN-2026-02${id}`,farmerName:'Fixture',barangay,swineType:'grower',status,isArchived:false,registeredAt:'2026-01-01'});
const stat=(page:any,label:string)=>page.getByText(label,{exact:true}).locator('xpath=following-sibling::span[1]');

test('no ASF case: all 40 barangays green, with the zone guide',async({page},info)=>{
 test.skip(info.project.name==='mobile','Covered on desktop.');
 await fixture(page,'admin',{records:[pig('01','Calag-itan','healthy'),pig('02','Catublian','healthy')],barangays});
 await page.goto('/biosecurity');
 await expect(page.getByText('ASF Zone Guide',{exact:false})).toBeVisible({timeout:60000});
 await expect(stat(page,'Green Zone (Safe)')).toHaveText('40');
 await expect(stat(page,'Yellow Zone (Buffer)')).toHaveText('0');
 await expect(stat(page,'Red Zone (Infected)')).toHaveText('0');
 await expect(page.getByText('RED — Infected')).toBeVisible();
 await expect(page.getByText('YELLOW — Buffer / Surveillance')).toBeVisible();
 await expect(page.getByText('GREEN — Free')).toBeVisible();
});

test('a confirmed ASF pig makes its barangay red and the bordering barangays yellow',async({page},info)=>{
 test.skip(info.project.name==='mobile','Covered on desktop.');
 await fixture(page,'admin',{records:[pig('03','Ambacon','asf_positive')],barangays});
 await page.goto('/biosecurity');
 await expect(page.getByText('ASF Zone Guide',{exact:false})).toBeVisible({timeout:60000});
 await expect(stat(page,'Red Zone (Infected)')).toHaveText('1');
 await expect(stat(page,'Yellow Zone (Buffer)')).toHaveText(String(BARANGAY_NEIGHBORS.Ambacon.length));
 await expect(stat(page,'Green Zone (Safe)')).toHaveText(String(40-1-BARANGAY_NEIGHBORS.Ambacon.length));
 await page.getByRole('button',{name:'Log Biosecurity Incident'}).click();
 await expect(page.getByRole('option',{name:/Confirmed ASF Case/})).toHaveCount(1);
});
