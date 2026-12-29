import { ClipboardCheck, FileText, Wrench } from 'lucide-react';
import type { DynamicForm } from '@/types';
import { serviceFormChoice } from '@/utils/serviceFormChoice';

interface Props {
  forms: DynamicForm[];
  onSelect: (formId: string) => void;
}

export default function ServiceFormChoices({ forms, onSelect }: Props) {
  return (
    <div className="grid grid-cols-2 auto-rows-fr gap-2 sm:gap-3">
      {forms.map(form => {
        const { code, title, icon } = serviceFormChoice(form);
        const Icon = icon === 'service' ? Wrench : icon === 'quality' ? ClipboardCheck : FileText;
        return (
          <button key={form.id} type="button" aria-label={`Open ${code ? code + ' ' : ''}${title}`}
            onClick={() => onSelect(form.id)}
            className="min-w-0 min-h-[124px] w-full rounded-lg border border-gray-200 bg-white p-3 text-left transition-colors hover:border-primary-500 hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 active:bg-primary-50 sm:p-4 flex flex-col justify-center gap-2">
            <div className="flex items-center justify-between gap-2">
              <Icon size={28} className="shrink-0 text-primary-700" aria-hidden="true"/>
              {code && <span className="min-w-0 text-xs sm:text-sm font-semibold text-gray-600 break-all">{code}</span>}
            </div>
            <span className="min-w-0 text-sm sm:text-base font-semibold leading-tight text-gray-900 break-words">{title}</span>
          </button>
        );
      })}
    </div>
  );
}
