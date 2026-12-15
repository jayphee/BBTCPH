import Link from "next/link";
import AuthShell from "../AuthShell";
import { requestPasswordReset } from "../actions";

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/login/forgot">) {
  const { sent, error } = await searchParams;
  return (
    <AuthShell title="Forgot your password?" subtitle="We'll email you a link to set a new one.">
      {sent ? (
        <p className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          If that email has an account, a reset link is on its way. Check your inbox (and spam folder), then open the link
          on any device.
        </p>
      ) : (
        <form action={requestPasswordReset} className="space-y-5">
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{String(error)}</p>}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700" htmlFor="email">Email</label>
            <input className="input h-12 text-base" id="email" name="email" type="email" required autoComplete="email" autoCapitalize="none" />
          </div>
          <button className="btn h-12 w-full justify-center text-base">Send reset link</button>
        </form>
      )}
      <Link href="/login" className="link block text-center text-sm">Back to sign in</Link>
    </AuthShell>
  );
}
