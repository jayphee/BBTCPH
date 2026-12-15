import { signIn } from "./actions";
import Logo from "@/components/Logo";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  const message =
    error === "not-admin"
      ? "This account is not an admin. Ask the owner to add you."
      : error === "Invalid login credentials"
        ? "Wrong email or password."
        : error
          ? `Sign-in failed: ${String(error)}`
          : null;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-red-50 via-stone-50 to-white p-4">
      <form action={signIn} className="card w-full max-w-sm space-y-4 p-6 shadow-lg">
        <div className="text-center">
          <Logo className="mx-auto h-20" />
          <p className="mt-2 text-sm text-slate-500">Payroll · sign in to continue</p>
        </div>
        {message && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{message}</p>}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" autoCapitalize="none" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <button className="btn w-full justify-center" type="submit">Sign in</button>
        <a href="/login/signup" className="link block text-center text-sm">Create an account</a>
      </form>
    </main>
  );
}
