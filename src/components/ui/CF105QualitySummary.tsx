import Card from './Card';
import { cf105QualitySections } from '@/utils/cf105Quality';
import { Coffee } from 'lucide-react';

export default function CF105QualitySummary({data}:{data:Record<string,any>}){
 const sections=cf105QualitySections(data);
 if(!sections.length)return null;
 return <div className="space-y-3">
  {sections.map(section=><Card key={section.key}>
   <div className="p-3 sm:p-4">
    <h2 className="flex items-center gap-2 text-sm sm:text-base font-semibold text-gray-900 mb-3">
     <Coffee aria-hidden="true" className="w-4 h-4 text-primary-600"/>{section.title}
    </h2>
    <dl className="grid grid-cols-2 md:grid-cols-3 gap-3">
     {section.rows.map(row=><div key={row.label} className={row.label==='Observations'?'col-span-2 md:col-span-3':''}>
      <dt className="text-xs text-gray-500">{row.label}</dt>
      <dd className="text-sm text-gray-900 font-medium whitespace-pre-wrap break-words">{row.value}</dd>
     </div>)}
    </dl>
   </div>
  </Card>)}
 </div>;
}
