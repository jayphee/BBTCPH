"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { finishSetPassword } from "../actions";

type State = "checking" | "ready" | "invalid" | "saving";

export default function SetPasswordForm() {
  const [state, setState] = useState<State>("checking");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const hash = new URLSearchParams(window.location.hash.slice(1));
    // Remove the tokens from the address bar right away.
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    (async () => {
      if (hash.get("error")) {
        setError(hash.get("error_code") === "otp_expired" ? "This link has expired or was already used." : hash.get("error_description"));
        return setState("invalid");
      }
      const access = hash.get("access_token");
      const refresh = hash.get("refresh_token");
      if (access && refresh) {
        const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
        if (error) { setError(error.message); return setState("invalid"); }
      }
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setState("invalid");
      setEmail(data.user.email ?? "");
      setState("ready");
    })();
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== String(f.get("confirm"))) return setError("The two passwords don't match.");
    setError(null);
    setState("saving");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) { setError(error.message); return setState("ready"); }
    await finishSetPassword();
  }

  if (state === "checking") return <p className="text-center text-sm text-slate-500">Checking your link…</p>;
  if (state === "invalid") {
    return (
      <div className="space-y-4 text-center">
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error ?? "This link is not valid."}</p>
        <Link href="/login/forgot" className="btn inline-flex">Send a new link</Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      {email && <p className="text-center text-sm text-slate-600">For <b>{email}</b></p>}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-slate-700" htmlFor="password">New password (at least 8 characters)</label>
        <input className="input h-12 text-base" id="password" name="password" type="password" minLength={8} required autoComplete="new-password" />
      </div>
      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-slate-700" htmlFor="confirm">Type it again</label>
        <input className="input h-12 text-base" id="confirm" name="confirm" type="password" minLength={8} required autoComplete="new-password" />
      </div>
      <button className="btn h-12 w-full justify-center text-base" disabled={state === "saving"}>
        {state === "saving" ? "Saving…" : "Save password and sign in"}
      </button>
    </form>
  );
}
