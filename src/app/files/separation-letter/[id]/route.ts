import { requireAdmin } from "@/lib/supabase/server";

/** Shows the letter file (photo or PDF) attached to a resignation or termination. */
export async function GET(_req: Request, { params }: RouteContext<"/files/separation-letter/[id]">) {
  const { id } = await params;
  const supabase = await requireAdmin();
  const { data } = await supabase.from("separation_letters").select("file_name, mime, data").eq("separation_id", id).maybeSingle();
  if (!data) return new Response("Letter not found", { status: 404 });
  const safeName = String(data.file_name).replace(/[^\w.\- ]+/g, "_");
  return new Response(Buffer.from(data.data, "base64"), {
    headers: {
      "Content-Type": data.mime,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
