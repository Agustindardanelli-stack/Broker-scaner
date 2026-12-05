import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export const supabaseConfigurado = Boolean(url && key);

export const supabase = createClient(url || 'https://sin-configurar.supabase.co', key || 'sin-configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
});
