import React,{useState} from 'react';
import { Printer } from 'lucide-react';
import type {SwineRecord} from '../../types';
import {printDocument} from '../../utils/printUtils';

/**
 * Prints the current map view plus a table of the records shown on it.
 * Receives the map's already authorized and filtered rows; never fetches private coordinates.
 * Must be rendered inside an element marked data-gis-print-container. Elements marked
 * data-gis-print-controls (toolbars, buttons) are left out of the captured map image.
 */
export function GisPrintButton({records,scopeLabel}:{records:SwineRecord[];scopeLabel:string}) {
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const print=async(button:HTMLButtonElement)=>{
  const container=button.closest<HTMLElement>('[data-gis-print-container]');if(!container)return;
  setBusy(true);setError('');
  try {
   const started=Date.now();
   while(container.querySelector('.leaflet-tile:not(.leaflet-tile-loaded)') || Array.from(container.querySelectorAll('img')).some(img=>!img.complete)){
    if(Date.now()-started>15000)throw new Error('Map tiles are still loading. Wait for the map to finish loading and try again.');
    await new Promise(resolve=>setTimeout(resolve,100));
   }
   await document.fonts.ready;
   await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   const [{ default: html2canvas }, { replaceOklchInClone }] = await Promise.all([import('html2canvas'), import('../../utils/pdfUtils')]);
   const canvas=await html2canvas(container,{useCORS:true,allowTaint:false,backgroundColor:'#ffffff',onclone:replaceOklchInClone,ignoreElements:el=>el.hasAttribute('data-gis-print-controls')});
   const sheet=document.createElement('div');sheet.dataset.printDocument='gis-report';sheet.className='printable-report-sheet';
   const title=document.createElement('h1');title.textContent='DA Hinunangan — GIS Swine Biosurveillance Report';title.style.cssText='font-size:18px;font-weight:700;margin:0 0 4px';sheet.append(title);
   const meta=document.createElement('p');meta.textContent=`Coverage: ${scopeLabel} • Printed ${new Date().toLocaleString()}`;meta.style.cssText='font-size:12px;margin:0 0 8px';sheet.append(meta);
   const image=document.createElement('img');image.src=canvas.toDataURL('image/png');image.alt='Current map extent, visible layers and legend';image.style.cssText='display:block;max-width:100%;max-height:145mm;width:auto;height:auto;margin:0 auto 8px;border:1px solid #999';sheet.append(image);
   const summary=document.createElement('p');summary.textContent=`Records shown on map: ${records.length} • Ready to sell: ${records.filter(r=>r.readyToSell).length}`;summary.style.cssText='font-size:12px;margin:0 0 6px';sheet.append(summary);
   const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse;font-size:11px';
   const head=table.createTHead().insertRow();
   ['Swine ID','Owner','Barangay','Type','Status','Ready to sell'].forEach(text=>{const th=document.createElement('th');th.textContent=text;th.style.cssText='border:1px solid #999;padding:3px 5px;text-align:left;background:#eee';head.append(th);});
   const body=table.createTBody();
   records.forEach(r=>{const row=body.insertRow();[r.pigIdTag||r.id,r.farmerName,r.barangay,r.swineType,r.status,r.readyToSell?'Yes':'No'].forEach(value=>{const cell=row.insertCell();cell.textContent=String(value||'');cell.style.cssText='border:1px solid #bbb;padding:3px 5px';});});
   sheet.append(table);
   // Mounted only for this print job; the shared print stylesheet shows just this document.
   sheet.style.cssText='position:fixed;left:-10000px;top:0;width:277mm;background:#fff;color:#000';
   (document.getElementById('root')||document.body).append(sheet);
   const cleanup=()=>sheet.remove();
   window.addEventListener('afterprint',cleanup,{once:true});
   try{printDocument('gis-report','A4 landscape');}catch(e){window.removeEventListener('afterprint',cleanup);cleanup();throw e;}
  }catch(e){setError((e as Error).message || 'The map could not be printed.');}finally{setBusy(false);}
 };
 return <div data-gis-print-controls className="relative">
  <button type="button" disabled={busy} onClick={e=>void print(e.currentTarget)}
   title="Print the current map with a table of the records shown"
   aria-label={busy?'Preparing map print':'Print map'}
   className="h-9 min-w-9 bg-stone-900/90 hover:bg-stone-800 text-stone-200 border border-stone-700 px-2 sm:px-2.5 rounded-xl shadow-md backdrop-blur-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60 disabled:cursor-wait">
   <Printer className="w-4 h-4 shrink-0"/><span className="hidden 2xl:inline">{busy?'Preparing…':'Print Map'}</span>
  </button>
  {error&&<p role="alert" className="absolute right-0 top-full mt-1 w-64 rounded-lg bg-rose-700 px-3 py-2 text-xs text-white shadow-lg">{error}</p>}
 </div>;
}
