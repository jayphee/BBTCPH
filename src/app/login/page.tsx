import { signIn } from "./actions";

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
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={signIn} className="card w-full max-w-sm space-y-4">
        <div>
          <h1 className="h1">BTTC Payroll</h1>
          <p className="text-sm text-slate-500">Sign in to continue</p>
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
        <a href="/login/signup" className="block text-center text-sm text-emerald-700 hover:underline">Create an account</a>
      </form>
    </main>
  );
}
