import {test,expect} from '@playwright/test';
test('add-swine form fills farm classification, age and import IDs automatically and locks them',async({page},info)=>{
 test.skip(info.project.name==='mobile','Same component; covered on desktop.');
 await page.setViewportSize({width:1300,height:1000});
 await page.route('**/api/**',r=>r.fulfill({json:{success:true,data:{},settings:{}}}));
 await page.goto('/tests/browser/component-harness.html');
 await page.waitForFunction(()=>Boolean((window as any).auditCreateRoot));
 await page.evaluate(async()=>{
  const load=(p:string)=>import(/* @vite-ignore */ p);
  const React=(window as any).auditReact;const {SwineForm}=await load('/src/components/registry/SwineForm.tsx');
  const {storageService}=await load('/src/services/storageService.ts');
  const schema=storageService.getRegistryFormSchema();
  const sec=schema.sections[0];
  const mk=(id:string,fieldKey:string,label:string,type='text',options?:string[])=>({id,fieldKey,label,type,options,required:false,visible:true,isCustom:true,helpText:'Confirmed custom field from records import'});
  sec.fields.push(mk('fld_import_source_batch_id','source_batch_id','Source Batch Id'),mk('fld_import_source_farmer_id','source_farmer_id','Source Farmer Id'),mk('fld_import_age_months','age_months','Age Months','number'),mk('fld_import_source_type','source_type','Source Type','dropdown',['import','manual']));
  storageService.cacheRegistryFormSchema(schema);
  const host=document.createElement('div');document.body.replaceChildren(host);
  (window as any).auditCreateRoot(host).render(React.createElement(SwineForm,{barangays:[],currentUser:{id:'a',role:'admin'},initialFarmer:{id:'farmer-uuid-1',farmerName:'MARIFEI C. MATE',farmerContact:'09171234567',farmerAddress:'Purok 1',barangay:'Ambacon'},
   farmerContext:{registeredHeads:14,penCapacity:12,autoCustomValues:{source_farmer_id:'LEGACY-F-0042'},registrationBatchId:'REG-20261221-ABC123'},
   onSuccess:()=>{},onOpenBatchModal:()=>{},onCollectDraft:(d:any)=>{(window as any).draft=d;}}));
 });
 await page.waitForTimeout(1500);
 const farm=page.locator('#registry-farm-classification');
 await expect(farm).toHaveValue('Commercial Medium (11–20 heads)'); // max(12 capacity, 14+1 registered)=15
 await expect(page.locator('#registry-fld_import_source_batch_id')).toHaveValue('REG-20261221-ABC123');
 await expect(page.locator('#registry-fld_import_source_farmer_id')).toHaveValue('LEGACY-F-0042');
 await expect(page.locator('#registry-fld_import_source_batch_id')).toHaveAttribute('readonly','');
 const cap=page.getByPlaceholder('e.g. 15');await cap.fill('30');
 await expect(farm).toHaveValue('Commercial Large (21+ heads)');
 // Age comes from the birth date: the default birth date is 60 days ago (2 months at most).
 expect(Number(await page.locator('#registry-fld_import_age_months').inputValue())).toBeLessThanOrEqual(2);
 await expect(page.locator('#registry-fld_import_age_months')).toHaveAttribute('readonly','');
 // A new 60-day-old pig is not a 60 kg finisher, and is not offered for sale by default.
 await expect(page.getByText('Calculated Stage:',{exact:false})).not.toContainText('finisher',{ignoreCase:true});
 // Fields that are not system-managed stay editable.
 await expect(page.locator('select').filter({hasText:'Select option...'}).first()).toBeEnabled();
});
