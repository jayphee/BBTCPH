import "server-only";
import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";

/** The site's own address, so links in emails come back here. */
export async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Emails a link to set a new password. Used for invites, "forgot password" and super admin resets.
 * Uses the implicit flow (no PKCE) so the link works in any browser, not only the one that asked for it.
 * Opening the link also confirms the email address.
 */
export async function sendSetPasswordEmail(email: string) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${await siteOrigin()}/login/set-password`,
  });
}
