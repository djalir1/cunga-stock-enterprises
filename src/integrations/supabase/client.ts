import { createClient } from '@supabase/supabase-js';
import { authStorage } from '@/shared/lib/authStorage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY — copy .env.example to .env.local');
}

// Row shapes are typed per feature (src/<feature>/types.ts) at the point where data is read.
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: authStorage, // expiry kept on the device's clock, so a wrong phone clock can't sign people out
    persistSession: true,
    autoRefreshToken: true,
  },
});
