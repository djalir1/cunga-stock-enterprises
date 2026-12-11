import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import { Toaster as Sonner, toast } from 'sonner';
import { useTheme } from '@/contexts/ThemeContext';

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * App messages ("Saved", "Signed in", errors). One quiet style: a card with a coloured icon and a thin coloured edge,
 * top-right under the top bar on computers, full width at the top on phones. Long text is cut to two lines.
 */
const Toaster = (props: ToasterProps) => {
  const { theme } = useTheme();
  return (
    <Sonner
      theme={theme}
      position="top-right"
      offset={76}
      duration={3500}
      gap={8}
      visibleToasts={3}
      icons={{
        success: <CheckCircle2 className="w-5 h-5 text-success" aria-hidden />,
        error: <XCircle className="w-5 h-5 text-destructive" aria-hidden />,
        warning: <AlertTriangle className="w-5 h-5 text-warning" aria-hidden />,
        info: <Info className="w-5 h-5 text-primary" aria-hidden />,
        loading: <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-hidden />,
      }}
      toastOptions={{
        classNames: {
          toast: 'group toast !items-start !gap-3 !rounded-xl !border !border-border !border-l-4 !bg-card !text-card-foreground !shadow-lg !px-4 !py-3 !w-full sm:!w-[360px]',
          title: '!text-sm !font-semibold !leading-snug line-clamp-2 break-words',
          description: '!text-xs !text-muted-foreground !leading-snug line-clamp-2 break-words',
          icon: '!mt-0.5 !w-5 !h-5 !m-0 shrink-0',
          success: '!border-l-success',
          error: '!border-l-destructive',
          warning: '!border-l-warning',
          info: '!border-l-primary',
          actionButton: '!bg-primary !text-primary-foreground',
          cancelButton: '!bg-muted !text-muted-foreground',
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
