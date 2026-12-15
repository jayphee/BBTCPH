import { signIn } from "./actions";
import Logo from "@/components/Logo";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  const message =
    error === "not-admin"
      ? "This account has no access yet. Ask the super admin to add you."
      : error === "Invalid login credentials"
        ? "Wrong email or password."
        : error === "Email not confirmed"
          ? "Your email isn't confirmed yet. Open the invite link we emailed you, or use \"Forgot password?\" to get a new one."
          : error === "idle"
            ? "You were signed out after a few minutes of inactivity. Please sign in again."
          : error
            ? `Sign-in failed: ${String(error)}`
            : null;
  return (
    <main className="flex min-h-screen bg-stone-50">
      {/* Illustration panel */}
      <section className="relative hidden w-1/2 overflow-hidden bg-gradient-to-br from-red-800 via-red-700 to-red-900 lg:flex lg:flex-col lg:justify-between">
        <div
          className="absolute inset-x-10 top-32 bottom-48 bg-[url('/login-art.svg')] bg-contain bg-center bg-no-repeat opacity-90"
          aria-hidden
        />
        <div className="relative p-12">
          <Logo className="h-16" light />
        </div>
        <div className="relative p-12 text-white">
          <p className="text-3xl font-semibold leading-tight">Keeping the crew paid,<br />one delivery at a time.</p>
          <p className="mt-3 text-sm uppercase tracking-[0.25em] text-red-100/80">Beverage distribution · Daet · Legazpi</p>
        </div>
      </section>

      {/* Sign-in form */}
      <section className="relative flex flex-1 items-center justify-center p-6">
        <div
          className="absolute inset-0 bg-[url('/login-art.svg')] bg-[length:140%] bg-center bg-no-repeat opacity-[0.06] invert lg:hidden"
          aria-hidden
        />
        <form action={signIn} className="relative w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl sm:p-10">
          <div className="text-center">
            <Logo className="mx-auto h-20 lg:h-16" />
            <h1 className="mt-6 text-2xl font-semibold text-slate-900">Welcome back</h1>
            <p className="mt-1 text-base text-slate-500">Sign in to BTTC Payroll</p>
          </div>
          {message && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{message}</p>}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700" htmlFor="email">Email</label>
            <input className="input h-12 text-base" id="email" name="email" type="email" required autoComplete="email" autoCapitalize="none" />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <label className="block text-sm font-medium text-slate-700" htmlFor="password">Password</label>
              <a href="/login/forgot" className="link text-sm">Forgot password?</a>
            </div>
            <input className="input h-12 text-base" id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          <button className="btn h-12 w-full justify-center text-base" type="submit">Sign in</button>
          <p className="text-center text-xs text-slate-400">Need an account? Ask your super admin.</p>
        </form>
      </section>
    </main>
  );
}
