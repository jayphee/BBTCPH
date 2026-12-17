import DocHeader, { type BranchInfo } from "@/components/DocHeader";
import PrintButton from "@/app/print/[id]/PrintButton";
import { formatDate, todayPH } from "@/lib/format";

/** Printable report page: letterhead, print button, optional landscape A4, and a signature footer. */
export default function ReportShell({ branch, title, subtitle, landscape, children, preparedBy, note }: {
  branch: BranchInfo; title: string; subtitle?: React.ReactNode; landscape?: boolean; children: React.ReactNode;
  preparedBy?: { name: string | null; position: string | null; signature: string | null; email: string | null };
  note?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <div className={`mx-auto bg-white text-black ${landscape ? "max-w-[297mm]" : "max-w-[210mm]"} print:max-w-none`}>
        <style>{`@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 8mm; } @media print { body { background: white; } }
          .rpt th, .rpt td { border: 1px solid #cbd5e1; padding: 2px 4px; }
          .rpt th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; letter-spacing: .03em; text-align: left; }
          .rpt td.n, .rpt th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
          .rpt tr { break-inside: avoid; } .rpt thead { display: table-header-group; }`}</style>
        <div className="flex items-center justify-between gap-4 p-4 print:hidden">
          <div className="text-sm text-slate-600">{note}</div>
          <PrintButton />
        </div>
        <div className="p-6 print:p-0">
          <DocHeader branch={branch} title={title} />
          {subtitle && <div className="-mt-1 mb-3 text-center text-xs text-slate-700">{subtitle}</div>}
          {children}
          {preparedBy && (
            <div className="mt-8 grid grid-cols-2 gap-16 text-center text-[11px] break-inside-avoid">
              <div>
                <div className="flex h-14 items-end justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {preparedBy.signature && <img src={preparedBy.signature} alt="Signature" className="max-h-14 object-contain" />}
                </div>
                <div className="border-t border-black pt-1 font-semibold">{preparedBy.name ?? preparedBy.email ?? "\u00a0"}</div>
                <div>Prepared by{preparedBy.position ? ` · ${preparedBy.position}` : ""}</div>
              </div>
              <div>
                <div className="h-14" />
                <div className="border-t border-black pt-1">&nbsp;</div>
                <div>Checked / approved by</div>
              </div>
            </div>
          )}
          <div className="mt-3 text-right text-[9px] text-slate-400">Printed {formatDate(todayPH())}</div>
        </div>
      </div>
    </div>
  );
}
