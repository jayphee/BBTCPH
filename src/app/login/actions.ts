"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { sendSetPasswordEmail } from "@/lib/supabase/email";

export async function signIn(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email")).trim().toLowerCase(),
    password: String(formData.get("password")),
  });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** "Forgot password": always answers the same way so it doesn't reveal which emails have accounts. */
export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) redirect("/login/forgot");
  const { error } = await sendSetPasswordEmail(email);
  if (error && /rate limit/i.test(error.message)) {
    redirect(`/login/forgot?error=${encodeURIComponent("Too many emails were sent recently. Please try again in an hour.")}`);
  }
  redirect("/login/forgot?sent=1");
}

/** Called after the user sets a password from an emailed link. */
export async function finishSetPassword() {
  const supabase = await createClient();
  await supabase.rpc("confirm_own_email");
  redirect("/");
}

export async function signOutIdle() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login?error=idle");
}
