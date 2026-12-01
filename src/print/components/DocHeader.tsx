import type { CompanySettings } from '@/shared/lib/types';

/** Company (left) and document title / number / date (right) at the top of A4 documents */
export function DocHeader({ settings, title, number, date, extra = [] }: {
  settings: CompanySettings; title: string; number: string; date: string; extra?: [string, string][];
}) {
  return (
    <div className="flex items-start justify-between gap-6 border-b-4 border-[#0B2A5B] pb-4">
      <div className="flex items-start gap-3">
        <img src={settings.logo_path || '/brand/cunga-mark.png'} alt="" className="w-14 h-14 object-contain" />
        <div>
          <p className="text-lg font-bold">{settings.company_name}</p>
          <p>{settings.address}</p>
          {settings.phone && <p>{settings.phone}</p>}
          {settings.email && <p>{settings.email}</p>}
          {settings.tin && <p>TIN {settings.tin}</p>}
        </div>
      </div>
      <div className="text-right">
        <p className="text-2xl font-bold text-[#0B2A5B] uppercase">{title}</p>
        <p className="font-semibold">{number}</p>
        <p>{date}</p>
        {extra.map(([k, v]) => <p key={k} className="text-sm">{k}: {v}</p>)}
      </div>
    </div>
  );
}
