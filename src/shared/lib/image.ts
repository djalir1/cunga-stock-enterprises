import { supabase } from '@/integrations/supabase/client';

export type Bucket = 'receipts' | 'proofs' | 'documents' | 'branding' | 'products';
const PUBLIC_BUCKETS: Bucket[] = ['branding', 'products'];

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image.unreadable')); };
    img.src = url;
  });
}

/** Phone photos are 3–8 MB; this makes a ~100–200 KB JPEG that still reads well (receipts, delivery proofs). */
export async function compressImage(file: File, maxSide = 1400, quality = 0.8): Promise<Blob> {
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; // transparent PNGs become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('image.unreadable'))), 'image/jpeg', quality));
}

/** Uploads a photo (compressed) or a PDF and returns its storage path (private buckets) or public URL. */
export async function uploadFile(file: File, bucket: Bucket): Promise<string> {
  const isPdf = file.type === 'application/pdf';
  const body: Blob = isPdf ? file : await compressImage(file);
  const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${isPdf ? 'pdf' : 'jpg'}`;
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' });
  if (error) throw error;
  return PUBLIC_BUCKETS.includes(bucket) ? supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl : path;
}

/** A short-lived link to a private file (receipt photo, delivery proof, contract) */
export async function signedUrl(bucket: Bucket, path: string): Promise<string | null> {
  if (/^https?:/.test(path)) return path;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60 * 10);
  if (error) return null;
  return data.signedUrl;
}
