export default function PrintLayout({ children }: LayoutProps<"/print/[id]">) {
  return <div className="min-h-screen bg-slate-100 print:bg-white">{children}</div>;
}
