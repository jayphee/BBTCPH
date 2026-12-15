import { createBrowserClient } from "@supabase/ssr";

/** Browser client. Session cookies it writes are read by the server too. */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { detectSessionInUrl: false },
  });
}
