import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/** Cookie holding the branch a super admin is looking at. Admins always see their own branch. */
export const BRANCH_COOKIE = "bttc-branch";

export async function createClient() {
  const cookieStore = await cookies();
  const branch = cookieStore.get(BRANCH_COOKIE)?.value;
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      // The database reads this header to decide which branch's data a super admin sees.
      global: branch && /^[0-9a-f-]{36}$/i.test(branch) ? { headers: { "x-branch": branch } } : undefined,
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

export interface Branch { id: string; name: string; address: string; tin: string; sort: number }

/** The signed-in admin with their role and the branch they are working in. Redirects to login if not an admin. */
export async function currentAdmin() {
  const supabase = await requireAdmin();
  const { data: claims } = await supabase.auth.getClaims();
  const [{ data }, { data: branchId }, { data: branchData }] = await Promise.all([
    supabase.from("admins").select("role, email, full_name, position, signature, signature_date").eq("user_id", String(claims?.claims.sub)).maybeSingle(),
    supabase.rpc("current_branch"),
    supabase.from("branches").select("*").order("sort").order("name"),
  ]);
  const role = (data?.role ?? "admin") as Role;
  const branches = (branchData ?? []) as Branch[];
  const branch = branches.find((b) => b.id === branchId) ?? null;
  return {
    supabase, role, email: (data?.email as string | null) ?? null, isSuper: role === "super_admin",
    branch, branches,
    profile: {
      name: (data?.full_name as string | null) ?? null,
      position: (data?.position as string | null) ?? null,
      signature: (data?.signature as string | null) ?? null,
      signatureDate: (data?.signature_date as string | null) ?? null,
    },
  };
}

/** For actions only a super admin may take. */
export async function requireSuperAdmin() {
  const me = await currentAdmin();
  if (!me.isSuper) redirect("/?error=super-admin-only");
  return me;
}
