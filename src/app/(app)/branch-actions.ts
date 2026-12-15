"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { BRANCH_COOKIE, requireSuperAdmin } from "@/lib/supabase/server";

/** Super admin: switch which branch's data the app shows. */
export async function switchBranch(branchId: string) {
  await requireSuperAdmin();
  (await cookies()).set(BRANCH_COOKIE, branchId, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  // Stay on the same section, but leave pages for a single record (they belong to the other branch).
  let path = "/";
  try {
    path = new URL((await headers()).get("referer") ?? "/").pathname;
  } catch {}
  path = path.replace(/\/[0-9a-f-]{36}(\/.*)?$/i, "").replace(/\/new$/, "") || "/";
  redirect(path);
}
