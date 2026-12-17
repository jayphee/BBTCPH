"use client";
import { markMemoPrinted } from "@/app/(app)/memos/actions";

/** Prints the memo and moves it to "Printed, waiting for signature". */
export default function MemoPrintButton({ id }: { id: string }) {
  return (
    <button className="btn" onClick={async () => { await markMemoPrinted(id); window.print(); }}>
      Print
    </button>
  );
}
