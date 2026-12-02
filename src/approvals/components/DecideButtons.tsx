import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useT } from '@/shared/i18n/I18nProvider';
import { rpc, useAction } from '@/shared/hooks/useData';
import { Button } from '@/shared/ui/button';
import { FormDialog } from '@/shared/forms/FormDialog';
import { TextAreaField } from '@/shared/forms/Fields';
import { cn } from '@/shared/lib/utils';

/** Approve (one tap) / Reject (asks for a short reason). Used in the inbox and the approvals page. */
export function DecideButtons({ id, title, size = 'sm', className, onDone }: {
  id: string; title: string; size?: 'sm' | 'default'; className?: string; onDone?: () => void;
}) {
  const t = useT();
  const [rejecting, setRejecting] = useState(false);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inv = [['approvals'], ['badge', 'approvals'], ['dash']];
  const approve = useAction(() => rpc('decide_approval', { p_id: id, p_approve: true, p_comment: null }),
    { success: t('approvals.approvedToast'), invalidate: inv, onSuccess: () => onDone?.() });
  const reject = useAction((c: string) => rpc('decide_approval', { p_id: id, p_approve: false, p_comment: c }),
    { success: t('approvals.rejectedToast'), invalidate: inv, onSuccess: () => { setRejecting(false); setComment(''); onDone?.(); } });
  const busy = approve.isPending || reject.isPending;

  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      <Button size={size} className="bg-success text-success-foreground hover:bg-success/90 gap-1" disabled={busy}
        onClick={e => { e.stopPropagation(); approve.mutate(undefined); }} aria-label={`${t('common.approve')}: ${title}`}>
        <Check className="w-4 h-4" aria-hidden /> {t('common.approve')}
      </Button>
      <Button size={size} variant="outline" className="gap-1 text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive" disabled={busy}
        onClick={e => { e.stopPropagation(); setRejecting(true); }} aria-label={`${t('common.reject')}: ${title}`}>
        <X className="w-4 h-4" aria-hidden /> {t('common.reject')}
      </Button>
      <FormDialog open={rejecting} onOpenChange={setRejecting} title={t('approvals.rejectTitle')} description={title}
        footer={<>
          <Button variant="outline" onClick={() => setRejecting(false)}>{t('common.cancel')}</Button>
          <Button variant="destructive" disabled={busy} onClick={() => {
            if (!comment.trim()) { setError(t('approvals.reasonRequired')); return; }
            setError(null); reject.mutate(comment.trim());
          }}>{t('common.reject')}</Button>
        </>}>
        <TextAreaField label={t('approvals.reason')} value={comment} onChange={setComment} error={error} required />
      </FormDialog>
    </div>
  );
}
