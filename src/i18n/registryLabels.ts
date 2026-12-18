import type {RegistryFormField,RegistryFormSection} from '../types';
import {languageService} from '../services/languageService';
import {INITIAL_REGISTRY_FORM_SCHEMA} from '../data/initialFormSchema';
/** Breed and sex are each one field; older saved forms used "Swine Breed" and "Gender / Castration Status". */
const UNIFIED_LABELS:Record<string,{en:string;ceb:string;fil:string}>={
 fld_breed:{en:'Breed',ceb:'Lahi',fil:'Lahi'},
 fld_gender:{en:'Sex',ceb:'Sekso',fil:'Kasarian'},
};
export function registryFieldLabel(field:RegistryFormField) {
 const language=languageService.getLanguage();
 const unified=UNIFIED_LABELS[field.id];
 if(unified)return language==='ceb'?unified.ceb:language==='fil'?unified.fil:unified.en;
 if(language==='ceb'&&field.labelCeb)return field.labelCeb;
 if(language==='fil'&&field.labelFil)return field.labelFil;
 if(field.isCustom)return field.label;
 return languageService.t(`ui.${field.label}`,field.label);
}
export function registrySectionTitle(section:RegistryFormSection) {
 const original=INITIAL_REGISTRY_FORM_SCHEMA.sections.find(item=>item.id===section.id);
 return original?.title===section.title?languageService.t(`ui.${section.title}`,section.title):section.title;
}
