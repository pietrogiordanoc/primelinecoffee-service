import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import {boundedDatabaseReads} from '@/utils/connectionTimeout';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables');
}

export const supabase = createClient<any>(supabaseUrl, supabaseAnonKey, {
  global: {fetch:boundedDatabaseReads(fetch.bind(globalThis))},
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
