import {BookOpen,Wrench} from 'lucide-react';

export default function TechnicianGuideIcon({className='',strokeWidth=2}:{className?:string;strokeWidth?:number}){
 return <span aria-hidden="true" className={`relative inline-flex shrink-0 ${className}`}><BookOpen className="w-full h-full" strokeWidth={strokeWidth}/><Wrench className="absolute -top-0.5 -right-0.5 w-[52%] h-[52%] bg-white rounded-sm" strokeWidth={strokeWidth+0.5}/></span>;
}
