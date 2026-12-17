import { describe, expect, it } from "vitest";
import { normalizeId, parseDeviceExport, punchesToTimes } from "./fingerprint";

const grid = [
  ["", "", "", "", "", "", "", "", "Employee Attendance Record"],
  [],
  ["", "", "", "", "", "Attendance date:2026-12-01~2026-12-03"],
  ["", "", "", "", "User ID:", "7", "", "Name:", "ana", "", "Department:", "x"],
  ["", "1", "2", "3"],
  ["", "07:25\n17:50", "18:47\n", "07:18\n07:19"],
  ["", "", "", "17:50\n"],
  ["", "", "", "", "User ID:", "8", "", "Name:", "ben"],
  ["", "1", "2", "3"],
  ["", "", "07:02\n12:01\n13:00\n17:00", ""],
];

describe("fingerprint export", () => {
  it("reads employees, dates and first/last punches, including continuation rows", () => {
    const x = parseDeviceExport(grid);
    expect(x.periodStart).toBe("2026-12-01");
    expect(x.employees.map((e) => e.userId)).toEqual(["7", "8"]);
    const r = (id: string, d: string) => x.records.find((r) => r.userId === id && r.date === d);
    expect(r("7", "2026-12-01")).toMatchObject({ timeIn: "07:25", timeOut: "17:50", note: null });
    expect(r("7", "2026-12-02")).toMatchObject({ timeIn: null, timeOut: "18:47" });
    expect(r("7", "2026-12-03")).toMatchObject({ timeIn: "07:18", timeOut: "17:50" });
    expect(r("8", "2026-12-02")).toMatchObject({ timeIn: "07:02", timeOut: "17:00" });
    expect(r("8", "2026-12-01")).toBeUndefined();
  });
  it("merges taps within 5 minutes", () => {
    expect(punchesToTimes(["07:30", "07:32", "17:00"]).punches).toEqual(["07:30", "17:00"]);
    expect(punchesToTimes(["08:00"]).timeOut).toBeNull();
  });
  it("matches employee numbers ignoring leading zeros", () => {
    expect(normalizeId("007")).toBe(normalizeId("7"));
    expect(normalizeId("0")).toBe("0");
  });
  it("rejects other files", () => {
    expect(() => parseDeviceExport([["hello"]])).toThrow(/Attendance date/);
  });
});
