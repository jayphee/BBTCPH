import "server-only";

/** National holidays published in this feed (officeholidays.com tracks each year's official proclamation). */
export const HOLIDAY_SOURCE = { name: "officeholidays.com", url: "https://www.officeholidays.com/ics-clean/philippines" };

export interface FetchedHoliday { date: string; name: string; type: "regular" | "special"; observed: boolean; note?: string }

// Regular holidays set by law (EO 292 as amended, RA 9177, RA 9492...). Used when the feed's text doesn't say.
const REGULAR = [/new year'?s day/i, /maundy thursday/i, /good friday/i, /valor|kagitingan/i, /labou?r day/i, /independence day/i,
  /heroes'? day/i, /bonifacio day/i, /christmas day/i, /rizal day/i, /eid|ramadan|feast of sacrifice|adha|fitr/i];

function unfold(ics: string) {
  return ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
}
function unescape(v: string) {
  return v.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

/** Parses the feed: national holidays only (regional ones are skipped), with their type from the description. */
export function parseHolidayIcs(ics: string, year: number): FetchedHoliday[] {
  const out: FetchedHoliday[] = [];
  for (const block of unfold(ics).split("BEGIN:VEVENT").slice(1)) {
    const field = (k: string) => {
      const m = block.match(new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, "m"));
      return m ? unescape(m[1].trim()) : "";
    };
    const start = field("DTSTART").replace(/[^0-9]/g, "").slice(0, 8);
    if (start.length !== 8 || Number(start.slice(0, 4)) !== year) continue;
    const uid = field("UID"), location = field("LOCATION"), summary = field("SUMMARY");
    if (/regregion/i.test(uid) || /regional holiday/i.test(summary) || (location && !/^philippines$/i.test(location))) continue;
    const desc = field("DESCRIPTION").toLowerCase();
    const name = summary.replace(/\s*\(.*?holiday\)\s*$/i, "").trim();
    let type: FetchedHoliday["type"];
    let observed = true;
    let note: string | undefined;
    if (/special working/.test(desc)) { type = "special"; observed = false; note = "special working day"; }
    else if (/non-working/.test(desc)) type = "special";
    else if (/regular holiday/.test(desc)) type = "regular";
    else type = REGULAR.some((r) => r.test(name)) ? "regular" : "special";
    if (/not (yet )?confirmed|to be confirmed|tentative/.test(desc)) note = "date to be confirmed";
    out.push({ date: `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`, name, type, observed, note });
  }
  // One per date (keep the first).
  return out.filter((h, i) => out.findIndex((x) => x.date === h.date) === i).sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchPhHolidays(year: number): Promise<FetchedHoliday[]> {
  const res = await fetch(process.env.HOLIDAY_ICS_URL || HOLIDAY_SOURCE.url, { cache: "no-store", headers: { "User-Agent": "Mozilla/5.0 (payroll holiday import)" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`The holiday source answered ${res.status}. Try again later.`);
  return parseHolidayIcs(await res.text(), year);
}
