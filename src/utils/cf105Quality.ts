export const CF105_QUALITY_FORM_ID='00000000-0000-0000-0000-000000000105';
export const CF105_EXTRA_SECTIONS=[
 {key:'iceTea',label:'ICE TEA'},
 {key:'hotWater',label:'HOTWATER'},
 {key:'coldBrew',label:'COLD BREW'},
 {key:'afficionado',label:'AFFICIONADO'},
] as const;
export type CF105ExtraKey=typeof CF105_EXTRA_SECTIONS[number]['key'];
export type CF105ExtraEquipment={location:string;model:string;serial:string;check:string;observations:string};
export type CF105ExtraEquipmentMap=Record<CF105ExtraKey,CF105ExtraEquipment>;
const EXTRA_KEYS=['location','model','serial','check','observations'] as const;
const EMPTY_EXTRA:CF105ExtraEquipment={location:'',model:'',serial:'',check:'',observations:''};
export function emptyCF105ExtraEquipment():CF105ExtraEquipmentMap{
 return Object.fromEntries(CF105_EXTRA_SECTIONS.map(({key})=>[key,{...EMPTY_EXTRA}])) as CF105ExtraEquipmentMap;
}
export function restoreCF105ExtraEquipment(data:Record<string,any>):CF105ExtraEquipmentMap{
 const result=emptyCF105ExtraEquipment();
 for(const {key} of CF105_EXTRA_SECTIONS){
  const stored=data.cf105Equipment?.[key];
  if(stored&&typeof stored==='object')for(const field of EXTRA_KEYS){
   if(typeof stored[field]==='string')result[key][field]=stored[field];
  }
 }
 return result;
}
export function serializeCF105ExtraEquipment(equipment:CF105ExtraEquipmentMap){
 return Object.fromEntries(CF105_EXTRA_SECTIONS.flatMap(({key})=>{
  const entry=equipment[key];
  const values=Object.fromEntries(EXTRA_KEYS.flatMap(field=>typeof entry[field]==='string'&&entry[field].trim()?[ [field,entry[field]] ]:[]));
  return Object.keys(values).length?[[key,values]]:[];
 }));
}
/** Fractional Pack is pre-packaged; Beans selected explicitly still requires grinder checks. */
export function cf105GrinderApplicable(types:unknown):boolean{
 if(!Array.isArray(types))return true;
 const chosen=types.filter((type):type is string=>typeof type==='string').map(type=>type.trim().toLowerCase());
 return !chosen.includes('fractional pack')||chosen.includes('beans');
}
export function isCF105Report(formId?:string|null,formName?:string|null):boolean{
 return formId===CF105_QUALITY_FORM_ID||/^CF105(?:\b|\s|-)/i.test(formName||'');
}
const QUALITY_FIELDS=[
 ['location','Equipment Location'],['coffeeTypes','Coffee Type'],['machineModel','Machine Model'],['machineSerial','Machine Serial'],
 ['grinderModel','Grinder Model'],['grinderSerial','Grinder Serial'],['grindTimeSingle','Grind Out Time - Single (sec)'],['grindTimeDouble','Grind Out Time - Double (sec)'],
 ['doseStatus','Coffee Dose'],['doseValue','Dose Adjustment'],['waterTempStatus','Water Temperature'],['waterTempValue','Temperature Reading'],
 ['pumpPressureStatus','Pump Pressure'],['pumpPressureValue','Pressure Reading'],['extractionTimeStatus','Extraction Time'],
 ['volumeStatus','Volume'],['filterDate','Water Filter Date'],['filterStatus','Water Filter Condition'],
] as const;
const GRINDER_KEYS=new Set(['grinderModel','grinderSerial','grindTimeSingle','grindTimeDouble']);
const QUALITY_KEYS=new Set<string>(['espresso','coffee','cf105Equipment',...['espresso','coffee'].flatMap(prefix=>[...QUALITY_FIELDS.map(([key])=>prefix+'_'+key),prefix+'_grinderApplicable'])]);
export function isCF105QualityDataKey(key:string){return QUALITY_KEYS.has(key);}
type QualityRow={label:string;value:string};
export type CF105QualitySection={key:string;title:string;rows:QualityRow[]};
function displayValue(value:unknown):string{
 if(typeof value==='string')return value.trim()?value:'';
 if(typeof value==='number'&&Number.isFinite(value))return String(value);
 if(Array.isArray(value))return value.filter((item):item is string=>typeof item==='string'&&!!item.trim()).join(', ');
 return '';
}
/** Read both historical flat and nested quality values without modifying original form_data.
 * Only explicitly flagged new saves suppress grinder values; older submitted reports retain their original readings.
 */
export function cf105QualitySections(input:Record<string,any>|null|undefined):CF105QualitySection[]{
 const data=input||{};
 const sections:CF105QualitySection[]=[];
 for(const [key,title] of [['espresso','Espresso'],['coffee','Coffee (Batch Brewer)']] as const){
  const rows:QualityRow[]=[];
  const suppress=data[key+'_grinderApplicable']===false;
  for(const [field,label] of QUALITY_FIELDS){
   if(suppress&&GRINDER_KEYS.has(field))continue;
   const val=data[key+'_'+field]!==undefined?data[key+'_'+field]:data[key]?.[field];
   const shown=displayValue(val);
   if(shown)rows.push({label:field==='volumeStatus'?(key==='espresso'?'Espresso Volume':'Water Volume'):label,value:shown});
  }
  if(suppress)rows.push({label:'Grinder',value:'N/A — pre-packaged coffee'});
  if(rows.length)sections.push({key,title,rows});
 }
 const extras=restoreCF105ExtraEquipment(data);
 for(const {key,label:title} of CF105_EXTRA_SECTIONS){
  const section=extras[key];
  const rows:QualityRow[]=[];
  for(const [field,label] of [['location','Equipment Location'],['model','Machine Model'],['serial','Machine Serial'],['check','Equipment Check'],['observations','Observations']] as const){
   const value=displayValue(section[field]);if(value)rows.push({label,value});
  }
  if(rows.length)sections.push({key,title,rows});
 }
 return sections;
}
