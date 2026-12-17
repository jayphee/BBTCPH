/** Paper sizes for printing, chosen in Settings: Short (8.5 x 11 in) or Long (8.5 x 13 in). */
export type PaperSize = "short" | "long";

export const PAPER: Record<PaperSize, { label: string; widthMm: number; heightMm: number; css: string; cssLandscape: string }> = {
  short: { label: "Short (8.5 × 11 in)", widthMm: 215.9, heightMm: 279.4, css: "8.5in 11in", cssLandscape: "11in 8.5in" },
  long: { label: "Long (8.5 × 13 in)", widthMm: 215.9, heightMm: 330.2, css: "8.5in 13in", cssLandscape: "13in 8.5in" },
};

export const paperOf = (v: unknown): PaperSize => (v === "long" ? "long" : "short");

/** Reads the paper size from Settings. */
export async function getPaper(supabase: { from: (t: string) => any }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data } = await supabase.from("app_settings").select("paper_size").maybeSingle();
  return PAPER[paperOf(data?.paper_size)];
}
