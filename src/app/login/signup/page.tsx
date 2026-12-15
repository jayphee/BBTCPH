import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signUp } from "../actions";

export default async function SignUpPage({ searchParams }: PageProps<"/login/signup">) {
  const { error, check } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("open_signup").maybeSingle();
  const open = Boolean(data?.open_signup);

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm space-y-4">
        <div>
          <h1 className="h1">Create an account</h1>
          <p className="text-sm text-slate-500">BTTC Payroll demo</p>
        </div>
        {!open ? (
          <p className="text-sm text-slate-600">Sign-up is closed. Ask the owner for an account.</p>
        ) : check ? (
          <p className="rounded bg-emerald-50 p-2 text-sm text-emerald-800">
            Check your email for a confirmation link, then sign in.
          </p>
        ) : (
          <form action={signUp} className="space-y-4">
            {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(error)}</p>}
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input className="input" id="email" name="email" type="email" required autoComplete="email" autoCapitalize="none" />
            </div>
            <div>
              <label className="label" htmlFor="password">Password (at least 8 characters)</label>
              <input className="input" id="password" name="password" type="password" minLength={8} required autoComplete="new-password" />
            </div>
            <button className="btn w-full justify-center" type="submit">Create account</button>
          </form>
        )}
        <Link href="/login" className="block text-sm text-emerald-700 hover:underline">Back to sign in</Link>
      </div>
    </main>
  );
}
