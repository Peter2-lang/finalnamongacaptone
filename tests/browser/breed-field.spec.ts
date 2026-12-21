import {test,expect,type Page} from '@playwright/test';

// Mounts the registration/edit form with the Breed field set to a given type, as an admin would
// configure it in Registry Form Customization.
async function mountWithBreedType(page:Page,type:string,initialBreed?:string){
 await page.route('**/api/**',r=>r.fulfill({json:{success:true,data:{},settings:{}}}));
 await page.goto('/tests/browser/component-harness.html');
 await page.waitForFunction(()=>Boolean((window as any).auditCreateRoot));
 await page.evaluate(async({type,initialBreed})=>{
  const load=(p:string)=>import(/* @vite-ignore */ p);
  const React=(window as any).auditReact;const {SwineForm}=await load('/src/components/registry/SwineForm.tsx');
  const {storageService}=await load('/src/services/storageService.ts');
  const schema=storageService.getRegistryFormSchema();
  for(const section of schema.sections)for(const field of section.fields)if(field.id==='fld_breed'){field.type=type;field.options=['Landrace','Large White','Duroc','Native'];}
  storageService.cacheRegistryFormSchema(schema);
  const host=document.createElement('div');document.body.replaceChildren(host);
  const initialData=initialBreed?{id:'rec-1',pigIdTag:'HIN-2026-0001',farmerName:'Juan',barangay:'Ambacon',breed:initialBreed,swineType:'grower',gender:'female',status:'healthy',birthDate:'2026-09-21',registeredAt:'2026-09-21'}:null;
  (window as any).auditCreateRoot(host).render(React.createElement(SwineForm,{barangays:[],currentUser:{id:'a',role:'admin'},initialData,onSuccess:()=>{},onOpenBatchModal:()=>{}}));
 },{type,initialBreed});
 await page.waitForTimeout(800);
}

test('dropdown breed is a real select with an Other option, and keeps a saved value not in the list',async({page},info)=>{
 test.skip(info.project.name==='mobile','Same component; covered on desktop.');
 await mountWithBreedType(page,'dropdown','Upgraded');
 const select=page.locator('#registry-fld_breed');
 await expect(select).toHaveJSProperty('tagName','SELECT');
 // "Upgraded" is not in the configured list: it is kept and shown as Other.
 await expect(select).toHaveValue('__other__');
 await expect(page.getByLabel('Breed (other)')).toHaveValue('Upgraded');
 await select.selectOption('Duroc');
 await expect(page.getByLabel('Breed (other)')).toHaveCount(0);
 await expect(select).toHaveValue('Duroc');
});

test('checkbox breed saves several breeds as a cross',async({page},info)=>{
 test.skip(info.project.name==='mobile','Same component; covered on desktop.');
 await mountWithBreedType(page,'checkbox','Landrace x Duroc');
 await expect(page.getByRole('checkbox',{name:'Landrace'})).toBeChecked();
 await expect(page.getByRole('checkbox',{name:'Duroc'})).toBeChecked();
 await page.getByRole('checkbox',{name:'Large White'}).check();
 await expect(page.getByText('Saved as:',{exact:false})).toContainText('Landrace x Large White x Duroc');
 await page.getByRole('checkbox',{name:'Landrace'}).uncheck();
 await expect(page.getByText('Saved as:',{exact:false})).toContainText('Large White x Duroc');
});

test('radio breed allows one choice or Other',async({page},info)=>{
 test.skip(info.project.name==='mobile','Same component; covered on desktop.');
 await mountWithBreedType(page,'radio');
 await page.getByRole('radio',{name:'Native'}).check();
 await expect(page.getByRole('radio',{name:'Native'})).toBeChecked();
 await page.getByRole('radio',{name:'Other'}).check();
 await page.getByLabel('Breed (other)').fill('Berkshire');
 await expect(page.getByRole('radio',{name:'Other'})).toBeChecked();
 await page.screenshot({path:'test-results/breed-radio.png'});
});
