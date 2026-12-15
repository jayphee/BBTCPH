import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
          } catch {
            // Called from a Server Component; the proxy refreshes the session instead.
          }
        },
      },
    },
  );
}

/** Returns a client for a signed-in admin, or redirects to the login page. */
export async function requireAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) redirect("/login?error=not-admin");
  return supabase;
}

export type Role = "admin" | "super_admin";

/** The signed-in admin with their role. Redirects to login if not an admin. */
export async function currentAdmin() {
  const supabase = await requireAdmin();
  const { data: claims } = await supabase.auth.getClaims();
  const { data } = await supabase
    .from("admins")
    .select("role, email")
    .eq("user_id", String(claims?.claims.sub))
    .maybeSingle();
  const role = (data?.role ?? "admin") as Role;
  return { supabase, role, email: (data?.email as string | null) ?? null, isSuper: role === "super_admin" };
}

/** For actions only a super admin may take. */
export async function requireSuperAdmin() {
  const me = await currentAdmin();
  if (!me.isSuper) redirect("/?error=super-admin-only");
  return me;
}
