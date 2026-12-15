import Logo from "@/components/Logo";

/** Centered card used by the forgot-password and set-password pages. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-red-50 via-stone-50 to-white p-6">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl sm:p-10">
        <div className="text-center">
          <Logo className="mx-auto h-16" />
          <h1 className="mt-6 text-2xl font-semibold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-base text-slate-500">{subtitle}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
