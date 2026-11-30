import { useId, type ReactNode } from 'react';
import { Label } from '@/shared/ui/label';
import { Input } from '@/shared/ui/input';
import { Textarea } from '@/shared/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { cn } from '@/shared/lib/utils';
import { MoneyInput } from './MoneyInput';

/**
 * A labelled form field with its error (role="alert", aria-invalid + aria-describedby on the control).
 * `children` receives the ids to put on the control.
 */
export function FormField({ label, error, hint, required, className, children }: {
  label: ReactNode;
  error?: string | null;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: (ids: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} className="text-sm">{label}{required && <span className="text-destructive" aria-hidden> *</span>}</Label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint && !error && <p id={hintId} className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p id={errId} role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function TextField({ label, value, onChange, error, hint, required, type = 'text', placeholder, className, inputMode, autoFocus, disabled }: {
  label: ReactNode; value: string; onChange: (v: string) => void; error?: string | null; hint?: ReactNode; required?: boolean;
  type?: string; placeholder?: string; className?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; autoFocus?: boolean; disabled?: boolean;
}) {
  return (
    <FormField label={label} error={error} hint={hint} required={required} className={className}>
      {ids => <Input {...ids} type={type} value={value} placeholder={placeholder} inputMode={inputMode} autoFocus={autoFocus} disabled={disabled}
        onChange={e => onChange(e.target.value)} className="h-11" />}
    </FormField>
  );
}

export function NumberField({ label, value, onChange, error, hint, required, className, step = 'any', suffix }: {
  label: ReactNode; value: string; onChange: (v: string) => void; error?: string | null; hint?: ReactNode; required?: boolean;
  className?: string; step?: string; suffix?: ReactNode;
}) {
  return (
    <FormField label={label} error={error} hint={hint} required={required} className={className}>
      {ids => (
        <div className="relative">
          <Input {...ids} type="number" inputMode="decimal" step={step} min={0} value={value} onChange={e => onChange(e.target.value)}
            className={cn('h-11 tabular-nums', suffix && 'pr-14')} />
          {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">{suffix}</span>}
        </div>
      )}
    </FormField>
  );
}

export function MoneyField({ label, value, onChange, error, hint, required, className, currency }: {
  label: ReactNode; value: string; onChange: (v: string) => void; error?: string | null; hint?: ReactNode; required?: boolean; className?: string; currency?: string;
}) {
  return (
    <FormField label={label} error={error} hint={hint} required={required} className={className}>
      {ids => <MoneyInput {...ids} value={value} onChange={onChange} currency={currency} className="h-11" />}
    </FormField>
  );
}

export function TextAreaField({ label, value, onChange, error, hint, required, className, rows = 3 }: {
  label: ReactNode; value: string; onChange: (v: string) => void; error?: string | null; hint?: ReactNode; required?: boolean; className?: string; rows?: number;
}) {
  return (
    <FormField label={label} error={error} hint={hint} required={required} className={className}>
      {ids => <Textarea {...ids} rows={rows} value={value} onChange={e => onChange(e.target.value)} />}
    </FormField>
  );
}

export interface Option { value: string; label: string }

export function SelectField({ label, value, onChange, options, error, hint, required, className, placeholder }: {
  label: ReactNode; value: string; onChange: (v: string) => void; options: Option[]; error?: string | null; hint?: ReactNode;
  required?: boolean; className?: string; placeholder?: string;
}) {
  return (
    <FormField label={label} error={error} hint={hint} required={required} className={className}>
      {ids => (
        <Select value={value || undefined} onValueChange={onChange}>
          <SelectTrigger {...ids} className="h-11"><SelectValue placeholder={placeholder} /></SelectTrigger>
          <SelectContent>
            {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

/** Simple validation helper: returns the first error per field, or an empty object */
export type Errors<K extends string> = Partial<Record<K, string>>;
export const hasErrors = (e: Record<string, string | undefined>) => Object.values(e).some(Boolean);
