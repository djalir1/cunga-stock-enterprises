import { Skeleton } from '@/shared/ui/skeleton';

/** Whole-page loading placeholder (skeletons, not spinners) */
export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" role="status">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
