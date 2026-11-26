import { createBrowserClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "./env";

/** Supabase client for Client Components (realtime, uploads). */
export function createClient() {
  return createBrowserClient(supabaseUrl, supabaseKey);
}
