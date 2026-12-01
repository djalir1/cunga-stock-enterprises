import { useQuery } from '@tanstack/react-query';
import { signedUrl, type Bucket } from '@/shared/lib/image';
import { cn } from '@/shared/lib/utils';

/** A photo from a private bucket (receipt, site photo): a short-lived link, opened full size on tap */
export function SignedImage({ bucket, path, alt, className }: { bucket: Bucket; path: string; alt: string; className?: string }) {
  const { data: url } = useQuery({ queryKey: ['signed', bucket, path], staleTime: 5 * 60_000, queryFn: () => signedUrl(bucket, path) });
  if (!url) return <span className={cn('block rounded-lg bg-muted', className)} aria-hidden />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <img src={url} alt={alt} loading="lazy" className={cn('rounded-lg object-cover border border-border', className)} />
    </a>
  );
}
